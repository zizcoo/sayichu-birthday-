const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_PHOTOS_PER_CARD = 20;
const ALLOWED_STICKER_IDS = new Set(['cake', 'sparkles', 'heart', 'party', 'balloon', 'bear']);
const ASSET_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const GIF_MIMES = new Set(['image/gif', 'image/webp']);
const AUDIO_MIMES = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a']);

/**
 * Inspects file magic bytes to verify real image or audio content regardless of filename.
 * @param {Buffer} buf
 * @returns {string | null}
 */
function detectMagicMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';

  const head6 = buf.slice(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'image/gif';

  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF') {
    const sub = buf.slice(8, 12).toString('ascii');
    if (sub === 'WEBP') return 'image/webp';
    if (sub === 'WAVE') return 'audio/wav';
  }
  if (buf.slice(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return 'audio/mpeg';
  }
  if (buf.slice(0, 4).toString('ascii') === 'OggS') return 'audio/ogg';
  if (buf.length >= 12 && buf.slice(4, 8).toString('ascii') === 'ftyp') return 'audio/mp4';
  return null;
}

/**
 * Validates an uploaded photo, custom GIF, or custom audio buffer.
 * @param {{ kind: string, mimeType: string, buffer: Buffer }} input
 * @returns {{ ok: boolean, status?: number, error?: string, mimeType?: string }}
 */
function validateUploadAsset({ kind, mimeType, buffer }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, status: 400, error: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 413, error: 'File exceeds the 3 MB limit per file.' };
  }
  const detected = detectMagicMime(buffer);
  const declared = typeof mimeType === 'string' ? mimeType.toLowerCase().split(';')[0].trim() : '';

  if (kind === 'photo') {
    if (!detected || !IMAGE_MIMES.has(detected) || (declared && !IMAGE_MIMES.has(declared))) {
      return { ok: false, status: 400, error: 'Photos must be valid PNG, JPEG, WebP, or GIF images.' };
    }
    return { ok: true, mimeType: detected };
  }
  if (kind === 'gif' || kind === 'sticker') {
    if (!detected || !IMAGE_MIMES.has(detected) || (declared && !IMAGE_MIMES.has(declared))) {
      return { ok: false, status: 400, error: 'Custom sticker must be a valid PNG, WebP, JPG, or GIF image.' };
    }
    return { ok: true, mimeType: detected };
  }
  if (kind === 'audio') {
    if (!detected || !AUDIO_MIMES.has(detected)) {
      return { ok: false, status: 400, error: 'Custom song must be a valid MP3, WAV, OGG, or M4A audio file.' };
    }
    return { ok: true, mimeType: detected };
  }
  return { ok: false, status: 400, error: 'Unsupported upload kind.' };
}

/**
 * Trims and caps a plain-text string field.
 * @param {unknown} value
 * @param {number} maxLen
 * @param {string} fallback
 * @returns {string}
 */
function cleanText(value, maxLen, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/\r\n/g, '\n').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

/**
 * Normalizes birthday lyrics from multiline text or string array into clean lines.
 * @param {unknown} rawLyrics
 * @returns {string[]}
 */
function normalizeLyrics(rawLyrics) {
  const list = Array.isArray(rawLyrics)
    ? rawLyrics
    : typeof rawLyrics === 'string'
      ? rawLyrics.replace(/\r\n/g, '\n').split('\n')
      : [];
  const cleaned = list
    .map((line) => (typeof line === 'string' ? line.trim().slice(0, 140) : ''))
    .filter(Boolean)
    .slice(0, 40);
  if (cleaned.length > 0) return cleaned;
  return [
    'Happy Birthday to you!',
    'Wishing you joy, laughter, and bright skies,',
    'May every dream come true this year,',
    'Happy Birthday, celebrate tonight!'
  ];
}

/**
 * Validates and normalizes the birthday card creation payload.
 * @param {Record<string, unknown>} body
 * @returns {{ ok: boolean, error?: string, data?: Record<string, unknown> }}
 */
function validateCardPayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid card payload.' };
  }
  const photoIds = Array.isArray(body.selectedPhotoIds)
    ? body.selectedPhotoIds.filter((id) => typeof id === 'string' && ASSET_ID_RE.test(id))
    : [];
  const uniquePhotos = Array.from(new Set(photoIds)).slice(0, MAX_PHOTOS_PER_CARD);
  if (uniquePhotos.length === 0) {
    return { ok: false, error: 'Select at least one uploaded photo for the birthday card.' };
  }

  const recipientName = cleanText(body.recipientName, 60, 'Birthday Star');
  const rawDate = cleanText(body.date, 10, '2026-12-16');
  const date = DATE_RE.test(rawDate) ? rawDate : '2026-12-16';
  const message = cleanText(
    body.message,
    3500,
    'Wishing you the sweetest birthday filled with unforgettable smiles and warm memories!'
  );
  const wishMessage = cleanText(
    body.wishMessage,
    600,
    'Make your biggest wish today — may every moment ahead sparkle for you!'
  );
  const lyrics = normalizeLyrics(body.lyrics);
  const stickerIds = Array.isArray(body.stickerIds)
    ? Array.from(new Set(body.stickerIds.filter((id) => typeof id === 'string' && ALLOWED_STICKER_IDS.has(id)))).slice(0, 6)
    : ['cake', 'sparkles'];
  const customGifId =
    typeof body.customGifId === 'string' && ASSET_ID_RE.test(body.customGifId) ? body.customGifId : null;
  const songMode = body.songMode === 'custom' ? 'custom' : 'builtin';
  const rawAudioId =
    typeof body.customAudioId === 'string' && ASSET_ID_RE.test(body.customAudioId) ? body.customAudioId : null;
  const customAudioId = songMode === 'custom' ? rawAudioId : null;
  if (songMode === 'custom' && !customAudioId) {
    return { ok: false, error: 'Custom song selected, but no valid audio upload was provided.' };
  }

  return {
    ok: true,
    data: {
      recipientName,
      date,
      message,
      wishMessage,
      lyrics,
      stickerIds: stickerIds.length > 0 ? stickerIds : ['cake', 'sparkles'],
      customGifId,
      songMode,
      customAudioId,
      selectedPhotoIds: uniquePhotos
    }
  };
}

/**
 * Escapes HTML special characters to prevent XSS in server-rendered markup.
 * @param {unknown} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely serializes JSON for inline script embedding without allowing </script> breakouts.
 * @param {unknown} data
 * @returns {string}
 */
function safeJsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

module.exports = {
  MAX_UPLOAD_BYTES,
  MAX_PHOTOS_PER_CARD,
  ASSET_ID_RE,
  detectMagicMime,
  validateUploadAsset,
  validateCardPayload,
  escapeHtml,
  safeJsonForScript
};
