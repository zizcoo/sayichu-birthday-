const { URL } = require('url');
const { applyHeaders, sendJson } = require('../lib/http');
const { getAssetRangeForCard } = require('../lib/storage');

function isDirectDownloadOrCrossSite(req) {
  const h = (req && req.headers) || {};
  const mode = String(h['sec-fetch-mode'] || '').toLowerCase();
  const dest = String(h['sec-fetch-dest'] || '').toLowerCase();
  const site = String(h['sec-fetch-site'] || '').toLowerCase();
  const accept = String(h.accept || '').toLowerCase();

  if (site === 'cross-site') return true;
  if (mode === 'navigate') return true;
  if (dest === 'document' || dest === 'iframe' || dest === 'object' || dest === 'embed') return true;
  if (!dest && accept.includes('text/html')) return true;
  return false;
}

/**
 * GET /api/media?card=<cardId>&file=<fileId> — streams stored media scoped strictly to a card (supports HTTP Range 206).
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (isDirectDownloadOrCrossSite(req)) {
    applyHeaders(res, { 'Vary': 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site', 'Cache-Control': 'no-store' });
    res.statusCode = 403;
    res.end(JSON.stringify({ error: 'Direct media download is disabled.' }));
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
      'Content-Disposition': 'inline',
      'Vary': 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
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
