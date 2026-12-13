const { URL } = require('url');
const { applyHeaders, sendJson } = require('../lib/http');
const { getAssetRangeForCard } = require('../lib/storage');

/**
 * GET /api/media?card=<cardId>&file=<fileId> — streams stored media scoped strictly to a card (supports HTTP Range 206).
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const cardId = (req.query && req.query.card) || parsedUrl.searchParams.get('card') || '';
    const fileId = (req.query && req.query.file) || parsedUrl.searchParams.get('file') || '';
    const rangeHeader = req.headers && (req.headers.range || req.headers.Range);

    const asset = await getAssetRangeForCard(cardId, fileId, rangeHeader);
    if (!asset) {
      sendJson(res, 404, { error: 'Media not found' });
      return;
    }

    const ttl = typeof asset.maxAgeSec === 'number' ? asset.maxAgeSec : 2592000;
    const cacheHeader = ttl > 0
      ? `public, max-age=${ttl}, s-maxage=${ttl}`
      : 'no-store';
    const extraHeaders = {
      'Content-Type': asset.mimeType,
      'Cache-Control': cacheHeader,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(asset.buffer.length)
    };
    if (asset.status === 206) {
      extraHeaders['Content-Range'] = `bytes ${asset.start}-${asset.end}/${asset.totalSize}`;
    }

    applyHeaders(res, extraHeaders);
    res.statusCode = asset.status;
    res.end(asset.buffer);
  } catch {
    sendJson(res, 500, { error: 'Unable to load media' });
  }
};
