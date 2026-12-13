const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const {
  BLOB_PURGE_CUTOFF_MS,
  CARD_ID_RE,
  evictCardCache,
  getCardExpiryMs,
  getDataDir,
  isCardExpired,
  purgePreCutoffBlobsOnce,
  usingBlob
} = require('./storage');

const PIN_PATHNAME = 'admin/pin.json';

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

function isNotFoundBlobError(err) {
  const msg = String((err && err.message) || '').toLowerCase();
  const name = String((err && err.name) || '').toLowerCase();
  return name.includes('notfound') || msg.includes('not found') || msg.includes('does not exist') || (err && err.status === 404);
}

async function readPrivateJson(relPathname) {
  if (usingBlob()) {
    const { get } = require('@vercel/blob');
    try {
      const res = await get(relPathname, { access: 'private', useCache: false });
      if (!res || !res.stream || res.statusCode === 404) return null;
      const buf = await streamToBuffer(res.stream);
      return JSON.parse(buf.toString('utf8'));
    } catch (err) {
      if (isNotFoundBlobError(err)) return null;
      throw err;
    }
  }
  const full = path.join(getDataDir(), relPathname);
  if (!fs.existsSync(full)) return null;
  return JSON.parse(await fsp.readFile(full, 'utf8'));
}

async function writePrivateJson(relPathname, obj) {
  const raw = JSON.stringify(obj);
  if (usingBlob()) {
    const { put } = require('@vercel/blob');
    await put(relPathname, raw, {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true
    });
    return;
  }
  const full = path.join(getDataDir(), relPathname);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, raw, 'utf8');
}

function hasEnvPin() {
  return Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim());
}

async function readPinConfig() {
  if (hasEnvPin()) return { envMode: true };
  return await readPrivateJson(PIN_PATHNAME);
}

async function getPinStatus() {
  const cfg = await readPinConfig();
  return { configured: Boolean(cfg) };
}

async function setupInitialPin(pin) {
  if (typeof pin !== 'string' || pin.trim().length < 4 || pin.trim().length > 32) {
    const err = new Error('Admin PIN must be between 4 and 32 characters.');
    err.statusCode = 400;
    throw err;
  }
  const existing = await readPinConfig();
  if (existing) {
    const err = new Error('Admin PIN is already configured.');
    err.statusCode = 409;
    throw err;
  }
  const clean = pin.trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(clean, salt, 64).toString('hex');
  await writePrivateJson(PIN_PATHNAME, {
    salt,
    hash,
    createdAt: new Date().toISOString()
  });
  return { configured: true };
}

async function verifyAdminPin(pin) {
  if (typeof pin !== 'string' || !pin.trim()) return false;
  const clean = pin.trim();

  if (hasEnvPin()) {
    const a = crypto.scryptSync(clean, 'bday-env-pin', 64);
    const b = crypto.scryptSync(process.env.ADMIN_PIN.trim(), 'bday-env-pin', 64);
    return crypto.timingSafeEqual(a, b);
  }

  const cfg = await readPrivateJson(PIN_PATHNAME);
  if (!cfg || typeof cfg.salt !== 'string' || typeof cfg.hash !== 'string') return false;
  const derived = crypto.scryptSync(clean, cfg.salt, 64);
  const expected = Buffer.from(cfg.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function toCardSummary(record) {
  const expiryMs = getCardExpiryMs(record);
  return {
    cardId: String(record.cardId || ''),
    recipientName: String(record.recipientName || 'Htet Su Yi (Sayichu)'),
    createdAt: String(record.createdAt || ''),
    expiresAt: expiryMs > 0 ? new Date(expiryMs).toISOString() : '',
    expired: isCardExpired(record)
  };
}

async function listCardsSummary() {
  const records = [];
  if (usingBlob()) {
    await purgePreCutoffBlobsOnce();
    const { list } = require('@vercel/blob');
    let cursor;
    do {
      const page = await list({ prefix: 'cards/', limit: 500, cursor });
      const blobs = page && Array.isArray(page.blobs) ? page.blobs : [];
      for (const b of blobs) {
        if (!b || !b.pathname || !b.pathname.endsWith('.json')) continue;
        const rec = await readPrivateJson(b.pathname);
        if (!rec || !rec.cardId) continue;
        if (rec.createdAt && Date.parse(rec.createdAt) < BLOB_PURGE_CUTOFF_MS) continue;
        records.push(toCardSummary(rec));
      }
      cursor = page && page.hasMore ? page.cursor : undefined;
    } while (cursor);
  } else {
    const cardsDir = path.join(getDataDir(), 'cards');
    if (fs.existsSync(cardsDir)) {
      const files = await fsp.readdir(cardsDir);
      for (const name of files) {
        if (!name.endsWith('.json')) continue;
        try {
          const rec = JSON.parse(await fsp.readFile(path.join(cardsDir, name), 'utf8'));
          if (rec && rec.cardId) records.push(toCardSummary(rec));
        } catch (err) {
          console.warn('[manageStore] skipping unreadable card entry:', name, err && err.message);
        }
      }
    }
  }

  records.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  return records;
}

function collectCardStoragePaths(cardId, record) {
  const paths = [`cards/${cardId}.json`];
  const assets = (record && record.assets && typeof record.assets === 'object') ? record.assets : {};
  for (const [fid, info] of Object.entries(assets)) {
    paths.push(`assets/${fid}.bin`, `assets/${fid}.meta.json`, `assets/${fid}.init.json`);
    const chunks = (info && info.chunkCount) || 1;
    for (let i = 0; i < chunks; i += 1) {
      paths.push(`assets/${fid}.part${i}.bin`);
    }
  }
  return paths;
}

async function deleteCardById(cardId) {
  if (typeof cardId !== 'string' || !CARD_ID_RE.test(cardId)) {
    const err = new Error('Invalid card ID.');
    err.statusCode = 400;
    throw err;
  }
  const record = await readPrivateJson(`cards/${cardId}.json`);
  const paths = collectCardStoragePaths(cardId, record);

  if (usingBlob()) {
    const { del } = require('@vercel/blob');
    for (let i = 0; i < paths.length; i += 500) {
      await del(paths.slice(i, i + 500));
    }
  } else {
    const base = getDataDir();
    for (const rel of paths) {
      await fsp.rm(path.join(base, rel), { force: true });
    }
  }

  evictCardCache(cardId);
  return { deleted: record ? 1 : 0 };
}

async function deleteAllCards() {
  const summaries = await listCardsSummary();
  let deleted = 0;
  for (const row of summaries) {
    const res = await deleteCardById(row.cardId);
    deleted += res.deleted;
  }
  evictCardCache();
  return { deleted };
}

module.exports = {
  getPinStatus,
  setupInitialPin,
  verifyAdminPin,
  listCardsSummary,
  deleteCardById,
  deleteAllCards
};
