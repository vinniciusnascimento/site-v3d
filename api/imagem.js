// Foto do produto para a prévia do link. A API não entrega a imagem sem a origem
// do site (o WhatsApp não manda), e algumas fotos passam de 1 MB, grandes demais
// para a prévia. Aqui a foto é buscada, reduzida e convertida para JPEG.
const sharp = require('sharp');
const { apiFetch } = require('./_catalogo');

module.exports = async (req, res) => {
    const id = String(req.query.id || '');
    if (!/^\d+$/.test(id)) return res.status(400).send('id inválido');

    try {
        const response = await apiFetch(`/produtos/${id}/imagem`);
        if (!response.ok) return res.status(404).send('imagem não encontrada');

        const jpeg = await sharp(Buffer.from(await response.arrayBuffer()))
            .resize(800, 800, { fit: 'cover' })
            .flatten({ background: '#141912' })
            .jpeg({ quality: 80, mozjpeg: true })
            .toBuffer();

        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
        return res.status(200).send(jpeg);
    } catch (error) {
        console.error('Erro ao gerar imagem da prévia:', error);
        return res.status(500).send('erro ao gerar imagem');
    }
};
