// Acesso ao catálogo pelo servidor. A API só responde a pedidos com a origem
// do site, então o Origin vai fixo aqui (o navegador manda sozinho, o servidor não).
const API_URL = 'https://v3d-dashboard-kappa.vercel.app/api';
const SITE_ORIGIN = 'https://site-v3d.vercel.app';

const apiFetch = (path) => fetch(`${API_URL}${path}`, { headers: { Origin: SITE_ORIGIN } });

async function findProduct(id) {
    if (!/^\d+$/.test(String(id ?? ''))) return null;
    const response = await apiFetch('/produtos');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const list = Array.isArray(data) ? data : data.products || data.produtos || [];
    return list.find((product) => String(product.id) === String(id)) || null;
}

module.exports = { apiFetch, findProduct };
