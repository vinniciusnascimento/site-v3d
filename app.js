const API_URL = 'https://v3d-dashboard-kappa.vercel.app/api';

// Configure com DDI + DDD + número, apenas dígitos (ex.: 5582999999999).
const WHATSAPP_NUMBER = 558296264859;
const $ = (selector) => document.querySelector(selector);

const normalize = (value) => String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
}[char]));

const money = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
    ? 'Sob consulta'
    : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value));

const imageURL = (product) => product.has_image === 0 || !product.image
    ? 'assets/placeholder.webp'
    : `${API_URL}/produtos/${encodeURIComponent(product.id)}/imagem`;

// Link direto da página do produto (pode ser compartilhado com o cliente).
const productURL = (id) => `produto?id=${encodeURIComponent(id)}`;

// Etiquetas do produto (a API antiga mandava só uma categoria).
const productTags = (product) => Array.isArray(product.tags) && product.tags.length
    ? product.tags
    : (product.category ? [product.category] : []);

// Preço que o cliente paga: o de oferta, quando há promoção valendo.
const finalPrice = (product) => product.on_sale && product.sale_price != null ? product.sale_price : product.price;

const shortDate = (iso) => String(iso || '').split('-').reverse().slice(0, 2).join('/');

// Filtro especial com os produtos em promoção.
const OFFERS = 'Ofertas';

// Etiquetas com visual temático (nome sem acento, minúsculo), no filtro e nos produtos.
// Natal: borda listrada de bengala doce e gorro de Papai Noel no canto.
const santaHat = (className) => `<svg class="${className}" viewBox="0 0 32 28" aria-hidden="true" focusable="false">
    <path d="M5 20C7 10 14 3.5 23.5 4c3.2.2 5 2.8 4.6 6-2.8-1.8-6.6-1-8.4 2.6L18.5 20Z" fill="#d42a2a"/>
    <path d="M7.5 17.5C9.5 11 14 6.5 20 5.6" fill="none" stroke="#ff6b5e" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>
    <circle cx="28.2" cy="10.4" r="3.3" fill="#fbfbf4"/>
    <rect x="2.5" y="18" width="19.5" height="6.5" rx="3.25" fill="#fbfbf4"/>
</svg>`;
const THEMED_TAGS = {
    natal: {
        className: 'filter-natal',          // botão do filtro
        decoration: santaHat('filter-hat'),
        productClass: 'is-natal',           // card e página do produto
        productDecoration: santaHat('product-hat'),
        snow: true,                          // neve caindo sobre a foto do card
    },
};
const tagTheme = (tag) => THEMED_TAGS[normalize(tag)] || null;
// Tema do produto: o da primeira etiqueta dele que tiver um.
const productTheme = (product) => productTags(product).map(tagTheme).find(Boolean) || null;

function matchesCategory(product, item) {
    if (item === 'Todos') return true;
    if (item === OFFERS) return Boolean(product.on_sale);
    return productTags(product).includes(item);
}

// Selos sobre a foto: desconto, destaque, novidade e esgotado.
function badgesHTML(product) {
    const badges = [];
    if (product.sold_out) badges.push(['sold-out', 'Esgotado']);
    if (product.on_sale && product.discount_percent) badges.push(['sale', `−${product.discount_percent}%`]);
    if (product.is_new) badges.push(['new', 'Novo']);
    if (product.featured) badges.push(['featured', 'Destaque']);
    if (!badges.length) return '';
    return `<div class="badges">${badges.map(([kind, text]) => `<span class="badge badge-${kind}">${text}</span>`).join('')}</div>`;
}

// Preço com o valor antigo riscado quando há desconto.
function priceHTML(product, finalValue = finalPrice(product)) {
    const discounted = Number(finalValue) < Number(product.price);
    return discounted
        ? `<s class="price-old">${money(product.price)}</s> <strong class="price-sale">${money(finalValue)}</strong>`
        : `<strong>${money(product.price)}</strong>`;
}

document.documentElement.classList.add('js');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealObserver = 'IntersectionObserver' in window && !reducedMotion
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    : null;

function reveal(element, { delay = 0, variant = '' } = {}) {
    if (!element || element.classList.contains('reveal')) return;
    element.classList.add('reveal');
    if (variant) element.classList.add(`reveal-${variant}`);
    element.style.setProperty('--delay', `${delay}ms`);
    if (revealObserver) revealObserver.observe(element);
    else element.classList.add('is-visible');
}

function setupReveals() {
    reveal(document.querySelector('.hero-copy'), { variant: 'left' });
    reveal(document.querySelector('.hero-image'), { variant: 'right', delay: 150 });
    reveal(document.querySelector('.ribbon'));
    reveal(document.querySelector('.christmas-image'), { variant: 'left' });
    reveal(document.querySelector('.christmas-copy'), { variant: 'right', delay: 150 });
    document.querySelectorAll('.section-top, .catalog-note, .toolbar, .filters, .results, .collection-more, .custom > div:first-child, .how > .eyebrow, .how > h2, footer')
        .forEach((element, index) => reveal(element, { delay: (index % 3) * 80 }));
    document.querySelectorAll('.steps article')
        .forEach((element, index) => reveal(element, { delay: index * 120 }));
}

// Faixa verde rolando sem parar. Cada bloco repete os itens até ser mais largo
// que a faixa, e o trilho tem dois blocos iguais: quando o primeiro sai por um
// lado, o segundo já está entrando pelo outro, então a faixa nunca fica vazia.
function setupMarquee() {
    const ribbon = document.querySelector('.ribbon');
    if (!ribbon || reducedMotion) return;

    const items = [...ribbon.children];
    const track = document.createElement('div');
    track.className = 'ribbon-track';
    ribbon.replaceChildren(track);
    ribbon.classList.add('is-marquee');

    const SPEED = 60; // pixels por segundo
    let lastWidth = 0;

    const build = () => {
        const width = ribbon.clientWidth;
        if (width === lastWidth) return;
        lastWidth = width;

        const group = document.createElement('div');
        group.className = 'ribbon-group';
        track.replaceChildren(group);
        group.append(...items.map((item) => item.cloneNode(true)));
        // A trava evita loop infinito se a faixa estiver escondida (largura 0).
        while (group.offsetWidth > 0 && group.offsetWidth < width) {
            items.forEach((item) => {
                const extra = item.cloneNode(true);
                extra.setAttribute('aria-hidden', 'true');
                group.append(extra);
            });
        }

        const copy = group.cloneNode(true);
        copy.setAttribute('aria-hidden', 'true');
        track.append(copy);
        track.style.animationDuration = `${group.offsetWidth / SPEED}s`;
    };

    build();
    window.addEventListener('resize', build);
}

// Fotos aparecem suavemente quando terminam de carregar; enquanto isso, o
// espaço mostra um brilho de carregamento. Sem foto nenhuma, fica a marca.
function markImage(event) {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.matches('.photo, .detail-photo')) return;
    if (event.type === 'load') img.classList.add('is-loaded');
    else if (img.src.includes('placeholder')) img.classList.add('is-broken', 'is-loaded');
}
document.addEventListener('load', markImage, true);
document.addEventListener('error', markImage, true);

// Header fica fixo no topo e encolhe ao rolar; o botão de WhatsApp aparece
// depois da primeira dobra.
function setupScrollUI() {
    const header = document.querySelector('header');
    const fab = document.querySelector('.whatsapp-fab');
    let ticking = false;
    const update = () => {
        ticking = false;
        const y = window.scrollY;
        header?.classList.toggle('is-scrolled', y > 24);
        // Some perto do rodapé, que já tem o próprio botão de WhatsApp.
        const footerTop = document.querySelector('footer')?.getBoundingClientRect().top ?? Infinity;
        fab?.classList.toggle('is-visible', y > 320 && footerTop > window.innerHeight - 40);
    };
    window.addEventListener('scroll', () => {
        if (!ticking) requestAnimationFrame(update);
        ticking = true;
    }, { passive: true });
    update();

    // Marca no menu a seção que está na tela (só na página inicial).
    const links = [...document.querySelectorAll('header nav a[href^="#"]')];
    if (!links.length || !('IntersectionObserver' in window)) return;
    const spy = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            const link = links.find((item) => item.getAttribute('href') === `#${entry.target.id}`);
            link?.classList.toggle('is-active', entry.isIntersecting);
        });
    }, { rootMargin: '-45% 0px -50% 0px' });
    links.forEach((link) => {
        const section = document.querySelector(link.getAttribute('href'));
        if (section) spy.observe(section);
    });
}

function revealCards() {
    document.querySelectorAll('#products .card').forEach((card, index) => {
        reveal(card, { delay: (index % 4) * 90, variant: 'scale' });
    });
}

let products = [];

function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

let category = 'Todos';
let onlyFav = false;
let favorites;

try {
    favorites = new Set(JSON.parse(localStorage.getItem('v3d-favorites') || '[]').map(Number));
} catch {
    favorites = new Set();
}

// Vitrine presa a uma etiqueta (ex.: a de Natal na página inicial).
const fixedTag = () => normalize($('#products')?.dataset.tag || '');

function filtered() {
    const tag = fixedTag();
    const search = normalize($('#search')?.value.trim() || '');
    const result = products.filter((product) => (
        (!tag || productTags(product).some((item) => normalize(item) === tag)) &&
        matchesCategory(product, category) &&
        (!onlyFav || favorites.has(Number(product.id))) &&
        normalize([product.name, ...productTags(product), product.desc, product.material].join(' '))
            .includes(search)
    ));
    const sort = $('#sort')?.value || 'featured';

    // "Destaques": os marcados como destaque vêm primeiro (o resto segue embaralhado).
    if (sort === 'featured') result.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    if (sort === 'az') result.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (sort === 'za') result.sort((a, b) => b.name.localeCompare(a.name, 'pt-BR'));
    return result;
}

function renderFilters() {
    if (!$('#filters')) return;
    // Desconto de campanha de cada etiqueta (0 = sem desconto).
    const discounts = new Map([...new Set(products.flatMap(productTags).filter(Boolean))].map((tag) => [
        tag,
        bestDiscount(products.filter((product) => matchesCategory(product, tag)), tag),
    ]));
    const byName = (a, b) => a.localeCompare(b, 'pt-BR');
    const allTags = [...discounts.keys()];
    // Etiquetas com desconto vêm logo depois de "Todos" (maior desconto primeiro);
    // depois o filtro "Ofertas" e as demais etiquetas em ordem alfabética.
    const withDiscount = allTags.filter((tag) => discounts.get(tag) > 0)
        .sort((a, b) => discounts.get(b) - discounts.get(a) || byName(a, b));
    const others = allTags.filter((tag) => !discounts.get(tag)).sort(byName);
    const categories = [
        'Todos',
        ...withDiscount,
        ...(products.some((product) => product.on_sale) ? [OFFERS] : []),
        ...others,
    ];

    $('#filters').innerHTML = categories.map((item) => {
        const items = products.filter((product) => matchesCategory(product, item));
        // Etiqueta com campanha feita para ela mostra o desconto da campanha.
        const best = discounts.get(item) || 0;
        const theme = item === 'Todos' || item === OFFERS ? null : tagTheme(item);
        const classes = [
            item === category ? 'active' : '',
            item === OFFERS ? 'filter-offers' : '',
            best ? 'has-offer' : '',
            theme?.className || '',
        ].filter(Boolean).join(' ');
        const label = `${item}, ${items.length} ${items.length === 1 ? 'produto' : 'produtos'}${best ? `, em oferta com até ${best}% de desconto` : ''}`;

        return `
        <button type="button" data-category="${escapeHTML(item)}" class="${classes}" aria-pressed="${item === category}" aria-label="${escapeHTML(label)}">
            ${theme?.decoration || ''}${item === OFFERS ? '<i class="fa-solid fa-tag" aria-hidden="true"></i> ' : ''}${escapeHTML(item)}
            ${best
                ? `<em class="filter-offer" aria-hidden="true">−${best}%</em>`
                : `<span aria-hidden="true">${items.length}</span>`}
        </button>`;
    }).join('');
}

// Maior desconto (%) de campanha feita para a etiqueta; 0 se não houver.
// Só conta o desconto que vem da própria etiqueta: um produto com "Decoração"
// e "Natal" numa campanha de Natal não marca o filtro "Decoração".
function bestDiscount(list, tag) {
    return list.reduce((best, product) => (
        Math.max(best, Number(product.tag_discounts?.[tag]) || 0)
    ), 0);
}

function render() {
    const matches = filtered();
    const limit = Number($('#products').dataset.limit);
    const list = limit ? matches.slice(0, limit) : matches;

    $('#products').innerHTML = list.map((product) => {
        const theme = productTheme(product);
        return `
        <article class="card${product.sold_out ? ' is-sold-out' : ''}${theme ? ` ${theme.productClass}` : ''}">
            ${theme?.productDecoration || ''}
            <div class="product-image">
                <button class="photo-button" data-product="${product.id}" aria-label="Ver detalhes de ${escapeHTML(product.name)}">
                    <img class="photo" src="${imageURL(product)}" alt="${escapeHTML(product.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/placeholder.webp'">
                </button>
                ${theme?.snow ? '<span class="snow" aria-hidden="true"></span>' : ''}
                ${badgesHTML(product)}
                <button class="heart" data-fav="${product.id}" aria-label="Favoritar ${escapeHTML(product.name)}" aria-pressed="${favorites.has(Number(product.id))}">
                    <i class="fa-${favorites.has(Number(product.id)) ? 'solid' : 'regular'} fa-heart"></i>
                </button>
            </div>
            <p class="category">${escapeHTML(productTags(product).join(' · ') || 'Impressão 3D')}</p>
            <h3><a href="${productURL(product.id)}" data-product="${product.id}">${escapeHTML(product.name)}</a></h3>
            <div class="card-bottom">
                <span class="card-price">${priceHTML(product)}</span>
                <button data-product="${product.id}" aria-label="Ver ${escapeHTML(product.name)}">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i>
                </button>
            </div>
        </article>`;
    }).join('');

    revealCards();

    $('#empty').hidden = matches.length > 0;
    // Lista de favoritos vazia ganha uma explicação própria.
    const emptyTitle = $('#empty h3');
    const emptyText = $('#empty p');
    if (emptyTitle && emptyText) {
        emptyTitle.dataset.default ??= emptyTitle.textContent;
        emptyText.dataset.default ??= emptyText.textContent;
        const noFavorites = onlyFav && !favorites.size;
        emptyTitle.textContent = noFavorites ? 'Você ainda não tem favoritos.' : emptyTitle.dataset.default;
        emptyText.textContent = noFavorites
            ? 'Toque no coração de um produto para guardá-lo aqui.'
            : emptyText.dataset.default;
    }
    $('#result-count').textContent = `${list.length}${matches.length > list.length ? ` de ${matches.length}` : ''} ${matches.length === 1 ? 'produto encontrado' : 'produtos encontrados'}`;
    $('#fav-count').innerHTML = `<i class="fa-${onlyFav ? 'solid' : 'regular'} fa-heart"></i> ${products.filter((product) => favorites.has(Number(product.id))).length}`;
    $('#saved').setAttribute('aria-pressed', String(onlyFav));
    if ($('#reset')) {
        $('#reset').hidden = category === 'Todos' && !onlyFav && !$('#search')?.value.trim()
            && ($('#sort')?.value || 'featured') === 'featured';
    }

    $('#filters')?.querySelectorAll('[data-category]').forEach((button) => {
        const active = button.dataset.category === category;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    });
}

function productColors(product) {
    if (Array.isArray(product.colors)) return product.colors;
    try {
        const colors = JSON.parse(product.colors || '[]');
        return Array.isArray(colors) ? colors : [];
    } catch {
        return [];
    }
}

function setMeta(selector, content) {
    document.querySelector(selector)?.setAttribute('content', content);
}

function showToast(text) {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('visible');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('visible'), 2500);
}

async function shareProduct(product) {
    const url = new URL(productURL(product.id), location.href).href;
    if (navigator.share) {
        try {
            await navigator.share({ title: `${product.name} — V3D`, text: product.name, url });
            return;
        } catch (error) {
            if (error?.name === 'AbortError') return;
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        showToast('Link do produto copiado!');
    } catch {
        window.prompt('Copie o link do produto:', url);
    }
}

// Página do produto (produto.html?id=...).
function renderProductPage() {
    const id = new URLSearchParams(location.search).get('id');
    const product = products.find((item) => String(item.id) === String(id));
    const content = $('#detail-content');

    if (!product) {
        document.title = 'Produto não encontrado — V3D';
        content.innerHTML = `
            <div class="product-missing">
                <h1>Produto não encontrado.</h1>
                <p>Este link pode estar desatualizado ou o produto saiu do catálogo.</p>
                <a class="primary" href="produtos.html">Ver todos os produtos <i class="fa-solid fa-arrow-right"></i></a>
            </div>`;
        return;
    }

    const colors = productColors(product);
    const description = product.desc || 'Conheça este produto da V3D.';
    document.title = `${product.name} — V3D`;
    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', `${product.name} — V3D`);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:image"]', new URL(imageURL(product), location.href).href);

    appliedCoupon = null;
    const hasPrice = Number(product.price) > 0;

    const theme = productTheme(product);

    content.innerHTML = `
        <div class="detail-layout${theme ? ` ${theme.productClass}` : ''}">
            ${theme?.productDecoration || ''}
            <img class="detail-photo" src="${imageURL(product)}" alt="${escapeHTML(product.name)}" onerror="this.onerror=null;this.src='assets/placeholder.webp'">
            <div class="detail-info">
                ${badgesHTML(product)}
                <p class="eyebrow">${escapeHTML(productTags(product).join(' · ') || 'PRODUTO V3D')}</p>
                <h1>${escapeHTML(product.name)}</h1>
                <p>${escapeHTML(description)}</p>
                <p class="detail-price" id="detail-price">${priceHTML(product)}</p>
                <p class="detail-offer" id="detail-offer">${offerText(product)}</p>
                <dl>
                    <dt>Material</dt><dd>${escapeHTML(product.material || 'A consultar')}</dd>
                    <dt>Dimensões</dt><dd>${escapeHTML(product.size || 'A consultar')}</dd>
                    <dt>Cores disponíveis</dt><dd>${colors.length ? escapeHTML(colors.join(', ')) : 'Consultar disponibilidade'}</dd>
                </dl>
                ${product.sold_out ? `
                <p class="sold-out-note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> Este produto está esgotado no momento.</p>
                <button class="primary" disabled>Esgotado</button>` : `
                ${hasPrice ? `
                <form class="coupon-form" id="coupon-form" novalidate>
                    <label for="coupon-input">Tem um cupom de desconto?</label>
                    <div class="coupon-row">
                        <input id="coupon-input" name="coupon" type="text" maxlength="30" autocomplete="off" autocapitalize="characters" placeholder="Digite o código">
                        <button type="submit" class="outline">Aplicar</button>
                    </div>
                    <p class="coupon-status" id="coupon-status" aria-live="polite"></p>
                </form>` : ''}
                <button class="primary" data-request="${product.id}">
                    Solicitar pelo WhatsApp <i class="fa-brands fa-whatsapp"></i>
                </button>`}
                <button class="outline share-button" data-share="${product.id}">
                    <i class="fa-solid fa-share-nodes"></i> Compartilhar link do produto
                </button>
            </div>
        </div>`;

    $('#coupon-form')?.addEventListener('submit', (event) => {
        event.preventDefault();
        applyCoupon(product);
    });
}

// Texto da oferta embaixo do preço (nome da promoção e até quando vale).
function offerText(product) {
    if (!product.on_sale) return '';
    const label = product.sale_label && product.sale_label !== 'Oferta' ? product.sale_label : 'Oferta especial';
    return `<i class="fa-solid fa-tag" aria-hidden="true"></i> ${escapeHTML(label)}${product.sale_ends ? ` · até ${shortDate(product.sale_ends)}` : ''}`;
}

/* Cupom de desconto: vale sobre o preço com promoção, e vai na mensagem do WhatsApp. */
let appliedCoupon = null;

function couponPrice(product, coupon) {
    const base = Number(finalPrice(product));
    if (!coupon || !(base > 0)) return base;
    const cents = Math.round(base * 100);
    const off = coupon.discount_type === 'fixed'
        ? Math.round(coupon.value * 100)
        : Math.round(cents * coupon.value / 100);
    return Math.max(0, cents - off) / 100;
}

function couponLabel(coupon) {
    return coupon.discount_type === 'fixed'
        ? `−${money(coupon.value)}`
        : `−${String(coupon.value).replace('.', ',')}%`;
}

async function applyCoupon(product) {
    const input = $('#coupon-input');
    const status = $('#coupon-status');
    const code = input.value.trim().toUpperCase().replace(/\s+/g, '');

    appliedCoupon = null;
    status.className = 'coupon-status';
    $('#detail-price').innerHTML = priceHTML(product);

    if (!code) {
        status.textContent = '';
        return;
    }

    status.textContent = 'Conferindo cupom...';
    try {
        const response = await fetch(`${API_URL}/cupons/${encodeURIComponent(code)}`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            status.textContent = data.erro || 'Cupom inválido.';
            status.classList.add('is-error');
            return;
        }
        appliedCoupon = data;
        input.value = data.code;
        $('#detail-price').innerHTML = priceHTML(product, couponPrice(product, data));
        status.textContent = `Cupom ${data.code} aplicado: ${couponLabel(data)}${data.ends_on ? ` (válido até ${shortDate(data.ends_on)})` : ''}.`;
        status.classList.add('is-ok');
    } catch (error) {
        console.error('Erro ao conferir cupom:', error);
        status.textContent = 'Não foi possível conferir o cupom agora. Tente de novo.';
        status.classList.add('is-error');
    }
}

function openWhatsApp(message) {
    if (!/^\d{12,15}$/.test(WHATSAPP_NUMBER)) return false;
    // O preço formatado usa espaço não separável ("R$ 80,00"); troca por espaço comum.
    message = message.replace(/ /g, ' ');
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    return true;
}

// Abre o WhatsApp direto com a mensagem do produto (*texto* fica em negrito no WhatsApp).
function orderProduct(product, fallbackName = 'produto', coupon = null) {
    if (product?.sold_out) return;
    // Sem emojis: o WhatsApp Web corrompe alguns que chegam pelo link do wa.me.
    const value = product ? couponPrice(product, coupon) : null;
    const discounted = product && Number(value) < Number(product.price);
    const lines = product
        ? [
            `*Produto:* ${product.name}`,
            `*Valor:* ${money(value)}${discounted ? ` (de ${money(product.price)})` : ''}`,
            ...(product.on_sale ? [`*Promoção:* ${product.sale_label || 'Oferta'}`] : []),
            ...(coupon ? [`*Cupom:* ${coupon.code} (${couponLabel(coupon)})`] : []),
            `*Código:* ${product.id}`,
        ]
        : [`*Produto:* ${fallbackName}`];

    const opened = openWhatsApp([
        'Olá, V3D!',
        '',
        'Vi este produto no site e tenho interesse:',
        '',
        ...lines,
        '',
        'Poderia me informar a disponibilidade, as opções de cor e o prazo de entrega?',
        '',
        'Obrigado(a)!',
    ].join('\n'));
    if (!opened) alert('Número do WhatsApp não configurado.');
}

function openRequest(product) {
    $('#request-form').reset();
    $('#form-status').textContent = '';
    if (product) {
        $('#request-form').elements.idea.value = `Tenho interesse no produto ${product.name} (código ${product.id}), valor ${money(finalPrice(product))}. Gostaria de confirmar disponibilidade e prazo.`;
    }
    $('#request').showModal();
}

function reset() {
    category = 'Todos';
    onlyFav = false;
    if ($('#search')) $('#search').value = '';
    if ($('#sort')) $('#sort').value = 'featured';
    render();
}

async function loadProducts() {
    const productPage = $('#product-page');
    if (!productPage) $('#result-count').textContent = 'Carregando produtos...';
    let data;

    try {
        const response = await fetch(`${API_URL}/produtos`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        data = await response.json();
    } catch (error) {
        console.error('Erro ao carregar produtos:', error);
        if (productPage) {
            $('#detail-content').innerHTML = '<p class="load-error">Erro de conexão com o catálogo. Tente novamente mais tarde.</p>';
            return;
        }
        $('#result-count').textContent = 'Não foi possível carregar os produtos.';
        $('#products').innerHTML = '<p class="load-error">Erro de conexão com o catálogo. Tente novamente mais tarde.</p>';
        $('#empty').hidden = true;
        return;
    }

    products = Array.isArray(data) ? data : Array.isArray(data.products) ? data.products : Array.isArray(data.produtos) ? data.produtos : [];
    if (productPage) {
        renderProductPage();
        return;
    }
    shuffle(products);
    category = categoryFromURL();
    onlyFav = new URLSearchParams(location.search).has('favoritos') && Boolean($('#filters'));
    renderFilters();
    render();

    // O hero mostra a foto do presépio completo.
    const featured = findProduct('presepio', 'completo')
        || products.find((product) => product.has_image && product.image) || products[0];
    const heroButton = $('#hero-product');
    if (featured && heroButton) {
        heroButton.dataset.product = featured.id;
        heroButton.setAttribute('aria-label', `Ver ${featured.name}`);
        if ($('#hero-product-name')) $('#hero-product-name').textContent = featured.name;
    }
    setupChristmas(findNativity());
}

// Filtro que já vem marcado pelo link (produtos?etiqueta=Natal).
function categoryFromURL() {
    const wanted = normalize(new URLSearchParams(location.search).get('etiqueta') || '');
    if (!wanted) return 'Todos';
    return products.flatMap(productTags).find((tag) => normalize(tag) === wanted) || 'Todos';
}

// Primeiro produto cujo nome contém todos os termos (sem acento, minúsculos).
function findProduct(...terms) {
    return products.find((product) => terms.every((term) => normalize(product.name).includes(term)));
}

// Produto do destaque de Natal: o Presépio Natalino Iluminado.
function findNativity() {
    return findProduct('presepio', 'iluminado');
}

function setupChristmas(product) {
    const details = $('#christmas-details');
    const price = $('#christmas-price');
    if (!details || !product) return;

    details.dataset.product = product.id;
    details.hidden = false;
    price.innerHTML = priceHTML(product);
    price.hidden = false;

    const order = $('#christmas-order');
    if (order && product.sold_out) {
        order.disabled = true;
        order.textContent = 'Esgotado';
    }
}

document.addEventListener('click', (event) => {
    const button = event.target.closest('button, a');
    if (!button) return;

    if (button.hasAttribute('data-product')) {
        event.preventDefault();
        location.href = productURL(button.dataset.product);
    } else if (button.hasAttribute('data-share')) {
        const product = products.find((item) => String(item.id) === String(button.dataset.share));
        if (product) shareProduct(product);
    } else if (button.hasAttribute('data-fav')) {
        const id = Number(button.dataset.fav);
        favorites.has(id) ? favorites.delete(id) : favorites.add(id);
        try {
            localStorage.setItem('v3d-favorites', JSON.stringify([...favorites]));
        } catch {
            // Local storage may be unavailable in private browsing contexts.
        }
        render();
        if (favorites.has(id)) document.querySelector(`[data-fav="${id}"]`)?.classList.add('pop');
    } else if (button.hasAttribute('data-category')) {
        category = button.dataset.category;
        onlyFav = false;
        render();
    } else if (button.hasAttribute('data-request')) {
        orderProduct(products.find((product) => Number(product.id) === Number(button.dataset.request)), 'produto', appliedCoupon);
    } else if (button.hasAttribute('data-whatsapp')) {
        if (!openWhatsApp('Olá, V3D! Vim pelo site e gostaria de tirar uma dúvida.')) alert('Número do WhatsApp não configurado.');
    } else if (button.hasAttribute('data-open-request')) {
        openRequest();
    } else if (button.classList.contains('close')) {
        button.closest('dialog').close();
    }
});

$('#search')?.addEventListener('input', render);
$('#sort')?.addEventListener('change', render);
$('#reset')?.addEventListener('click', reset);
$('#empty-reset')?.addEventListener('click', reset);
$('#saved')?.addEventListener('click', () => {
    // Na página inicial a vitrine mostra só o Natal: os favoritos abrem no catálogo.
    if (!$('#filters')) {
        location.href = 'produtos?favoritos=1';
        return;
    }
    onlyFav = !onlyFav;
    category = 'Todos';
    if ($('#search')) $('#search').value = '';
    render();
    $('#colecao').scrollIntoView({ behavior: 'smooth' });
});
$('#custom-open')?.addEventListener('click', () => openRequest());
$('#christmas-order')?.addEventListener('click', () => {
    orderProduct(findNativity(), 'Presépio Natalino Iluminado');
});

document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
}));


$('#request-form')?.addEventListener('submit', (event) => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    const name = String(form.get('name') || '').trim();
    const idea = String(form.get('idea') || '').trim();
    const color = String(form.get('color') || 'Não informada');

    const message = [
        'Olá, V3D!',
        '',
        'Gostaria de solicitar um orçamento de uma peça personalizada:',
        '',
        `*Nome:* ${name}`,
        `*Ideia:* ${idea}`,
        `*Cor desejada:* ${color}`,
        '',
        'Obrigado(a)!',
    ].join('\n');

    if (!openWhatsApp(message)) {
        $('#form-status').textContent = 'Número do WhatsApp não configurado.';
    }
});


$('.image-label')?.addEventListener('click', (event) => {
    if (!event.target.closest('button')) $('#hero-product')?.click();
});
document.querySelectorAll('[data-year]').forEach((item) => { item.textContent = new Date().getFullYear(); });

setupScrollUI();
setupMarquee();
setupReveals();
loadProducts();