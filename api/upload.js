const { enforceRateLimit, readJsonBody, sendJson } = require('../lib/http');
const { saveAssetChunk } = require('../lib/storage');
const { MAX_CHUNK_BYTES, MAX_UPLOAD_BYTES, validateUploadAsset } = require('../lib/validation');

const MAX_JSON_UPLOAD_BYTES = Math.ceil((Math.max(MAX_UPLOAD_BYTES, MAX_CHUNK_BYTES) * 4) / 3) + 32768;

/**
 * POST /api/upload — public rate-limited upload for photos, stickers, and single/chunked MP3 audio (up to 15 MB).
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'upload', 90, 60000)) return;

  try {
    const body = await readJsonBody(req, MAX_JSON_UPLOAD_BYTES);
    if (typeof body.dataBase64 !== 'string' || !body.dataBase64) {
      sendJson(res, 400, { error: 'Missing file payload.' });
      return;
    }

    const chunkIndex = Number.isInteger(body.chunkIndex) ? body.chunkIndex : 0;
    const totalChunks = Number.isInteger(body.totalChunks) ? body.totalChunks : 1;
    const isFollowUpChunk = totalChunks > 1 && chunkIndex > 0;

    const buffer = Buffer.from(body.dataBase64, 'base64');
    const validation = validateUploadAsset({
      kind: body.kind,
      mimeType: body.mimeType,
      buffer,
      isFollowUpChunk
    });
    if (!validation.ok) {
      sendJson(res, validation.status || 400, { error: validation.error });
      return;
    }

    const finalBuffer = validation.normalizedBuffer || buffer;
    const saved = await saveAssetChunk({
      uploadId: body.uploadId || null,
      chunkIndex,
      totalChunks,
      buffer: finalBuffer,
      mimeType: validation.mimeType || body.mimeType || 'audio/mpeg',
      kind: body.kind
    });
    sendJson(res, 201, saved);
  } catch (err) {
    const status = (err && err.statusCode) || 500;
    sendJson(res, status, { error: status < 500 ? err.message : 'Unable to save upload.' });
  }
};
