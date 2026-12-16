// Gera /produto?id=... no servidor com as tags de prévia (Open Graph) do produto,
// para o WhatsApp, Instagram etc. mostrarem a foto e o nome ao colar o link.
// O resto da página continua sendo montado pelo app.js no navegador.
const fs = require('fs');
const path = require('path');
const { findProduct } = require('./_catalogo');

const template = fs.readFileSync(path.join(__dirname, '_produto.html'), 'utf8');

const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const shorten = (text, max = 180) => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : clean;
};

const money = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
    ? 'Sob consulta'
    : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value)).replace(/ /g, ' ');

function setTag(html, pattern, tag) {
    return pattern.test(html) ? html.replace(pattern, tag) : html.replace('</head>', `    ${tag}\n</head>`);
}

module.exports = async (req, res) => {
    const id = String(req.query.id || '');
    let html = template;

    try {
        const product = await findProduct(id);
        if (product) {
            const host = req.headers['x-forwarded-host'] || req.headers.host;
            const origin = `https://${host}`;
            const title = escapeHTML(`${product.name} — V3D`);
            // Com promoção valendo, a prévia mostra o preço de oferta.
            const from = (product.variations || []).some((item) => Number(item.price) !== Number(product.price)) ? 'A partir de ' : '';
            const price = from + (product.on_sale && product.sale_price != null
                ? `${money(product.sale_price)} (de ${money(product.price)})`
                : money(product.price));
            const description = escapeHTML(`${price} · ${shorten(product.desc) || 'Peça impressa em 3D e feita sob encomenda.'}`);
            const image = `${origin}/api/imagem?id=${encodeURIComponent(product.id)}`;
            const url = `${origin}/produto?id=${encodeURIComponent(product.id)}`;

            html = setTag(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
            html = setTag(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${description}">`);
            html = setTag(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}">`);
            html = setTag(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${description}">`);
            html = setTag(html, /<meta property="og:image"[^>]*>/, [
                `<meta property="og:image" content="${image}">`,
                '<meta property="og:image:type" content="image/jpeg">',
                '<meta property="og:image:width" content="800">',
                '<meta property="og:image:height" content="800">',
                `<meta property="og:image:alt" content="${escapeHTML(product.name)}">`,
                `<meta property="og:url" content="${url}">`,
                '<meta name="twitter:card" content="summary_large_image">',
            ].join('\n    '));
        }
    } catch (error) {
        // Sem a API, a página sai com a prévia genérica e o app.js tenta de novo no navegador.
        console.error('Erro ao montar prévia do produto:', error);
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
    res.status(200).send(html);
};
