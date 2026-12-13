const { URL } = require('url');
const { renderCardHtml, renderNotFoundHtml } = require('../lib/cardTemplate');
const { sendHtml } = require('../lib/http');
const { getCard } = require('../lib/storage');

function extractCardId(req) {
  if (req && req.query && typeof req.query.id === 'string' && req.query.id) {
    return req.query.id;
  }
  const parsed = new URL((req && req.url) || '/', 'http://localhost');
  const fromQuery = parsed.searchParams.get('id');
  if (fromQuery) return fromQuery;

  const pathMatch = /^\/card\/([a-zA-Z0-9_-]+)\/?$/.exec(parsed.pathname);
  if (pathMatch) return pathMatch[1];

  const routeMatches = req && req.headers && req.headers['x-now-route-matches'];
  if (typeof routeMatches === 'string' && routeMatches) {
    const params = new URLSearchParams(routeMatches);
    const matched = params.get('1') || params.get('id');
    if (matched) return matched;
  }
  return '';
}

/**
 * GET /api/card?id=<cardId> (and rewritten /card/:id) — renders instant Birthday Card HTML.
 * @param {import('http').IncomingMessage & { query?: Record<string, string> }} req
 * @param {import('http').ServerResponse} res
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    sendHtml(res, 405, renderNotFoundHtml());
    return;
  }

  try {
    const cardId = extractCardId(req);
    const card = await getCard(cardId);
    if (!card) {
      sendHtml(res, 404, renderNotFoundHtml());
      return;
    }

    sendHtml(res, 200, renderCardHtml(card));
  } catch (err) {
    console.error('[api/card]', err && err.message);
    sendHtml(res, 500, renderNotFoundHtml());
  }
};
