const { enforceRateLimit, readJsonBody, sendJson } = require('../lib/http');
const {
  deleteAllCards,
  deleteCardById,
  getPinStatus,
  listCardsSummary,
  setupInitialPin,
  verifyAdminPin
} = require('../lib/manageStore');
const { checkRateLimit, getClientKey, peekRateLimit } = require('../lib/rateLimit');

const FAIL_BUCKET = 'manage-pin-fail';
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;

/**
 * GET / POST /api/manage — PIN-protected, privacy-safe Card Manager API.
 */
module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    if (!enforceRateLimit(req, res, 'manage-status', 40, 60000)) return;
    try {
      const status = await getPinStatus();
      sendJson(res, 200, status);
    } catch {
      sendJson(res, 500, { error: 'Unable to check manager status.' });
    }
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const clientKey = getClientKey(req);
  const lock = peekRateLimit(FAIL_BUCKET, clientKey, MAX_FAILS, FAIL_WINDOW_MS);
  if (!lock.allowed) {
    sendJson(res, 429, { error: `Too many failed PIN attempts. Try again in ${lock.retryAfterSec}s.` });
    return;
  }

  try {
    const body = await readJsonBody(req, 16384);
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'setup') {
      const created = await setupInitialPin(body.pin);
      sendJson(res, 201, { ok: true, ...created });
      return;
    }

    const pinOk = await verifyAdminPin(body.pin);
    if (!pinOk) {
      checkRateLimit(FAIL_BUCKET, clientKey, MAX_FAILS, FAIL_WINDOW_MS);
      sendJson(res, 401, { error: 'Invalid Admin PIN.' });
      return;
    }

    if (action === 'list') {
      const cards = await listCardsSummary();
      sendJson(res, 200, { ok: true, cards });
      return;
    }

    if (action === 'delete') {
      const out = await deleteCardById(body.cardId);
      sendJson(res, 200, { ok: true, ...out });
      return;
    }

    if (action === 'delete-all') {
      const out = await deleteAllCards();
      sendJson(res, 200, { ok: true, ...out });
      return;
    }

    sendJson(res, 400, { error: 'Unknown action.' });
  } catch (err) {
    const status = (err && err.statusCode) || 500;
    sendJson(res, status, { error: status >= 500 ? 'Card Manager error.' : err.message });
  }
};
