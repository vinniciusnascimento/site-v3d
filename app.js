const API_URL = 'https://v3d-dashboard-kappa.vercel.app/api';

// Configure com DDI + DDD + número, apenas dígitos (ex.: 5582999999999).
const WHATSAPP_NUMBER = 5582998313153;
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

// Produto com variações (ex.: 3,5cm e 10cm): o cliente escolhe uma na página
// dele. O preço do produto é o da mais barata, por isso o "A partir de".
const hasVariations = (product) => Array.isArray(product?.variations) && product.variations.length > 0;
const fromLabel = (product) => hasVariations(product) && product.variations.some((item) => Number(item.price) !== Number(product.price))
    ? 'A partir de ' : '';

// O mesmo produto com o preço da variação escolhida.
const withVariation = (product, variation) => variation
    ? { ...product, price: variation.price, sale_price: variation.sale_price, variations: [], variation: variation.name }
    : product;

// O mesmo produto com os preços multiplicados pela quantidade. O cupom entra
// depois, sobre o total: um cupom de valor fixo desconta uma vez só por pedido.
const MAX_QUANTITY = 999;
const withQuantity = (product, quantity) => {
    const times = (value) => value === null || value === undefined || value === ''
        ? value
        : Math.round(Number(value) * 100) * quantity / 100;
    const scale = (item) => ({ ...item, price: times(item.price), sale_price: times(item.sale_price) });
    return { ...scale(product), ...(hasVariations(product) ? { variations: product.variations.map(scale) } : {}) };
};

// Quando a opção já é um lote (ex.: "10 Unidades"), a quantidade conta pacotes.
const quantityLabel = (product, quantity) => {
    const word = /\bunid/i.test(product.variation || '') ? 'pacote' : 'unidade';
    return `${quantity} ${word}${quantity === 1 ? '' : 's'}`;
};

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

// Selos sobre a foto: esgotado, desconto, novidade e destaque, nessa ordem de
// importância. Nos cards vai só o primeiro (vários selos poluem a foto); a
// página do produto mostra todos. Nas prateleiras "Destaque" fica de fora:
// elas já são feitas de destaques.
function badgesHTML(product, { max = Infinity, featured = true } = {}) {
    const badges = [];
    if (product.sold_out) badges.push(['sold-out', 'Esgotado']);
    if (product.on_sale && product.discount_percent) badges.push(['sale', `−${product.discount_percent}%`]);
    if (product.is_new) badges.push(['new', 'Novo']);
    if (product.featured && featured) badges.push(['featured', 'Destaque']);
    if (!badges.length) return '';
    return `<div class="badges">${badges.slice(0, max).map(([kind, text]) => `<span class="badge badge-${kind}">${text}</span>`).join('')}</div>`;
}

// Etiquetas genéricas (quase todo produto tem) vão para o fim da lista.
const GENERIC_TAGS = ['decoracao', 'kit'];
// No card cabem no máximo duas etiquetas; as mais específicas primeiro.
const cardTags = (product) => [...productTags(product)]
    .sort((a, b) => Number(GENERIC_TAGS.includes(normalize(a))) - Number(GENERIC_TAGS.includes(normalize(b))))
    .slice(0, 2);

// Preço com o valor antigo riscado quando há desconto.
function priceHTML(product, finalValue = finalPrice(product)) {
    const discounted = Number(finalValue) < Number(product.price);
    const from = fromLabel(product) ? `<small class="price-from">${fromLabel(product)}</small>` : '';
    return from + (discounted
        ? `<s class="price-old">${money(product.price)}</s> <strong class="price-sale">${money(finalValue)}</strong>`
        : `<strong>${money(product.price)}</strong>`);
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
    reveal(document.querySelector('.christmas-image'), { variant: 'left' });
    reveal(document.querySelector('.christmas-copy'), { variant: 'right', delay: 150 });
    document.querySelectorAll('.section-top, .catalog-note, .toolbar, .filters, .results, .collection-more, .custom > div:first-child, .how > .eyebrow, .how > h2, footer')
        .forEach((element, index) => reveal(element, { delay: (index % 3) * 80 }));
    document.querySelectorAll('.steps article')
        .forEach((element, index) => reveal(element, { delay: index * 120 }));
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

// plain: card limpo das prateleiras da página inicial, sem o tema de Natal
// (gorro, borda listrada, neve), com um selo só e sem o botão de seta, para
// que todos os cards fiquem iguais lado a lado.
function cardHTML(product, extraClass = '', { plain = false } = {}) {
    const theme = plain ? null : productTheme(product);
    return `
        <article class="card${extraClass ? ` ${extraClass}` : ''}${product.sold_out ? ' is-sold-out' : ''}${theme ? ` ${theme.productClass}` : ''}">
            ${theme?.productDecoration || ''}
            <div class="product-image">
                <button class="photo-button" data-product="${product.id}" aria-label="Ver detalhes de ${escapeHTML(product.name)}">
                    <img class="photo" src="${imageURL(product)}" alt="${escapeHTML(product.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/placeholder.webp'">
                </button>
                ${theme?.snow ? '<span class="snow" aria-hidden="true"></span>' : ''}
                ${badgesHTML(product, { max: 1, featured: !plain })}
                <button class="heart" data-fav="${product.id}" aria-label="Favoritar ${escapeHTML(product.name)}" aria-pressed="${favorites.has(Number(product.id))}">
                    <i class="fa-${favorites.has(Number(product.id)) ? 'solid' : 'regular'} fa-heart"></i>
                </button>
            </div>
            <p class="category">${escapeHTML(cardTags(product).join(' · ') || 'Impressão 3D')}</p>
            <h3><a href="${productURL(product.id)}" data-product="${product.id}">${escapeHTML(product.name)}</a></h3>
            <div class="card-bottom">
                <span class="card-price">${priceHTML(product)}</span>
                ${plain ? '' : `<button data-product="${product.id}" aria-label="Ver ${escapeHTML(product.name)}">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i>
                </button>`}
            </div>
        </article>`;
}

function render() {
    // A página inicial não tem mais a grade (só prateleiras): lá só o
    // contador de favoritos é atualizado.
    if (!$('#products')) {
        $('#fav-count').innerHTML = `<i class="fa-regular fa-heart"></i> ${products.filter((product) => favorites.has(Number(product.id))).length}`;
        return;
    }
    const matches = filtered();
    const limit = Number($('#products').dataset.limit);
    const list = limit ? matches.slice(0, limit) : matches;

    $('#products').innerHTML = list.map((product) => cardHTML(product)).join('');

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
    chosenQuantity = 1;
    chosenVariation = hasVariations(product) && product.variations.length === 1 ? product.variations[0] : null;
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
                <p class="detail-price" id="detail-price">${priceHTML(withVariation(product, chosenVariation))}</p>
                <p class="detail-units" id="detail-units" aria-live="polite"></p>
                <p class="detail-offer" id="detail-offer">${offerText(product)}</p>
                <dl>
                    <dt>Material</dt><dd>${escapeHTML(product.material || 'A consultar')}</dd>
                    <dt>Dimensões</dt><dd>${escapeHTML(product.size || 'A consultar')}</dd>
                    <dt>Cores disponíveis</dt><dd>${colors.length ? escapeHTML(colors.join(', ')) : 'Consultar disponibilidade'}</dd>
                </dl>
                ${product.sold_out ? `
                <p class="sold-out-note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> Este produto está esgotado no momento.</p>
                <button class="primary" disabled>Esgotado</button>` : `
                ${hasVariations(product) ? variationsHTML(product) : ''}
                ${quantityHTML()}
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
    $('#variation-options')?.addEventListener('change', (event) => {
        chosenVariation = product.variations.find((item) => String(item.id) === event.target.value) || null;
        $('#variation-options').classList.remove('is-missing');
        $('#variation-status').textContent = '';
        updateDetailPrice(product);
    });
    setupQuantity(product);
}

// Preço da página do produto: variação escolhida × quantidade, com o cupom.
function updateDetailPrice(product) {
    const unit = withVariation(product, chosenVariation);
    const total = withQuantity(unit, chosenQuantity);
    $('#detail-price').innerHTML = priceHTML(total, couponPrice(total, appliedCoupon));
    $('#detail-units').textContent = chosenQuantity > 1 && Number(finalPrice(unit)) > 0
        ? `Total de ${quantityLabel(unit, chosenQuantity)} × ${money(finalPrice(unit))}${appliedCoupon ? ', com o cupom' : ''}`
        : '';
}

/* Quantidade de unidades do pedido, escolhida na página do produto. */
let chosenQuantity = 1;

function quantityHTML() {
    return `
        <div class="quantity">
            <label for="quantity-input">Quantidade</label>
            <div class="quantity-control">
                <button type="button" data-step="-1" aria-label="Diminuir quantidade" disabled><i class="fa-solid fa-minus" aria-hidden="true"></i></button>
                <input id="quantity-input" type="number" inputmode="numeric" min="1" max="${MAX_QUANTITY}" step="1" value="1" autocomplete="off">
                <button type="button" data-step="1" aria-label="Aumentar quantidade"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
            </div>
        </div>`;
}

function setupQuantity(product) {
    const input = $('#quantity-input');
    if (!input) return;
    const buttons = document.querySelectorAll('.quantity-control [data-step]');

    const update = (value) => {
        chosenQuantity = Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(Number(value)) || 1));
        buttons.forEach((button) => {
            button.disabled = chosenQuantity === (button.dataset.step === '1' ? MAX_QUANTITY : 1);
        });
        updateDetailPrice(product);
    };

    // Ao digitar, o campo pode ficar vazio por um instante; só é corrigido ao sair dele.
    input.addEventListener('input', () => update(input.value));
    input.addEventListener('change', () => { input.value = chosenQuantity; });
    buttons.forEach((button) => button.addEventListener('click', () => {
        update(chosenQuantity + Number(button.dataset.step));
        input.value = chosenQuantity;
    }));
}

/* Variação escolhida na página do produto: obrigatória para pedir. */
let chosenVariation = null;

function variationsHTML(product) {
    return `
        <fieldset class="variation-options" id="variation-options" aria-describedby="variation-status">
            <legend>Escolha uma opção <span>(obrigatório)</span></legend>
            <div class="variation-list">${product.variations.map((item) => `
                <label>
                    <input type="radio" name="variation" value="${escapeHTML(item.id)}" required${item === chosenVariation ? ' checked' : ''}>
                    <span><strong>${escapeHTML(item.name)}</strong>${money(finalPrice({ ...product, price: item.price, sale_price: item.sale_price }))}</span>
                </label>`).join('')}
            </div>
            <p class="variation-status" id="variation-status" role="alert"></p>
        </fieldset>`;
}

// Pede a escolha que falta e leva o cliente até ela.
function askVariation() {
    const box = $('#variation-options');
    box.classList.add('is-missing');
    $('#variation-status').textContent = 'Escolha uma opção para continuar.';
    box.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    box.querySelector('input').focus({ preventScroll: true });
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
    updateDetailPrice(product);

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
        updateDetailPrice(product);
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
function orderProduct(product, fallbackName = 'produto', coupon = null, quantity = 1) {
    if (product?.sold_out) return;
    // Sem emojis: o WhatsApp Web corrompe alguns que chegam pelo link do wa.me.
    const total = product ? withQuantity(product, quantity) : null;
    const value = product ? couponPrice(total, coupon) : null;
    const discounted = product && Number(value) < Number(total.price);
    const several = quantity > 1 && Number(value) > 0;
    const lines = product
        ? [
            `*Produto:* ${product.name}`,
            ...(product.variation ? [`*Opção:* ${product.variation}`] : []),
            `*Quantidade:* ${quantityLabel(product, quantity)}`,
            ...(several ? [`*Valor ${/\bunid/i.test(product.variation || '') ? 'por pacote' : 'unitário'}:* ${money(finalPrice(product))}`] : []),
            `*${several ? 'Valor total' : 'Valor'}:* ${money(value)}${discounted ? ` (de ${money(total.price)})` : ''}`,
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

/* ============================================================
   Página inicial editada no painel ("Editar site"): ordem das
   seções, banners e textos. Sem resposta, vale o que está no HTML.
   ============================================================ */
let siteConfig = null;

const SITE_CACHE = 'v3d-site';
const SLIDE_CLASSES = { vermelho: 'slide-natal', dourado: 'slide-presepio', azul: 'slide-religiosos', verde: 'slide-custom' };
const SITE_IMAGES = {
    'presepio-completo': 'assets/presepio-completo-v3d (1).webp',
    'presepio-natalino': 'assets/presepio-natalino.webp',
};

function readSiteCache() {
    try {
        return JSON.parse(localStorage.getItem(SITE_CACHE));
    } catch {
        return null;
    }
}

// Espera a configuração por pouco tempo: numa conexão lenta, usa a da última
// visita (ou o conteúdo padrão), e a nova fica guardada para a próxima.
async function fetchSiteConfig() {
    const cached = readSiteCache();
    const request = fetch(`${API_URL}/site`)
        .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        })
        .then((config) => {
            try {
                localStorage.setItem(SITE_CACHE, JSON.stringify(config));
            } catch {
                // Sem armazenamento local, a próxima visita só não tem a cópia.
            }
            return config;
        })
        .catch((error) => {
            console.error('Erro ao carregar a configuração do site:', error);
            return cached;
        });
    const timeout = new Promise((resolve) => { setTimeout(resolve, cached ? 1200 : 2500, cached); });
    return Promise.race([request, timeout]);
}

async function setupSite() {
    if (!$('#carousel')) return; // só a página inicial é editável
    try {
        const config = await fetchSiteConfig();
        if (config) applySite(config);
    } catch (error) {
        console.error('Erro ao montar a página inicial:', error);
    } finally {
        document.documentElement.classList.remove('site-loading');
    }
}

// Título com a segunda linha colorida.
const titleHTML = (title, highlight) => escapeHTML(title).replace(/\n/g, '<br>')
    + (highlight ? `<br><em>${escapeHTML(highlight)}</em>` : '');

function slideHTML(slide, index, total) {
    const tag = index === 0 ? 'h1' : 'h2';
    const position = `style="object-position:center ${{ topo: 'top', base: 'bottom' }[slide.image_position] || 'center'}"`;
    const image = slide.image === 'produto'
        ? `<img data-image-id="${Number(slide.product_id)}" ${position} alt="" hidden>`
        : SITE_IMAGES[slide.image]
            ? `<img src="${SITE_IMAGES[slide.image]}" ${position} alt="" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>`
            : '<div class="slide-layers" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>';
    const label = `${escapeHTML(slide.button_text)} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>`;
    const href = {
        produto: productURL(slide.product_id),
        etiqueta: `produtos?etiqueta=${encodeURIComponent(slide.button_tag)}`,
        catalogo: 'produtos',
        destaque: '#natal',
    }[slide.button_action];
    return `
        <article class="slide ${SLIDE_CLASSES[slide.color] || 'slide-presepio'}" aria-roledescription="slide" aria-label="${index + 1} de ${total}">
            ${image}
            <div class="slide-copy">
                ${slide.kicker ? `<p class="slide-kicker"><i class="${escapeHTML(slide.icon)}" aria-hidden="true"></i> ${escapeHTML(slide.kicker)}</p>` : ''}
                <${tag}>${titleHTML(slide.title, slide.highlight)}</${tag}>
                ${slide.text || slide.show_price ? `<p>${escapeHTML(slide.text)} ${slide.show_price ? `<strong class="slide-price" data-price-id="${Number(slide.product_id)}"></strong>` : ''}</p>` : ''}
                ${href
                    ? `<a class="primary" href="${escapeHTML(href)}">${label}</a>`
                    : `<button class="primary" type="button" ${slide.button_action === 'whatsapp' ? 'data-whatsapp' : 'data-open-request'}>${label}</button>`}
            </div>
        </article>`;
}

function applySite(config) {
    const { sections, slides, perks, shelf, featured, custom, how } = config;
    const setText = (element, value) => {
        element.textContent = value;
        element.hidden = !value;
    };

    $('#carousel-track').innerHTML = slides.map((slide, i) => slideHTML(slide, i, slides.length)).join('');
    $('#carousel').classList.toggle('is-single', slides.length < 2);

    $('.perks').innerHTML = perks.map((item) => `
        <li><i class="${escapeHTML(item.icon)}" aria-hidden="true"></i><span><strong>${escapeHTML(item.title)}</strong> ${escapeHTML(item.text)}</span></li>`).join('');
    $('#shelf-title').textContent = shelf.title;

    const natal = $('#natal');
    const photo = natal.querySelector('.christmas-image img');
    photo.alt = featured.title;
    if (featured.image === 'produto') {
        photo.removeAttribute('src');
        photo.dataset.imageId = featured.product_id;
    } else {
        photo.src = SITE_IMAGES[featured.image];
    }
    // O brilho de vela só combina com a foto do presépio aceso.
    natal.classList.toggle('no-candle', featured.image !== 'presepio-natalino');
    const tag = natal.querySelector('.christmas-tag');
    tag.hidden = !featured.tag;
    tag.innerHTML = `<i class="fa-solid fa-star" aria-hidden="true"></i> ${escapeHTML(featured.tag)}`;
    const eyebrow = natal.querySelector('.eyebrow');
    eyebrow.hidden = !featured.eyebrow;
    eyebrow.innerHTML = `<i></i> ${escapeHTML(featured.eyebrow)}`;
    $('#natal-title').innerHTML = titleHTML(featured.title, featured.highlight);
    setText(natal.querySelector('.christmas-copy > p:not(.eyebrow):not(.christmas-price)'), featured.text);
    const list = natal.querySelector('.christmas-list');
    list.hidden = !featured.items.length;
    list.innerHTML = featured.items.map((item) => `<li><i class="fa-solid fa-check" aria-hidden="true"></i> ${escapeHTML(item)}</li>`).join('');

    const customBox = $('#personalize');
    setText(customBox.querySelector('.eyebrow'), custom.eyebrow);
    customBox.querySelector('h2').innerHTML = titleHTML(custom.title, custom.highlight);
    setText(customBox.querySelector('p:not(.eyebrow)'), custom.text);
    $('#custom-open').innerHTML = `${escapeHTML(custom.button_text)} <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>`;

    const howBox = $('#como-funciona');
    setText(howBox.querySelector('.eyebrow'), how.eyebrow);
    howBox.querySelector('h2').innerHTML = titleHTML(how.title);
    howBox.querySelectorAll('.steps article').forEach((step, i) => {
        step.querySelector('h3').textContent = how.steps[i].title;
        setText(step.querySelector('p'), how.steps[i].text);
    });

    // Monta a página na ordem escolhida. Banners, vantagens e "Mais procurados"
    // ficam dentro de um .storefront, e as vitrines dentro de um .vitrines:
    // vizinhos do mesmo tipo dividem a mesma caixa, o que mantém os espaços.
    const main = document.querySelector('main');
    const parts = {
        banner: $('.banners'), vantagens: $('.perks'), 'mais-procurados': $('#shelf-main'),
        destaque: natal, personalize: customBox, 'como-funciona': howBox,
    };
    let box = null;
    const boxFor = (className) => {
        if (!box?.classList.contains(className)) {
            box = document.createElement('div');
            box.className = className;
            box.shelves = [];
            blocks.push(box);
        }
        return box;
    };
    const blocks = [];
    sections.forEach((section) => {
        if (section.id === 'vitrine') {
            boxFor('vitrines').shelves.push(section);
        } else if (['banner', 'vantagens', 'mais-procurados'].includes(section.id)) {
            boxFor('storefront').append(parts[section.id]);
        } else if (parts[section.id]) {
            box = null;
            blocks.push(parts[section.id]);
        }
    });
    main.id = 'inicio'; // destino do logo, seja qual for a primeira seção
    main.replaceChildren(...blocks);

    // Menu e rodapé: sem links para seções escondidas.
    document.querySelectorAll('nav a[href="#natal"]').forEach((link) => { link.textContent = featured.menu; });
    document.querySelectorAll('nav a[href^="#"]').forEach((link) => {
        link.hidden = !document.getElementById(link.getAttribute('href').slice(1));
    });

    siteConfig = config;
}

async function loadProducts() {
    const productPage = $('#product-page');
    if ($('#result-count')) $('#result-count').textContent = 'Carregando produtos...';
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
        await siteReady;
        if ($('#result-count')) $('#result-count').textContent = 'Não foi possível carregar os produtos.';
        const box = $('#products') || $('#shelf-main .shelf-track');
        if (box) box.innerHTML = '<p class="load-error">Erro de conexão com o catálogo. Tente novamente mais tarde.</p>';
        if ($('#empty')) $('#empty').hidden = true;
        return;
    }

    await siteReady;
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
    fillBanners();
    if ($('#shelf-main')) fillShelf($('#shelf-main'));
    renderCategoryShelves();
    setupChristmas(featuredProduct());
}

/* ============================================================
   Primeira tela: banners e prateleira "Mais procurados"
   ============================================================ */

const hasPhoto = (product) => product.has_image !== 0 && Boolean(product.image);
const withTag = (tag) => (product) => productTags(product).some((item) => normalize(item) === normalize(tag));

// Fotos, preços e "a partir de" dos banners vêm do catálogo, então seguem
// certos mesmo quando os produtos mudam no painel.
function fillBanners() {
    const productOf = (id, name) => id ? productById(id) : findProduct(...normalize(name).split(' '));
    document.querySelectorAll('[data-image-of], [data-image-id]').forEach((img) => {
        const product = productOf(img.dataset.imageId, img.dataset.imageOf);
        if (!product || !hasPhoto(product)) return;
        img.onerror = () => { img.hidden = true; };
        img.onload = () => { img.hidden = false; };
        img.src = imageURL(product);
    });
    // Preço do banner: "De R$ X por R$ Y" só quando há promoção; senão, o valor.
    document.querySelectorAll('[data-price-of], [data-price-id]').forEach((item) => {
        const product = productOf(item.dataset.priceId, item.dataset.priceOf);
        if (!product || !(Number(finalPrice(product)) > 0)) return;
        item.innerHTML = fromLabel(product) + (Number(finalPrice(product)) < Number(product.price)
            ? `De <s>${money(product.price)}</s> por ${money(finalPrice(product))}`
            : money(finalPrice(product)));
    });
}

/* Prateleiras: a "Mais procurados" da primeira tela e uma vitrine por
   categoria. Cada uma é um elemento .shelf com data-tag ('' = todas). */
const SHELF_SIZE = 12;
// Categorias com menos produtos que isso não ganham vitrine própria.
const SHELF_MIN = 3;

// Texto e ícone de cada vitrine (nome da etiqueta sem acento, minúsculo).
// Etiquetas novas, cadastradas depois, aparecem com o nome e um ícone padrão.
const SHELF_COPY = {
    natal: { title: 'Natal V3D', text: 'Enfeites, presépios e presentes para o fim de ano.', icon: 'fa-gift' },
    religiosos: { title: 'Religiosos', text: 'Fé que decora o seu espaço.', icon: 'fa-hands-praying' },
    personalizados: { title: 'Personalizados', text: 'Com o seu nome, a sua marca, o seu jeito.', icon: 'fa-wand-magic-sparkles' },
    chaveiros: { title: 'Chaveiros', text: 'Pequenos, úteis e com a sua cara.', icon: 'fa-key' },
    decoracao: { title: 'Decoração', text: 'Peças que dão vida ao ambiente.', icon: 'fa-couch' },
    kit: { title: 'Kits', text: 'Conjuntos prontos para presentear.', icon: 'fa-box-open' },
    fitness: { title: 'Fitness', text: 'Para quem vive o treino.', icon: 'fa-dumbbell' },
};

// Etiquetas com quantidade de produtos, da maior para a menor.
function tagCounts() {
    const counts = new Map();
    products.flatMap(productTags).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
}

// Vitrines sem a configuração do painel: Natal primeiro (temática), depois
// as outras da maior para a menor.
function defaultShelves() {
    const tags = tagCounts().filter(([, count]) => count >= SHELF_MIN).map(([tag]) => tag)
        .sort((a, b) => Number(normalize(b) === 'natal') - Number(normalize(a) === 'natal'));
    return tags.map((tag) => {
        const copy = SHELF_COPY[normalize(tag)] || { title: tag, text: '', icon: 'fa-cube' };
        return { tag, ...copy, icon: `fa-solid ${copy.icon}` };
    });
}

function renderCategoryShelves() {
    document.querySelectorAll('.vitrines').forEach((box) => {
        box.innerHTML = (box.shelves || defaultShelves())
            .filter(({ tag }) => products.some(withTag(tag)))
            .map(categoryShelfHTML).join('');
        box.querySelectorAll('.shelf').forEach(bindShelf);
    });
    fillAllShelves();
}

function categoryShelfHTML({ tag, ...copy }) {
    const key = normalize(tag);
    const id = `vitrine-${key.replace(/[^a-z0-9]+/g, '-')}`;
    const xmas = key === 'natal';
    return `
    <section class="shelf shelf-category${xmas ? ' shelf-xmas xmas-panel' : ''}" data-tag="${escapeHTML(tag)}" aria-labelledby="${id}">
        ${xmas ? '<span class="xmas-snow" aria-hidden="true"></span>' : ''}
        <div class="shelf-head">
            <span class="shelf-icon" aria-hidden="true"><i class="${escapeHTML(copy.icon)}"></i></span>
            <div class="shelf-heading">
                <h2 id="${id}" class="shelf-title">${escapeHTML(copy.title)}</h2>
                ${copy.text ? `<p>${escapeHTML(copy.text)}</p>` : ''}
            </div>
            <a class="shelf-all" href="produtos?etiqueta=${encodeURIComponent(tag)}">Ver todos <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
        </div>
        <div class="shelf-row">
            <button class="shelf-arrow prev" type="button" data-shelf-step="-1" aria-label="Produtos anteriores de ${escapeHTML(copy.title)}"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
            <div class="shelf-track" aria-labelledby="${id}"></div>
            <button class="shelf-arrow next" type="button" data-shelf-step="1" aria-label="Próximos produtos de ${escapeHTML(copy.title)}"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
        </div>
    </section>`;
}

// Destaques primeiro, depois as novidades, depois o resto. Com "seen", os
// produtos que já apareceram numa vitrine de cima vão para o fim (todo item
// de Natal também é Decoração, e as vitrines não ficam repetidas).
function fillShelf(shelf, seen = null) {
    const track = shelf.querySelector('.shelf-track');
    const tag = shelf.dataset.tag || '';
    const rank = (product) => (seen?.has(product.id) ? 8 : 0)
        + (product.sold_out ? 4 : 0) - (product.featured ? 2 : 0) - (product.is_new ? 1 : 0);
    // "Mais procurados" com os produtos escolhidos no painel, na ordem de lá.
    const chosen = shelf.id === 'shelf-main' ? (siteConfig?.shelf.product_ids || []).map(productById).filter(Boolean) : [];
    const list = chosen.length ? chosen : products
        .filter(tag ? withTag(tag) : () => true)
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, SHELF_SIZE);
    track.innerHTML = list.map((product) => cardHTML(product, 'shelf-card', { plain: true })).join('');
    list.forEach((product) => seen?.add(product.id));
    updateShelfArrows(shelf);
}

function fillAllShelves({ keepScroll = false } = {}) {
    const seen = new Set();
    document.querySelectorAll('.shelf').forEach((shelf) => {
        const track = shelf.querySelector('.shelf-track');
        const scroll = track.scrollLeft;
        // A "Mais procurados" mostra os destaques sem marcar como vistos.
        fillShelf(shelf, shelf.classList.contains('shelf-category') ? seen : null);
        track.scrollLeft = keepScroll ? scroll : 0;
        updateShelfArrows(shelf);
    });
}

function updateShelfArrows(shelf) {
    const track = shelf.querySelector('.shelf-track');
    const max = track.scrollWidth - track.clientWidth - 2;
    shelf.querySelector('.shelf-arrow.prev')?.toggleAttribute('disabled', track.scrollLeft <= 2);
    shelf.querySelector('.shelf-arrow.next')?.toggleAttribute('disabled', track.scrollLeft >= max);
}

function bindShelf(shelf) {
    const track = shelf.querySelector('.shelf-track');
    track.addEventListener('scroll', () => requestAnimationFrame(() => updateShelfArrows(shelf)), { passive: true });
    shelf.querySelectorAll('[data-shelf-step]').forEach((button) => button.addEventListener('click', () => {
        track.scrollBy({ left: Number(button.dataset.shelfStep) * track.clientWidth * 0.9, behavior: reducedMotion ? 'auto' : 'smooth' });
    }));
}

function setupShelf() {
    window.addEventListener('resize', () => document.querySelectorAll('.shelf').forEach(updateShelfArrows));
    const main = $('#shelf-main');
    if (!main) return;
    bindShelf(main);
}

// Carrossel: rola com o dedo (scroll-snap), pelas setas ou pelos pontos, e
// troca sozinho a cada 6 s, pausando com o mouse ou o foco em cima.
function setupCarousel() {
    const carousel = $('#carousel');
    const track = $('#carousel-track');
    const dots = $('#carousel-dots');
    if (!carousel || !track || !dots) return;
    const slides = [...track.children];
    let index = 0;
    let paused = false;

    dots.innerHTML = slides.map((_, i) => `<button type="button" aria-label="Ir para o banner ${i + 1}"></button>`).join('');
    const dotButtons = [...dots.children];

    const mark = () => {
        dotButtons.forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
        slides.forEach((slide, i) => slide.classList.toggle('is-active', i === index));
    };
    // Na troca pelas setas, pontos ou autoplay o encaixe (scroll-snap) fica
    // desligado: com ele ligado o navegador pode parar a animação no meio.
    // Onde existe, o evento "scrollend" diz quando a rolagem acabou de fato;
    // nos outros navegadores, espera a rolagem ficar parada por um tempo.
    const hasScrollEnd = 'onscrollend' in window;
    let settle;
    let animatingUntil = 0;
    const goTo = (i) => {
        index = (i + slides.length) % slides.length;
        if (Math.round(track.scrollLeft) === index * track.clientWidth) {
            mark();
            return;
        }
        track.style.scrollSnapType = 'none';
        track.scrollTo({ left: index * track.clientWidth, behavior: reducedMotion ? 'auto' : 'smooth' });
        mark();
        if (hasScrollEnd) return;
        animatingUntil = Date.now() + 1000;
        clearTimeout(settle);
        settle = setTimeout(settled, 1000);
    };
    // Rolagem parou: volta o encaixe e marca o slide que ficou na tela
    // (o usuário pode ter arrastado com o dedo).
    function settled() {
        track.style.scrollSnapType = '';
        const current = Math.round(track.scrollLeft / track.clientWidth);
        if (current !== index && slides[current]) {
            index = current;
            mark();
        }
    }
    if (hasScrollEnd) {
        track.addEventListener('scrollend', settled);
    } else {
        track.addEventListener('scroll', () => {
            clearTimeout(settle);
            settle = setTimeout(settled, Math.max(150, animatingUntil - Date.now()));
        }, { passive: true });
    }

    let timer;
    const restart = () => {
        clearInterval(timer);
        if (reducedMotion) return;
        timer = setInterval(() => {
            if (!paused && !document.hidden) goTo(index + 1);
        }, 6000);
    };
    dotButtons.forEach((dot, i) => dot.addEventListener('click', () => { goTo(i); restart(); }));
    carousel.querySelectorAll('[data-slide-step]').forEach((button) => button.addEventListener('click', () => {
        goTo(index + Number(button.dataset.slideStep));
        restart();
    }));
    window.addEventListener('resize', () => { track.scrollLeft = index * track.clientWidth; });

    carousel.addEventListener('pointerenter', () => { paused = true; });
    carousel.addEventListener('pointerleave', () => { paused = false; });
    carousel.addEventListener('focusin', () => { paused = true; });
    carousel.addEventListener('focusout', () => { paused = false; });
    restart();
    mark();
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

const productById = (id) => products.find((product) => String(product.id) === String(id));

// Produto da seção de destaque: o escolhido no painel ou, sem configuração,
// o Presépio Natalino Iluminado.
function featuredProduct() {
    return siteConfig ? productById(siteConfig.featured.product_id) : findProduct('presepio', 'iluminado');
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
        // O mesmo produto pode estar em várias prateleiras; elas ficam onde estavam.
        fillAllShelves({ keepScroll: true });
        document.querySelectorAll(`[data-fav="${id}"]`).forEach((heart) => {
            if (favorites.has(id)) heart.classList.add('pop');
        });
    } else if (button.hasAttribute('data-category')) {
        category = button.dataset.category;
        onlyFav = false;
        render();
    } else if (button.hasAttribute('data-request')) {
        const product = products.find((item) => Number(item.id) === Number(button.dataset.request));
        if (hasVariations(product) && !chosenVariation) askVariation();
        else orderProduct(withVariation(product, chosenVariation), 'produto', appliedCoupon, chosenQuantity);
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
    const product = featuredProduct();
    // Com variações, a escolha é feita na página do produto
    if (hasVariations(product)) location.href = productURL(product.id);
    else orderProduct(product, siteConfig?.featured.title || 'Presépio Natalino Iluminado');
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


document.querySelectorAll('[data-year]').forEach((item) => { item.textContent = new Date().getFullYear(); });

const siteReady = setupSite().then(() => {
    setupScrollUI();
    setupCarousel();
    setupShelf();
    setupReveals();
});
loadProducts();