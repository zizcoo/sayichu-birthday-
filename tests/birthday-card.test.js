const assert = require('assert');
const { execFileSync } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { registerUiTests } = require('./ui-behavior.test');

const projectRoot = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(projectRoot, rel), 'utf8');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function callHandler(handler, { method, url = '/', bodyRaw = null, bodyObj = undefined, ip = '198.51.100.10', query = undefined }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.query = query;
    req.headers = { 'x-forwarded-for': ip };
    const chunks = [];
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      end(data) {
        if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
        resolve({ status: res.statusCode, headers, body: Buffer.concat(chunks) });
      }
    };
    Promise.resolve(handler(req, res)).catch(reject);
    process.nextTick(() => {
      if (bodyRaw !== null) req.emit('data', Buffer.from(bodyRaw, 'utf8'));
      else if (bodyObj !== undefined) req.emit('data', Buffer.from(JSON.stringify(bodyObj), 'utf8'));
      req.emit('end');
    });
  });
}

// covers: FEAT-002/AC-001
// covers: FEAT-002/AC-005
test('AC-001 & AC-005: public zero-passcode upload & card APIs work without auth, enforce per-IP rate limits, and set noindex', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-pub-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    assert.strictEqual(fs.existsSync(path.join(projectRoot, 'lib', 'auth.js')), false, 'Retired auth.js must be removed');
    assert.strictEqual(fs.existsSync(path.join(projectRoot, 'api', 'verify.js')), false, 'Retired verify.js must be removed');

    const { checkRateLimit, resetRateLimits } = require('../lib/rateLimit');
    resetRateLimits();
    assert.strictEqual(checkRateLimit('test', '192.0.2.1', 2, 60000).allowed, true);
    assert.strictEqual(checkRateLimit('test', '192.0.2.1', 2, 60000).allowed, true);
    assert.strictEqual(checkRateLimit('test', '192.0.2.1', 2, 60000).allowed, false);
    resetRateLimits();

    const uploadHandler = require('../api/upload');
    const cardsHandler = require('../api/cards');
    const mediaHandler = require('../api/media');

    const nullBody = await callHandler(uploadHandler, { method: 'POST', bodyRaw: 'null', ip: '198.51.100.20' });
    assert.strictEqual(nullBody.status, 400);

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const up = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.21',
      bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
    });
    assert.strictEqual(up.status, 201, 'Public upload must succeed without Bearer token');
    const { fileId } = JSON.parse(up.body.toString('utf8'));

    const created = await callHandler(cardsHandler, {
      method: 'POST',
      ip: '198.51.100.21',
      bodyObj: {
        recipientName: 'Mina',
        date: '2026-12-16',
        message: 'Line 1 of friendship letter\nLine 2 of friendship letter',
        wishMessage: 'Shine forever!',
        lyrics: 'Happy birthday to you',
        stickerIds: ['cake', 'heart'],
        songMode: 'builtin',
        selectedPhotoIds: [fileId]
      }
    });
    assert.strictEqual(created.status, 201, 'Public card creation must succeed without Bearer token');
    const { cardId, url } = JSON.parse(created.body.toString('utf8'));
    assert.strictEqual(url, `/card/${cardId}`);

    const mediaRes = await callHandler(mediaHandler, {
      method: 'GET',
      url: `/api/media?card=${encodeURIComponent(cardId)}&file=${encodeURIComponent(fileId)}`
    });
    assert.strictEqual(mediaRes.status, 200);
    assert.match(String(mediaRes.headers['x-robots-tag']), /noindex/);
    assert.ok(mediaRes.body.equals(pngBytes));

    // Verify cards rate limit triggers 429 after 10 requests from same IP
    for (let i = 0; i < 10; i += 1) {
      await callHandler(cardsHandler, {
        method: 'POST',
        ip: '198.51.100.99',
        bodyObj: { recipientName: 'Mina', selectedPhotoIds: [fileId] }
      });
    }
    const limited = await callHandler(cardsHandler, {
      method: 'POST',
      ip: '198.51.100.99',
      bodyObj: { recipientName: 'Mina', selectedPhotoIds: [fileId] }
    });
    assert.strictEqual(limited.status, 429);
    assert.ok(limited.headers['retry-after']);
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// covers: FEAT-002/AC-003
// covers: FEAT-002/AC-004
test('AC-003 & AC-004: validation checks magic bytes, size limits, long friendship letters, and strips unused customAudioId', () => {
  const { validateUploadAsset, validateCardPayload, safeJsonForScript, MAX_UPLOAD_BYTES } = require('../lib/validation');

  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const gifBytes = Buffer.from('GIF89a\x01\x00\x01\x00', 'binary');
  const wavBytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')]);
  const spoof = Buffer.from('<script>alert(1)</script>', 'utf8');

  assert.strictEqual(validateUploadAsset({ kind: 'photo', mimeType: 'image/png', buffer: pngBytes }).ok, true);
  assert.strictEqual(validateUploadAsset({ kind: 'gif', mimeType: 'image/png', buffer: pngBytes }).ok, true, 'Custom sticker upload must accept PNG stickers');
  assert.strictEqual(validateUploadAsset({ kind: 'sticker', mimeType: 'image/png', buffer: pngBytes }).ok, true, 'kind:sticker must accept PNG stickers');
  assert.strictEqual(validateUploadAsset({ kind: 'gif', mimeType: 'image/gif', buffer: gifBytes }).ok, true);
  assert.strictEqual(validateUploadAsset({ kind: 'audio', mimeType: 'audio/wav', buffer: wavBytes }).ok, true);
  assert.strictEqual(validateUploadAsset({ kind: 'photo', mimeType: 'image/png', buffer: spoof }).ok, false);
  assert.strictEqual(
    validateUploadAsset({ kind: 'photo', mimeType: 'image/png', buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 4) }).status,
    413
  );

  const longLetter = Array.from({ length: 18 }, (_, i) => `Dear best friend, memory line ${i + 1}`).join('\n');
  const valid = validateCardPayload({
    recipientName: '  Luna  ',
    date: '2026-12-16',
    message: longLetter,
    wishMessage: 'All wishes come true!',
    lyrics: 'Line A\nLine B',
    stickerIds: ['cake', 'heart', 'invalid_id'],
    songMode: 'builtin',
    customAudioId: 'audio_12345678',
    selectedPhotoIds: ['photo_12345678']
  });

  assert.strictEqual(valid.ok, true);
  assert.strictEqual(valid.data.recipientName, 'Luna');
  assert.strictEqual(valid.data.date, '2026-12-16');
  assert.strictEqual(valid.data.message, longLetter);
  assert.strictEqual(valid.data.customAudioId, null);
  assert.deepStrictEqual(valid.data.stickerIds, ['cake', 'heart']);
  assert.ok(!safeJsonForScript({ x: '</script>' }).includes('</script>'));
});

// covers: FEAT-002/AC-005
test('AC-005: storage enforces per-slot kind validation locally and uses @vercel/blob v2+ private put/get in production', async () => {
  const pkg = JSON.parse(readRel('package.json'));
  assert.match(pkg.dependencies['@vercel/blob'], /^\^?2\.(?:[3-9]|\d{2,})/);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-kind-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;
  try {
    const storage = require('../lib/storage');
    const wavBytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')]);
    const audioAsset = await storage.saveAsset({ buffer: wavBytes, mimeType: 'audio/wav', kind: 'audio' });
    await assert.rejects(
      () => storage.saveCard({
        recipientName: 'Kai',
        date: '2026-12-16',
        message: 'Hi',
        wishMessage: 'Wish',
        lyrics: ['L1'],
        stickerIds: ['cake'],
        customGifId: null,
        songMode: 'builtin',
        customAudioId: null,
        selectedPhotoIds: [audioAsset.fileId]
      }),
      /Asset kind mismatch/
    );
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const Module = require('module');
  const originalLoad = Module._load;
  const mockStore = new Map();
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mock_12345';

  Module._load = function (request) {
    if (request === '@vercel/blob') {
      return {
        async put(pathname, body, opts) {
          assert.strictEqual(opts.access, 'private');
          const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
          mockStore.set(pathname, { body: buf, contentType: opts.contentType });
          return { url: `https://mock.private.blob.vercel-storage.com/${pathname}`, pathname };
        },
        async get(pathname, opts) {
          assert.strictEqual(opts.access, 'private');
          const entry = mockStore.get(pathname);
          if (!entry) return null;
          async function* chunks() { yield entry.body; }
          return { statusCode: 200, stream: chunks(), blob: { contentType: entry.contentType } };
        }
      };
    }
    return originalLoad.apply(this, arguments);
  };

  try {
    const storage = require('../lib/storage');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x09]);
    const saved = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
    const card = await storage.saveCard({
      recipientName: 'Blob Friend',
      date: '2026-12-16',
      message: 'Forever friends',
      wishMessage: 'Wish',
      lyrics: ['Line 1'],
      stickerIds: ['cake'],
      customGifId: null,
      songMode: 'builtin',
      customAudioId: null,
      selectedPhotoIds: [saved.fileId]
    });
    const loadedCard = await storage.getCard(card.cardId);
    assert.strictEqual(loadedCard.recipientName, 'Blob Friend');
    const loadedMedia = await storage.getAssetForCard(card.cardId, saved.fileId);
    assert.ok(loadedMedia && loadedMedia.buffer.equals(pngBytes));
  } finally {
    Module._load = originalLoad;
    if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevToken;
  }
});

// covers: FEAT-002/AC-013
test('AC-013: existing student-dashboard feature (FEAT-001) passes unchanged', () => {
  const dashboardTestPath = path.resolve(projectRoot, '..', 'student-dashboard', 'dashboard.test.js');
  const out = execFileSync(process.execPath, [dashboardTestPath], { encoding: 'utf8' });
  assert.match(out, /7 passed, 0 failed/);
});

// covers: FEAT-002/AC-006
// covers: FEAT-002/AC-007
// covers: FEAT-002/AC-009
test('AC-006, AC-007 & AC-009: /api/card renders instant envelope, floating vinyl orb (no Play/Pause text button), 3D 4-face cube, and 4 clear main surprise points', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-ssr-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const storage = require('../lib/storage');
    const cardHandler = require('../api/card');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02]);
    const saved = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
    const card = await storage.saveCard({
      recipientName: 'Sora <3',
      date: '2026-12-16',
      message: 'Line 1\nLine 2',
      wishMessage: 'Bright year!',
      lyrics: ['Happy birthday to you'],
      stickerIds: ['heart'],
      customGifId: null,
      songMode: 'builtin',
      customAudioId: null,
      selectedPhotoIds: [saved.fileId]
    });

    const htmlRes = await callHandler(cardHandler, {
      method: 'GET',
      url: `/api/card?id=${encodeURIComponent(card.cardId)}`
    });
    const html = htmlRes.body.toString('utf8');

    assert.strictEqual(htmlRes.status, 200);
    assert.match(String(htmlRes.headers['x-robots-tag']), /noindex/);
    assert.match(html, /id="stage-envelope"/);
    assert.match(html, /Sora &lt;3/);
    assert.match(html, /2026-12-16/);
    assert.ok(!/loading-screen|spinner/i.test(html), 'Must have zero loading screen');
    assert.ok(!/Play Birthday Song|Pause Birthday Song|Pop-up Message/i.test(html), 'Must not show plain Play/Pause Song or Pop-up Message text buttons');

    assert.match(html, /id="music-orb-btn"/, 'Expected subtle floating vinyl/music orb button');
    assert.match(html, /id="cube-rotor"/, 'Expected 3D rotating photo cube rotor');
    assert.match(html, /id="cube-img-3"/, 'Expected all 4 faces on 3D photo cube');
    assert.match(html, /id="point-letter-btn"/, 'Expected Surprise Point 1: Friendship Letter');
    assert.match(html, /id="point-lyrics-btn"/, 'Expected Surprise Point 2: Melody & Lyrics');
    assert.match(html, /id="point-scrapbook-btn"/, 'Expected Surprise Point 3: Polaroid Memory Scrapbook');
    assert.match(html, /id="point-wish-btn"/, 'Expected Surprise Point 4: Realistic Birthday Cake Wish');
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

registerUiTests(test, readRel);

async function run() {
  let passed = 0;
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`PASS: ${t.name}`);
      passed += 1;
    } catch (err) {
      console.error(`FAIL: ${t.name}`);
      console.error(`  ${err.stack || err.message}`);
      failed += 1;
    }
  }
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run();
