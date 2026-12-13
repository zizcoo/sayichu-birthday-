const { enforceRateLimit, readJsonBody, sendJson } = require('../lib/http');
const { saveAsset } = require('../lib/storage');
const { MAX_UPLOAD_BYTES, validateUploadAsset } = require('../lib/validation');

const MAX_JSON_UPLOAD_BYTES = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 16384;

/**
 * POST /api/upload — public rate-limited upload for one photo, custom GIF, or custom song.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'upload', 30, 60000)) return;

  try {
    const body = await readJsonBody(req, MAX_JSON_UPLOAD_BYTES);
    if (typeof body.dataBase64 !== 'string' || !body.dataBase64) {
      sendJson(res, 400, { error: 'Missing file payload.' });
      return;
    }

    const buffer = Buffer.from(body.dataBase64, 'base64');
    const validation = validateUploadAsset({
      kind: body.kind,
      mimeType: body.mimeType,
      buffer
    });
    if (!validation.ok) {
      sendJson(res, validation.status || 400, { error: validation.error });
      return;
    }

    const saved = await saveAsset({
      buffer,
      mimeType: validation.mimeType,
      kind: body.kind
    });
    sendJson(res, 201, saved);
  } catch (err) {
    const status = (err && err.statusCode) || 500;
    sendJson(res, status, { error: status < 500 ? err.message : 'Unable to save upload.' });
  }
};
