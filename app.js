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

function filtered() {
    const result = products.filter((product) => (
        (category === 'Todos' || product.category === category) &&
        (!onlyFav || favorites.has(Number(product.id))) &&
        normalize([product.name, product.category, product.desc, product.material].join(' '))
            .includes(normalize($('#search').value.trim()))
    ));
    const sort = $('#sort').value;

    if (sort === 'az') result.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (sort === 'za') result.sort((a, b) => b.name.localeCompare(a.name, 'pt-BR'));
    return result;
}

function renderFilters() {
    const categories = ['Todos', ...new Set(products.map((product) => product.category).filter(Boolean))];

    $('#filters').innerHTML = categories.map((item) => `
        <button type="button" data-category="${escapeHTML(item)}" class="${item === category ? 'active' : ''}" aria-pressed="${item === category}">
            ${escapeHTML(item)}
            <span>${item === 'Todos' ? products.length : products.filter((product) => product.category === item).length}</span>
        </button>
    `).join('');
}

function render() {
    const matches = filtered();
    const limit = Number($('#products').dataset.limit);
    const list = limit ? matches.slice(0, limit) : matches;

    $('#products').innerHTML = list.map((product) => `
        <article class="card">
            <div class="product-image">
                <button class="photo-button" data-product="${product.id}" aria-label="Ver detalhes de ${escapeHTML(product.name)}">
                    <img class="photo" src="${imageURL(product)}" alt="${escapeHTML(product.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/placeholder.webp'">
                </button>
                <button class="heart" data-fav="${product.id}" aria-label="Favoritar ${escapeHTML(product.name)}" aria-pressed="${favorites.has(Number(product.id))}">
                    <i class="fa-${favorites.has(Number(product.id)) ? 'solid' : 'regular'} fa-heart"></i>
                </button>
            </div>
            <p class="category">${escapeHTML(product.category || 'Impressão 3D')}</p>
            <h3><a href="${productURL(product.id)}" data-product="${product.id}">${escapeHTML(product.name)}</a></h3>
            <div class="card-bottom">
                <strong>${money(product.price)}</strong>
                <button data-product="${product.id}" aria-label="Ver ${escapeHTML(product.name)}">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i>
                </button>
            </div>
        </article>
    `).join('');

    revealCards();

    $('#empty').hidden = matches.length > 0;
    $('#result-count').textContent = `${list.length}${matches.length > list.length ? ` de ${matches.length}` : ''} ${matches.length === 1 ? 'produto encontrado' : 'produtos encontrados'}`;
    $('#fav-count').innerHTML = `<i class="fa-${onlyFav ? 'solid' : 'regular'} fa-heart"></i> ${products.filter((product) => favorites.has(Number(product.id))).length}`;
    $('#saved').setAttribute('aria-pressed', String(onlyFav));

    $('#filters').querySelectorAll('[data-category]').forEach((button) => {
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

    content.innerHTML = `
        <div class="detail-layout">
            <img src="${imageURL(product)}" alt="${escapeHTML(product.name)}" onerror="this.onerror=null;this.src='assets/placeholder.webp'">
            <div class="detail-info">
                <p class="eyebrow">${escapeHTML(product.category || 'PRODUTO V3D')}</p>
                <h1>${escapeHTML(product.name)}</h1>
                <p>${escapeHTML(description)}</p>
                <p class="detail-price">${money(product.price)}</p>
                <dl>
                    <dt>Material</dt><dd>${escapeHTML(product.material || 'A consultar')}</dd>
                    <dt>Dimensões</dt><dd>${escapeHTML(product.size || 'A consultar')}</dd>
                    <dt>Cores disponíveis</dt><dd>${colors.length ? escapeHTML(colors.join(', ')) : 'Consultar disponibilidade'}</dd>
                </dl>
                <button class="primary" data-request="${product.id}">
                    Solicitar pelo WhatsApp <i class="fa-brands fa-whatsapp"></i>
                </button>
                <button class="outline share-button" data-share="${product.id}">
                    <i class="fa-solid fa-share-nodes"></i> Compartilhar link do produto
                </button>
            </div>
        </div>`;
}

function openWhatsApp(message) {
    if (!/^\d{12,15}$/.test(WHATSAPP_NUMBER)) return false;
    // O preço formatado usa espaço não separável ("R$ 80,00"); troca por espaço comum.
    message = message.replace(/ /g, ' ');
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    return true;
}

// Abre o WhatsApp direto com a mensagem do produto (*texto* fica em negrito no WhatsApp).
function orderProduct(product, fallbackName = 'produto') {
    // Sem emojis: o WhatsApp Web corrompe alguns que chegam pelo link do wa.me.
    const lines = product
        ? [
            `*Produto:* ${product.name}`,
            `*Valor:* ${money(product.price)}`,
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
        $('#request-form').elements.idea.value = `Tenho interesse no produto ${product.name} (código ${product.id}), valor ${money(product.price)}. Gostaria de confirmar disponibilidade e prazo.`;
    }
    $('#request').showModal();
}

function reset() {
    category = 'Todos';
    onlyFav = false;
    $('#search').value = '';
    $('#sort').value = 'featured';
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
    renderFilters();
    render();

    // O hero mostra a foto do presépio completo.
    const featured = findProduct('presepio', 'completo')
        || products.find((product) => product.has_image && product.image) || products[0];
    const heroButton = $('#hero-product');
    if (featured && heroButton) {
        heroButton.dataset.product = featured.id;
        heroButton.setAttribute('aria-label', `Ver ${featured.name}`);
    }
    setupChristmas(findNativity());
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
    price.textContent = money(product.price);
    price.hidden = false;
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
        orderProduct(products.find((product) => Number(product.id) === Number(button.dataset.request)));
    } else if (button.classList.contains('close')) {
        button.closest('dialog').close();
    }
});

$('#search')?.addEventListener('input', render);
$('#sort')?.addEventListener('change', render);
$('#reset')?.addEventListener('click', reset);
$('#empty-reset')?.addEventListener('click', reset);
$('#saved')?.addEventListener('click', () => {
    onlyFav = !onlyFav;
    category = 'Todos';
    $('#search').value = '';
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


setupMarquee();
setupReveals();
loadProducts();