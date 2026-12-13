const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { ASSET_ID_RE } = require('./validation');

const CARD_ID_RE = /^[a-zA-Z0-9_-]{12,64}$/;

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

function generateId(byteCount) {
  return crypto.randomBytes(byteCount).toString('base64url');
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

async function blobRead(pathname, useCache = true) {
  const { get } = require('@vercel/blob');
  try {
    const res = await get(pathname, { access: 'private', useCache });
    if (!res || !res.stream || res.statusCode === 404) return null;
    return await streamToBuffer(res.stream);
  } catch (err) {
    if (isNotFoundBlobError(err)) return null;
    throw err;
  }
}

/**
 * Persists a validated uploaded asset (photo, gif, or audio) and returns its reference ID.
 * @param {{ buffer: Buffer, mimeType: string, kind: string }} asset
 * @returns {Promise<{ fileId: string, mimeType: string, kind: string }>}
 */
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
    assets[id] = { mimeType: meta.mimeType, kind: meta.kind };
  }

  const cardId = generateId(12);
  const record = {
    cardId,
    ...cardData,
    assets,
    createdAt: new Date().toISOString()
  };

  if (usingBlob()) {
    await blobPut(`cards/${cardId}.json`, JSON.stringify(record), 'application/json');
    return record;
  }

  await ensureLocalDirs();
  await fsp.writeFile(path.join(getDataDir(), 'cards', `${cardId}.json`), JSON.stringify(record), 'utf8');
  return record;
}

/**
 * Loads a birthday card record by ID, or null if invalid/not found.
 * @param {string} cardId
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function getCard(cardId) {
  if (typeof cardId !== 'string' || !CARD_ID_RE.test(cardId)) return null;
  assertStorageAvailable();

  if (usingBlob()) {
    const raw = await blobRead(`cards/${cardId}.json`, false);
    return raw ? JSON.parse(raw.toString('utf8')) : null;
  }

  const cardPath = path.join(getDataDir(), 'cards', `${cardId}.json`);
  if (!fs.existsSync(cardPath)) return null;
  return JSON.parse(await fsp.readFile(cardPath, 'utf8'));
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

module.exports = {
  CARD_ID_RE,
  saveAsset,
  saveCard,
  getCard,
  getAssetForCard
};
