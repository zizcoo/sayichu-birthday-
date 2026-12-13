const { enforceRateLimit, readJsonBody, sendJson } = require('../lib/http');
const { saveCard } = require('../lib/storage');
const { validateCardPayload } = require('../lib/validation');

/**
 * POST /api/cards — public rate-limited birthday card link generator.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'cards', 10, 60000)) return;

  try {
    const body = await readJsonBody(req, 65536);
    const result = validateCardPayload(body);
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }

    const saved = await saveCard(result.data);
    sendJson(res, 201, {
      cardId: saved.cardId,
      url: `/card/${saved.cardId}`,
      expiresAt: saved.expiresAt
    });
  } catch (err) {
    const msg = (err && err.message) || '';
    const isClientErr = msg.startsWith('Referenced asset') || msg.startsWith('Asset kind mismatch');
    const status = isClientErr ? 400 : (err && err.statusCode) || 500;
    sendJson(res, status, { error: status >= 500 ? 'Could not generate card right now.' : msg });
  }
};
