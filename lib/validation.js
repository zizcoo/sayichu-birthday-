const zlib = require('zlib');

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_STICKER_UPLOAD_BYTES = 6 * 1024 * 1024;
const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_CHUNK_BYTES = 2.5 * 1024 * 1024;
const MAX_CUBE_PHOTOS = 12;
const MAX_PHOTOS_PER_CARD = 20;
const MAX_CUSTOM_STICKERS = 6;
const ALLOWED_STICKER_IDS = new Set(['cake', 'sparkles', 'heart', 'party', 'balloon', 'bear']);
const ALLOWED_THEMES = new Set(['neon-rgb', 'aurora', 'rose-sky', 'lavender', 'candy']);
const ASSET_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-icon'
]);
const AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
  'audio/webm'
]);

function hasMpegAudioSync(buf) {
  const limit = Math.min(buf.length - 4, 32768);
  let start = 0;
  while (start < limit && buf[start] === 0x00) start += 1;
  if (start + 3 <= buf.length && buf.slice(start, start + 3).toString('ascii') === 'ID3') return true;
  if (start + 8 <= buf.length && buf.slice(start, start + 8).toString('ascii') === 'APETAGEX') return true;

  for (let i = start; i <= limit; i += 1) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) continue;
    const versionBits = (buf[i + 1] >> 3) & 0x03;
    const layerBits = (buf[i + 1] >> 1) & 0x03;
    const bitrateIdx = (buf[i + 2] >> 4) & 0x0f;
    const sampleIdx = (buf[i + 2] >> 2) & 0x03;
    if (versionBits !== 1 && layerBits !== 0 && bitrateIdx !== 0x0f && sampleIdx !== 0x03) {
      return true;
    }
  }
  return false;
}

/**
 * Inspects file magic bytes to verify real image or audio content regardless of filename.
 * @param {Buffer} buf
 * @returns {string | null}
 */
function detectMagicMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return 'image/x-icon';

  const head6 = buf.slice(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'image/gif';

  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF') {
    const sub = buf.slice(8, 12).toString('ascii');
    if (sub === 'WEBP') return 'image/webp';
    if (sub === 'WAVE') return 'audio/wav';
    if (sub === 'RMP3') return 'audio/mpeg';
  }
  if (buf.slice(0, 4).toString('ascii') === 'OggS') return 'audio/ogg';
  if (buf.slice(0, 4).toString('ascii') === 'fLaC') return 'audio/flac';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'audio/webm';
  if (buf.length >= 12 && buf.slice(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.slice(8, 12).toString('ascii').toLowerCase();
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'heic' || brand === 'heix') {
      return 'image/avif';
    }
    return 'audio/mp4';
  }
  if (hasMpegAudioSync(buf)) return 'audio/mpeg';
  return null;
}

function parseTgsOrLottieBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 2) return null;
  try {
    let rawJson = null;
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      rawJson = zlib.gunzipSync(buf, { maxOutputLength: 5 * 1024 * 1024 }).toString('utf8');
    } else {
      const head = buf.slice(0, Math.min(buf.length, 64)).toString('utf8').trimStart();
      if (head.startsWith('{')) {
        rawJson = buf.toString('utf8');
      }
    }
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Array.isArray(parsed.layers) &&
      typeof parsed.fr === 'number'
    ) {
      return Buffer.from(JSON.stringify(parsed), 'utf8');
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Validates an uploaded photo, custom sticker, or custom audio buffer (single or chunked).
 * @param {{ kind: string, mimeType?: string, buffer: Buffer, isFollowUpChunk?: boolean }} input
 * @returns {{ ok: boolean, status?: number, error?: string, mimeType?: string, normalizedBuffer?: Buffer }}
 */
function validateUploadAsset({ kind, buffer, isFollowUpChunk = false }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, status: 400, error: 'Uploaded file is empty.' };
  }
  if ((kind === 'audio' || kind === 'sticker' || kind === 'gif') && isFollowUpChunk) {
    if (buffer.length > MAX_CHUNK_BYTES) {
      return { ok: false, status: 413, error: 'Upload chunk exceeds maximum chunk size.' };
    }
    return { ok: true };
  }

  const maxAllowed =
    kind === 'audio'
      ? MAX_AUDIO_UPLOAD_BYTES
      : kind === 'sticker' || kind === 'gif'
        ? MAX_STICKER_UPLOAD_BYTES
        : MAX_UPLOAD_BYTES;
  if (buffer.length > maxAllowed) {
    const mb = kind === 'audio' ? '15 MB' : kind === 'sticker' || kind === 'gif' ? '6 MB' : '3 MB';
    return { ok: false, status: 413, error: `File exceeds the ${mb} limit per file.` };
  }
  const detected = detectMagicMime(buffer);

  if (kind === 'photo') {
    if (!detected || !IMAGE_MIMES.has(detected)) {
      return { ok: false, status: 400, error: 'Photos must be valid PNG, JPEG, WebP, GIF, or AVIF images.' };
    }
    return { ok: true, mimeType: detected };
  }
  if (kind === 'gif' || kind === 'sticker') {
    if (detected && IMAGE_MIMES.has(detected)) {
      return { ok: true, mimeType: detected };
    }
    if (detected === 'audio/webm' || detected === 'video/webm') {
      return { ok: true, mimeType: 'video/webm' };
    }
    if (detected === 'audio/mp4' || detected === 'video/mp4') {
      return { ok: true, mimeType: 'video/mp4' };
    }
    const lottieBuf = parseTgsOrLottieBuffer(buffer);
    if (lottieBuf) {
      return { ok: true, mimeType: 'application/x-lottie+json', normalizedBuffer: lottieBuf };
    }
    return {
      ok: false,
      status: 400,
      error: 'Sticker must be a valid TGS, WebM, MP4, PNG, APNG, WebP, GIF, JPG, AVIF, BMP, ICO, or Lottie JSON file.'
    };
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
    'Every photo here holds a moment I never want to forget.',
    'Thank you for always bringing energy, laughter, and real friendship.',
    'Here is to making even better memories together this year.'
  ];
}

/**
 * Parses a single photo entry with manual-only caption (blank remains empty, never auto-filled).
 * @param {unknown} item
 * @returns {{ fileId: string, caption: string } | null}
 */
function parsePhotoEntry(item) {
  if (typeof item === 'string' && ASSET_ID_RE.test(item)) {
    return { fileId: item, caption: '' };
  }
  if (item && typeof item === 'object' && typeof item.fileId === 'string' && ASSET_ID_RE.test(item.fileId)) {
    return { fileId: item.fileId, caption: cleanText(item.caption, 120, '') };
  }
  return null;
}

function parsePhotoList(rawList, maxItems) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map(parsePhotoEntry).filter(Boolean).slice(0, maxItems);
}

function parseSongSlot(rawSlot, defaultPreset, slotLabel) {
  const mode = rawSlot && rawSlot.mode === 'custom' ? 'custom' : 'builtin';
  const fileId =
    mode === 'custom' && rawSlot && typeof rawSlot.fileId === 'string' && ASSET_ID_RE.test(rawSlot.fileId)
      ? rawSlot.fileId
      : null;
  if (mode === 'custom' && !fileId) {
    return { ok: false, error: `Custom song selected for ${slotLabel}, but no valid audio upload was provided.` };
  }
  return { ok: true, slot: { mode, preset: defaultPreset, fileId } };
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

  const cubeFromNew = parsePhotoList(body.cubePhotos, MAX_CUBE_PHOTOS);
  const cubeFromLegacy = parsePhotoList(body.selectedPhotoIds, MAX_CUBE_PHOTOS);
  const cubePhotos = cubeFromNew.length > 0 ? cubeFromNew : cubeFromLegacy;
  if (cubePhotos.length === 0) {
    return { ok: false, error: 'Upload at least one photo for the 3D Cube Gallery.' };
  }

  const parsedScrapbook = parsePhotoList(body.scrapbookPhotos, MAX_PHOTOS_PER_CARD);
  const scrapbookPhotos =
    parsedScrapbook.length > 0
      ? parsedScrapbook
      : cubePhotos.map((p) => ({ fileId: p.fileId, caption: p.caption }));

  const letterPhoto = parsePhotoEntry(body.letterPhoto);
  const lyricsPhoto = parsePhotoEntry(body.lyricsPhoto);
  const parsedMemoryList = parsePhotoList(body.memoryPhotos, MAX_PHOTOS_PER_CARD);
  const memoryPhotos = parsedMemoryList.length > 0 ? parsedMemoryList : (lyricsPhoto ? [lyricsPhoto] : []);
  const wishPhoto = parsePhotoEntry(body.wishPhoto);

  const recipientName = cleanText(body.recipientName, 60, 'Htet Su Yi (Sayichu)');
  const rawDate = cleanText(body.date, 10, '2026-12-16');
  const date = DATE_RE.test(rawDate) ? rawDate : '2026-12-16';
  const theme = typeof body.theme === 'string' && ALLOWED_THEMES.has(body.theme) ? body.theme : 'neon-rgb';

  const rawLabels = body.buttonLabels && typeof body.buttonLabels === 'object' ? body.buttonLabels : {};
  const buttonLabels = {
    letter: cleanText(rawLabels.letter, 36, 'Letter'),
    lyrics: cleanText(rawLabels.lyrics, 36, 'Memory & Photo'),
    scrapbook: cleanText(rawLabels.scrapbook, 36, 'Memories'),
    wish: cleanText(rawLabels.wish, 36, 'Birthday Wish')
  };

  const message = cleanText(
    body.message,
    3500,
    'Happy Birthday! Thank you for every laugh, late-night talk, and memory we share.\nWishing you a bright, peaceful, and unforgettable year ahead.'
  );
  const wishMessage = cleanText(
    body.wishMessage,
    600,
    'Make a wish — hoping this new year brings everything you have been working and wishing for.'
  );
  const lyrics = normalizeLyrics(body.lyrics);

  const stickerIds = Array.isArray(body.stickerIds)
    ? Array.from(new Set(body.stickerIds.filter((id) => typeof id === 'string' && ALLOWED_STICKER_IDS.has(id)))).slice(0, 6)
    : ['sparkles', 'cake', 'heart'];

  const rawStickers = Array.isArray(body.customStickerIds) ? body.customStickerIds.slice() : [];
  if (typeof body.customGifId === 'string') rawStickers.push(body.customGifId);
  const customStickerIds = Array.from(
    new Set(rawStickers.filter((id) => typeof id === 'string' && ASSET_ID_RE.test(id)))
  ).slice(0, MAX_CUSTOM_STICKERS);

  const rawSongs = body.songs && typeof body.songs === 'object' ? body.songs : {};
  const legacyBgSlot =
    !body.songs && body.songMode === 'custom'
      ? { mode: 'custom', fileId: body.customAudioId }
      : rawSongs.bg;

  const bgRes = parseSongSlot(legacyBgSlot, 'musicbox', 'Main Background Song');
  if (!bgRes.ok) return bgRes;
  const letterRes = parseSongSlot(rawSongs.letter, 'tender', 'Letter Song');
  if (!letterRes.ok) return letterRes;
  const lyricsRes = parseSongSlot(rawSongs.lyrics, 'musicbox', 'Song & Lyrics Music');
  if (!lyricsRes.ok) return lyricsRes;

  return {
    ok: true,
    data: {
      recipientName,
      date,
      theme,
      buttonLabels,
      message,
      wishMessage,
      lyrics,
      stickerIds,
      customStickerIds,
      cubePhotos,
      scrapbookPhotos,
      memoryPhotos,
      letterPhoto,
      lyricsPhoto,
      wishPhoto,
      songs: {
        bg: bgRes.slot,
        letter: letterRes.slot,
        lyrics: lyricsRes.slot
      }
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
  MAX_STICKER_UPLOAD_BYTES,
  MAX_AUDIO_UPLOAD_BYTES,
  MAX_CHUNK_BYTES,
  MAX_PHOTOS_PER_CARD,
  ASSET_ID_RE,
  detectMagicMime,
  validateUploadAsset,
  validateCardPayload,
  escapeHtml,
  safeJsonForScript
};
