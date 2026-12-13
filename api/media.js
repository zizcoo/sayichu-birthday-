const { URL } = require('url');
const { applyHeaders, sendJson } = require('../lib/http');
const { getAssetForCard } = require('../lib/storage');

/**
 * GET /api/media?card=<cardId>&file=<fileId> — streams stored media scoped strictly to a card.
 * @param {import('http').IncomingMessage & { query?: Record<string, string> }} req
 * @param {import('http').ServerResponse} res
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

    const asset = await getAssetForCard(cardId, fileId);
    if (!asset) {
      sendJson(res, 404, { error: 'Media not found' });
      return;
    }

    applyHeaders(res, {
      'Content-Type': asset.mimeType,
      'Cache-Control': 'private, max-age=3600',
      'Content-Length': String(asset.buffer.length)
    });
    res.statusCode = 200;
    res.end(asset.buffer);
  } catch {
    sendJson(res, 500, { error: 'Unable to load media' });
  }
};
