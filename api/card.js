const { URL } = require('url');
const { renderCardHtml, renderNotFoundHtml } = require('../lib/cardTemplate');
const { sendHtml } = require('../lib/http');
const { getCard } = require('../lib/storage');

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
    const parsed = new URL(req.url || '/', 'http://localhost');
    const cardId = (req.query && req.query.id) || parsed.searchParams.get('id') || '';
    const card = await getCard(cardId);
    if (!card) {
      sendHtml(res, 404, renderNotFoundHtml());
      return;
    }

    sendHtml(res, 200, renderCardHtml(card));
  } catch {
    sendHtml(res, 500, renderNotFoundHtml());
  }
};
