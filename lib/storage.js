const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { ASSET_ID_RE, MAX_AUDIO_UPLOAD_BYTES, MAX_STICKER_UPLOAD_BYTES, MAX_UPLOAD_BYTES } = require('./validation');

const CARD_ID_RE = /^[a-zA-Z0-9_-]{12,64}$/;
const MAX_STREAM_SLICE = 2 * 1024 * 1024;
const CARD_CACHE_MAX = 100;
const CARD_CACHE_TTL_MS = 10 * 60 * 1000;
const cardCache = new Map();
const cardInflight = new Map();

function cardCacheKey(id) {
  const scope = usingBlob()
    ? `blob:${String(process.env.BLOB_READ_WRITE_TOKEN).slice(-8)}`
    : `fs:${getDataDir()}`;
  return `${scope}::${id}`;
}

function putCardCache(key, record) {
  if (!record) return;
  if (cardCache.size >= CARD_CACHE_MAX) {
    const oldestKey = cardCache.keys().next().value;
    if (oldestKey !== undefined) cardCache.delete(oldestKey);
  }
  cardCache.set(key, { record, expiresAt: Date.now() + CARD_CACHE_TTL_MS });
}

/**
 * Resolves the local storage root (defaults to birthday-card/.data).
 * @returns {string}
 */
function getDataDir() {
  return process.env.BIRTHDAY_DATA_DIR || path.resolve(__dirname, '..', '.data');
}

function usingBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_READ_WRITE_TOKEN.trim());
}

function assertStorageAvailable() {
  if (process.env.VERCEL && !usingBlob()) {
    throw new Error('BLOB_READ_WRITE_TOKEN is required on Vercel. Connect Vercel Blob in your project settings.');
  }
}

async function ensureLocalDirs() {
  const base = getDataDir();
  await fsp.mkdir(path.join(base, 'assets'), { recursive: true });
  await fsp.mkdir(path.join(base, 'cards'), { recursive: true });
}

const ALPHANUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateId(byteCount) {
  const targetLen = Math.ceil((byteCount * 4) / 3);
  let out = '';
  while (out.length < targetLen) {
    const bytes = crypto.randomBytes(targetLen * 2);
    for (let i = 0; i < bytes.length && out.length < targetLen; i += 1) {
      if (bytes[i] < 248) {
        out += ALPHANUM[bytes[i] % 62];
      }
    }
  }
  return out;
}

const CARD_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BLOB_PURGE_CUTOFF_MS = Date.parse('2026-12-13T10:00:40.000Z');
let preCutoffPurgeDoneKey = '';
let preCutoffPurgePromise = null;

async function purgePreCutoffBlobsOnce() {
  if (!usingBlob()) return 0;
  const tokenKey = String(process.env.BLOB_READ_WRITE_TOKEN).slice(-8);
  if (preCutoffPurgeDoneKey === tokenKey) return 0;
  if (preCutoffPurgePromise) return await preCutoffPurgePromise;

  preCutoffPurgePromise = (async () => {
    try {
      const blobMod = require('@vercel/blob');
      if (typeof blobMod.list !== 'function' || typeof blobMod.del !== 'function') {
        preCutoffPurgeDoneKey = tokenKey;
        return 0;
      }
      let deleted = 0;
      let cursor;
      do {
        const page = await blobMod.list({ limit: 500, cursor });
        const blobs = page && Array.isArray(page.blobs) ? page.blobs : [];
        const stale = blobs
          .filter((b) => b && b.uploadedAt && new Date(b.uploadedAt).getTime() < BLOB_PURGE_CUTOFF_MS)
          .map((b) => b.url || b.pathname)
          .filter(Boolean);
        if (stale.length > 0) {
          await blobMod.del(stale);
          deleted += stale.length;
        }
        cursor = page && page.hasMore ? page.cursor : undefined;
      } while (cursor);
      preCutoffPurgeDoneKey = tokenKey;
      return deleted;
    } catch {
      return 0;
    } finally {
      preCutoffPurgePromise = null;
    }
  })();

  return await preCutoffPurgePromise;
}

function getCardExpiryMs(record) {
  if (!record || typeof record !== 'object') return 0;
  if (typeof record.expiresAt === 'string') {
    const parsed = Date.parse(record.expiresAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof record.createdAt === 'string') {
    const created = Date.parse(record.createdAt);
    if (Number.isFinite(created)) return created + CARD_TTL_MS;
  }
  return 0;
}

function isCardExpired(record, nowMs = Date.now()) {
  const expiryMs = getCardExpiryMs(record);
  return expiryMs > 0 && nowMs >= expiryMs;
}

async function streamToBuffer(stream) {
  const chunks = [];
  if (!stream) return Buffer.alloc(0);
  if (typeof stream.getReader === 'function') {
    const reader = stream.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function blobPut(pathname, body, contentType) {
  const { put } = require('@vercel/blob');
  return await put(pathname, body, {
    access: 'private',
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true
  });
}

function isNotFoundBlobError(err) {
  const msg = String((err && err.message) || '').toLowerCase();
  const name = String((err && err.name) || '').toLowerCase();
  return name.includes('notfound') || msg.includes('not found') || msg.includes('does not exist') || (err && err.status === 404);
}

async function blobRead(pathname) {
  const { get } = require('@vercel/blob');
  try {
    const res = await get(pathname, { access: 'private' });
    if (!res || !res.stream || res.statusCode === 404) return null;
    return await streamToBuffer(res.stream);
  } catch (err) {
    if (isNotFoundBlobError(err)) return null;
    throw err;
  }
}

async function writeStoredObject(relPathname, buffer, contentType) {
  if (usingBlob()) {
    return await blobPut(relPathname, buffer, contentType);
  }
  await ensureLocalDirs();
  await fsp.writeFile(path.join(getDataDir(), relPathname), buffer);
  return null;
}

async function readStoredObject(relPathname, useCache = true) {
  if (usingBlob()) {
    return await blobRead(relPathname, useCache);
  }
  const full = path.join(getDataDir(), relPathname);
  if (!fs.existsSync(full)) return null;
  return await fsp.readFile(full);
}

/**
 * Persists a single or multi-chunk uploaded asset (up to 15 MB audio via <=2 MB chunks).
 */
async function saveAssetChunk({ uploadId, chunkIndex = 0, totalChunks = 1, buffer, mimeType, kind }) {
  if (totalChunks <= 1) {
    return await saveAsset({ buffer, mimeType, kind });
  }
  assertStorageAvailable();
  if (!Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || totalChunks > 10 || chunkIndex < 0 || chunkIndex >= totalChunks) {
    const err = new Error('Invalid chunk parameters.');
    err.statusCode = 400;
    throw err;
  }

  if (chunkIndex === 0) {
    const fileId = generateId(9);
    const initMeta = { fileId, mimeType, kind, totalChunks, chunkStride: buffer.length };
    await writeStoredObject(`assets/${fileId}.part0.bin`, buffer, 'application/octet-stream');
    await writeStoredObject(`assets/${fileId}.init.json`, Buffer.from(JSON.stringify(initMeta), 'utf8'), 'application/json');
    return { uploadId: fileId, partial: true };
  }

  if (typeof uploadId !== 'string' || !ASSET_ID_RE.test(uploadId)) {
    const err = new Error('Invalid upload session ID.');
    err.statusCode = 400;
    throw err;
  }
  const rawInit = await readStoredObject(`assets/${uploadId}.init.json`, false);
  if (!rawInit) {
    const err = new Error('Upload session not found.');
    err.statusCode = 400;
    throw err;
  }
  const initMeta = JSON.parse(rawInit.toString('utf8'));
  if (initMeta.totalChunks !== totalChunks || initMeta.kind !== kind) {
    const err = new Error('Chunk session mismatch.');
    err.statusCode = 400;
    throw err;
  }

  await writeStoredObject(`assets/${uploadId}.part${chunkIndex}.bin`, buffer, 'application/octet-stream');

  if (chunkIndex < totalChunks - 1) {
    return { uploadId, partial: true };
  }

  const totalSize = (totalChunks - 1) * initMeta.chunkStride + buffer.length;
  const maxKindBytes =
    initMeta.kind === 'audio'
      ? MAX_AUDIO_UPLOAD_BYTES
      : initMeta.kind === 'sticker' || initMeta.kind === 'gif'
        ? MAX_STICKER_UPLOAD_BYTES
        : MAX_UPLOAD_BYTES;
  if (totalSize > maxKindBytes) {
    const err = new Error('Uploaded file exceeds the maximum allowed size.');
    err.statusCode = 413;
    throw err;
  }

  const meta = {
    fileId: uploadId,
    mimeType: initMeta.mimeType,
    kind: initMeta.kind,
    size: totalSize,
    chunkCount: totalChunks,
    chunkStride: initMeta.chunkStride,
    createdAt: new Date().toISOString()
  };
  await writeStoredObject(`assets/${uploadId}.meta.json`, Buffer.from(JSON.stringify(meta), 'utf8'), 'application/json');
  return { fileId: uploadId, mimeType: meta.mimeType, kind: meta.kind };
}
async function saveAsset({ buffer, mimeType, kind }) {
  assertStorageAvailable();
  const fileId = generateId(9);
  const meta = { fileId, mimeType, kind, size: buffer.length, createdAt: new Date().toISOString() };

  if (usingBlob()) {
    const binBlob = await blobPut(`assets/${fileId}.bin`, buffer, mimeType);
    meta.blobPathname = `assets/${fileId}.bin`;
    meta.blobUrl = binBlob.url;
    await blobPut(`assets/${fileId}.meta.json`, JSON.stringify(meta), 'application/json');
    return { fileId, mimeType, kind };
  }

  await ensureLocalDirs();
  const base = getDataDir();
  await fsp.writeFile(path.join(base, 'assets', `${fileId}.bin`), buffer);
  await fsp.writeFile(path.join(base, 'assets', `${fileId}.meta.json`), JSON.stringify(meta), 'utf8');
  return { fileId, mimeType, kind };
}

async function readAssetMeta(fileId) {
  if (!ASSET_ID_RE.test(fileId)) return null;
  if (usingBlob()) {
    const raw = await blobRead(`assets/${fileId}.meta.json`, false);
    return raw ? JSON.parse(raw.toString('utf8')) : null;
  }
  const metaPath = path.join(getDataDir(), 'assets', `${fileId}.meta.json`);
  if (!fs.existsSync(metaPath)) return null;
  return JSON.parse(await fsp.readFile(metaPath, 'utf8'));
}

/**
 * Persists a validated birthday card with verified asset references and returns its unguessable ID.
 * @param {Record<string, unknown>} cardData
 * @returns {Promise<Record<string, unknown>>}
 */
async function saveCard(cardData) {
  assertStorageAvailable();
  const rawPairs = [];
  const addPhotoItem = (item) => {
    if (item && typeof item.fileId === 'string') rawPairs.push({ id: item.fileId, expectedKind: 'photo' });
  };

  (cardData.cubePhotos || []).forEach(addPhotoItem);
  (cardData.scrapbookPhotos || []).forEach(addPhotoItem);
  (cardData.memoryPhotos || []).forEach(addPhotoItem);
  addPhotoItem(cardData.letterPhoto);
  addPhotoItem(cardData.lyricsPhoto);
  addPhotoItem(cardData.wishPhoto);
  (cardData.selectedPhotoIds || []).forEach((id) => rawPairs.push({ id, expectedKind: 'photo' }));

  (cardData.customStickerIds || []).forEach((id) => rawPairs.push({ id, expectedKind: 'sticker' }));
  if (cardData.customGifId) rawPairs.push({ id: cardData.customGifId, expectedKind: 'sticker' });

  const songs = cardData.songs || {};
  ['bg', 'letter', 'lyrics'].forEach((slot) => {
    if (songs[slot] && songs[slot].fileId) {
      rawPairs.push({ id: songs[slot].fileId, expectedKind: 'audio' });
    }
  });
  if (cardData.customAudioId) rawPairs.push({ id: cardData.customAudioId, expectedKind: 'audio' });

  const seenPairs = new Set();
  const slotPairs = rawPairs.filter(({ id, expectedKind }) => {
    const key = `${expectedKind}:${id}`;
    if (seenPairs.has(key)) return false;
    seenPairs.add(key);
    return true;
  });

  const assets = {};
  for (const { id, expectedKind } of slotPairs) {
    const meta = await readAssetMeta(id);
    if (!meta) {
      throw new Error(`Referenced asset not found: ${id}`);
    }
    const kindOk =
      expectedKind === 'sticker' ? ['sticker', 'gif'].includes(meta.kind) : meta.kind === expectedKind;
    if (!kindOk) {
      throw new Error(`Asset kind mismatch: expected ${expectedKind} for ${id}`);
    }
    assets[id] = {
      mimeType: meta.mimeType,
      kind: meta.kind,
      size: meta.size || 0,
      chunkCount: meta.chunkCount || 1,
      chunkStride: meta.chunkStride || meta.size || 0
    };
  }

  const cardId = generateId(12);
  const nowMs = Date.now();
  const record = {
    cardId,
    ...cardData,
    assets,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + CARD_TTL_MS).toISOString()
  };

  if (usingBlob()) {
    await blobPut(`cards/${cardId}.json`, JSON.stringify(record), 'application/json');
    putCardCache(cardCacheKey(cardId), record);
    return record;
  }

  await ensureLocalDirs();
  await fsp.writeFile(path.join(getDataDir(), 'cards', `${cardId}.json`), JSON.stringify(record), 'utf8');
  putCardCache(cardCacheKey(cardId), record);
  return record;
}

async function readSingleCardRecord(id) {
  const key = cardCacheKey(id);
  const cached = cardCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.record;
  }
  if (cached) cardCache.delete(key);

  if (cardInflight.has(key)) {
    return await cardInflight.get(key);
  }

  const loadPromise = (async () => {
    if (usingBlob()) {
      const raw = await blobRead(`cards/${id}.json`);
      return raw ? JSON.parse(raw.toString('utf8')) : null;
    }
    const cardPath = path.join(getDataDir(), 'cards', `${id}.json`);
    if (!fs.existsSync(cardPath)) return null;
    return JSON.parse(await fsp.readFile(cardPath, 'utf8'));
  })();

  cardInflight.set(key, loadPromise);
  try {
    const record = await loadPromise;
    if (record) putCardCache(key, record);
    return record;
  } finally {
    cardInflight.delete(key);
  }
}

async function findRawCardRecord(cardId) {
  const exact = await readSingleCardRecord(cardId);
  if (exact) return { id: cardId, record: exact };

  if (cardId.length === 15) {
    for (const suffix of ['_', '-']) {
      const candidateId = `${cardId}${suffix}`;
      const recovered = await readSingleCardRecord(candidateId);
      if (recovered) return { id: candidateId, record: recovered };
    }
  }
  return null;
}

/**
 * Resolves a birthday card record with 1-month expiration enforcement.
 * @param {string} cardId
 * @returns {Promise<{ status: 'ok' | 'expired' | 'not_found', card: Record<string, unknown> | null }>}
 */
async function getCardStatus(cardId) {
  if (typeof cardId !== 'string' || !CARD_ID_RE.test(cardId)) {
    return { status: 'not_found', card: null };
  }
  assertStorageAvailable();
  if (usingBlob()) {
    await purgePreCutoffBlobsOnce();
  }

  const found = await findRawCardRecord(cardId);
  if (!found || !found.record) {
    return { status: 'not_found', card: null };
  }
  if (usingBlob() && found.record.createdAt && Date.parse(found.record.createdAt) < BLOB_PURGE_CUTOFF_MS) {
    cardCache.delete(cardCacheKey(found.id));
    return { status: 'not_found', card: null };
  }
  if (isCardExpired(found.record)) {
    cardCache.delete(cardCacheKey(found.id));
    return { status: 'expired', card: null };
  }
  return { status: 'ok', card: found.record };
}

/**
 * Loads an active (non-expired) birthday card record by ID, or null if not found or expired.
 * @param {string} cardId
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function getCard(cardId) {
  const res = await getCardStatus(cardId);
  return res.status === 'ok' ? res.card : null;
}

/**
 * Loads an asset buffer only if it belongs to the specified birthday card.
 * @param {string} cardId
 * @param {string} fileId
 * @returns {Promise<{ buffer: Buffer, mimeType: string } | null>}
 */
async function getAssetForCard(cardId, fileId) {
  if (!CARD_ID_RE.test(cardId || '') || !ASSET_ID_RE.test(fileId || '')) return null;
  const card = await getCard(cardId);
  if (!card || !card.assets || !Object.prototype.hasOwnProperty.call(card.assets, fileId)) {
    return null;
  }
  const assetInfo = card.assets[fileId];

  if (usingBlob()) {
    const buffer = await blobRead(`assets/${fileId}.bin`, true);
    return buffer ? { buffer, mimeType: assetInfo.mimeType } : null;
  }

  const binPath = path.join(getDataDir(), 'assets', `${fileId}.bin`);
  if (!fs.existsSync(binPath)) return null;
  const buffer = await fsp.readFile(binPath);
  return { buffer, mimeType: assetInfo.mimeType };
}

function parseByteRange(rangeHeader, totalSize) {
  if (typeof rangeHeader !== 'string' || !rangeHeader.startsWith('bytes=') || totalSize <= 0) return null;
  const spec = rangeHeader.slice(6).split(',')[0].trim();
  const dashIdx = spec.indexOf('-');
  if (dashIdx < 0) return null;
  const startStr = spec.slice(0, dashIdx).trim();
  const endStr = spec.slice(dashIdx + 1).trim();

  let start = startStr ? Number(startStr) : 0;
  let end = endStr ? Number(endStr) : totalSize - 1;
  if (!startStr && endStr) {
    const suffixLen = Number(endStr);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return null;
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return null;
  }
  end = Math.min(totalSize - 1, end, start + MAX_STREAM_SLICE - 1);
  return { start, end };
}

async function getAssetRangeForCard(cardId, fileId, rangeHeader) {
  if (!CARD_ID_RE.test(cardId || '') || !ASSET_ID_RE.test(fileId || '')) return null;
  const card = await getCard(cardId);
  if (!card || !card.assets || !Object.prototype.hasOwnProperty.call(card.assets, fileId)) {
    return null;
  }
  const info = card.assets[fileId];
  const chunkCount = info.chunkCount || 1;
  const expiryMs = getCardExpiryMs(card);
  const maxAgeSec = expiryMs > 0
    ? Math.max(0, Math.min(2592000, Math.floor((expiryMs - Date.now()) / 1000)))
    : 2592000;

  if (chunkCount <= 1) {
    const full = await readStoredObject(`assets/${fileId}.bin`, true);
    if (!full) return null;
    const range = parseByteRange(rangeHeader, full.length);
    if (range) {
      return {
        status: 206,
        buffer: full.slice(range.start, range.end + 1),
        mimeType: info.mimeType,
        totalSize: full.length,
        start: range.start,
        end: range.end,
        maxAgeSec
      };
    }
    return { status: 200, buffer: full, mimeType: info.mimeType, totalSize: full.length, maxAgeSec };
  }

  const totalSize = info.size;
  const stride = info.chunkStride;
  if (!totalSize || !stride) return null;

  const range = parseByteRange(rangeHeader, totalSize) || (
    totalSize > MAX_STREAM_SLICE
      ? { start: 0, end: Math.min(totalSize - 1, MAX_STREAM_SLICE - 1) }
      : null
  );

  if (!range) {
    const allParts = [];
    for (let i = 0; i < chunkCount; i += 1) {
      const part = await readStoredObject(`assets/${fileId}.part${i}.bin`, true);
      if (!part) return null;
      allParts.push(part);
    }
    const merged = Buffer.concat(allParts);
    return { status: 200, buffer: merged, mimeType: info.mimeType, totalSize: merged.length, maxAgeSec };
  }

  const firstChunk = Math.floor(range.start / stride);
  const lastChunk = Math.floor(range.end / stride);
  const pieces = [];
  for (let c = firstChunk; c <= lastChunk; c += 1) {
    const part = await readStoredObject(`assets/${fileId}.part${c}.bin`, true);
    if (!part) return null;
    const partGlobalStart = c * stride;
    const sliceStart = Math.max(0, range.start - partGlobalStart);
    const sliceEnd = Math.min(part.length, range.end - partGlobalStart + 1);
    if (sliceEnd > sliceStart) pieces.push(part.slice(sliceStart, sliceEnd));
  }

  return {
    status: 206,
    buffer: Buffer.concat(pieces),
    mimeType: info.mimeType,
    totalSize,
    start: range.start,
    end: range.end,
    maxAgeSec
  };
}

function evictCardCache(cardId) {
  if (!cardId) cardCache.clear();
  else cardCache.delete(cardCacheKey(cardId));
}

module.exports = {
  CARD_ID_RE,
  CARD_TTL_MS,
  BLOB_PURGE_CUTOFF_MS,
  getDataDir,
  usingBlob,
  evictCardCache,
  purgePreCutoffBlobsOnce,
  getCardExpiryMs,
  isCardExpired,
  saveAsset,
  saveAssetChunk,
  saveCard,
  getCard,
  getCardStatus,
  getAssetForCard,
  getAssetRangeForCard
};
