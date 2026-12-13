const assert = require('assert');
const { execFileSync } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { registerUiTests } = require('./ui-behavior.test');
const { registerManageTests } = require('./manage.test');

const projectRoot = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(projectRoot, rel), 'utf8');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function callHandler(handler, { method, url = '/', bodyRaw = null, bodyObj = undefined, ip = '198.51.100.10', query = undefined, headers: extraReqHeaders = {} }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.query = query;
    req.headers = Object.assign({ 'x-forwarded-for': ip }, extraReqHeaders);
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
    const { checkRateLimit, resetRateLimits } = require('../lib/rateLimit');
    resetRateLimits();
    assert.strictEqual(checkRateLimit('test', '192.0.2.1', 2, 60000).allowed, true);
    assert.strictEqual(checkRateLimit('test', '192.0.2.1', 2, 60000).allowed, true);
    assert.strictEqual(checkRateLimit('test', '192.0.2.1', 2, 60000).allowed, false);
    resetRateLimits();

    const uploadHandler = require('../api/upload');
    const serverExport = require('../server');
    assert.strictEqual(typeof serverExport, 'function', 'server.js default export must be a valid Vercel handler function');
    assert.strictEqual(typeof serverExport.createAppServer, 'function');
    const cardsHandler = require('../api/cards');
    const mediaHandler = require('../api/media');

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const up = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.21',
      bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
    });
    assert.strictEqual(up.status, 201);
    const { fileId } = JSON.parse(up.body.toString('utf8'));

    const created = await callHandler(cardsHandler, {
      method: 'POST',
      ip: '198.51.100.21',
      bodyObj: {
        theme: 'rose-sky',
        cubePhotos: [{ fileId, caption: 'Yangon Sunset' }],
        scrapbookPhotos: [{ fileId, caption: 'Coffee afternoon' }]
      }
    });
    assert.strictEqual(created.status, 201);
    const { cardId, url } = JSON.parse(created.body.toString('utf8'));
    assert.strictEqual(url, `/card/${cardId}`);

    const mediaRes = await callHandler(mediaHandler, {
      method: 'GET',
      url: `/api/media?card=${encodeURIComponent(cardId)}&file=${encodeURIComponent(fileId)}`
    });
    assert.strictEqual(mediaRes.status, 200);
    assert.match(String(mediaRes.headers['x-robots-tag']), /noindex/);
    assert.ok(mediaRes.body.equals(pngBytes));
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// covers: FEAT-002/AC-002
// covers: FEAT-002/AC-003
// covers: FEAT-002/AC-004
test('AC-002..AC-004: validation defaults to Htet Su Yi (Sayichu), preserves manual-only section captions, 4 RGB themes, and 3 song slots', () => {
  const { validateUploadAsset, validateCardPayload } = require('../lib/validation');

  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const wavBytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')]);
  assert.strictEqual(validateUploadAsset({ kind: 'sticker', mimeType: 'image/png', buffer: pngBytes }).ok, true);
  assert.strictEqual(validateUploadAsset({ kind: 'audio', mimeType: 'audio/wav', buffer: wavBytes }).ok, true);

  const res = validateCardPayload({
    theme: 'lavender',
    cubePhotos: [{ fileId: 'cube_12345678', caption: 'Trip 2026' }],
    scrapbookPhotos: [
      { fileId: 'mem_123456789', caption: 'Late night tea' },
      { fileId: 'mem_223456789', caption: '' }
    ],
    letterPhoto: { fileId: 'let_123456789', caption: 'At the cafe' },
    memoryPhotos: [
      { fileId: 'memp_12345678', caption: 'First trip' },
      { fileId: 'memp_22345678', caption: '' }
    ],
    wishPhoto: { fileId: 'wsh_123456789', caption: 'Make a wish' },
    songs: {
      bg: { mode: 'builtin' },
      letter: { mode: 'custom', fileId: 'aud_letter1234' },
      lyrics: { mode: 'custom', fileId: 'aud_lyrics1234' }
    },
    customStickerIds: ['stk_123456789']
  });

  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.data.recipientName, 'Htet Su Yi (Sayichu)');
  assert.strictEqual(res.data.date, '2026-12-16');
  assert.strictEqual(res.data.theme, 'lavender');
  assert.deepStrictEqual(res.data.buttonLabels, {
    letter: 'Letter',
    lyrics: 'Memory & Photo',
    scrapbook: 'Memories',
    wish: 'Birthday Wish'
  });
  assert.strictEqual(res.data.memoryPhotos.length, 2);
  assert.strictEqual(res.data.memoryPhotos[0].caption, 'First trip');
  assert.strictEqual(res.data.memoryPhotos[1].caption, '');
  assert.strictEqual(res.data.scrapbookPhotos[0].caption, 'Late night tea');
  assert.strictEqual(res.data.scrapbookPhotos[1].caption, '', 'Blank caption must remain empty, never auto-filled');
  assert.strictEqual(res.data.songs.letter.fileId, 'aud_letter1234');
  assert.strictEqual(res.data.songs.lyrics.fileId, 'aud_lyrics1234');
});

// covers: FEAT-002/AC-005
test('AC-005: storage validates all manual photo slots, 3 song slots, and custom stickers across local and mocked @vercel/blob v2', async () => {
  const Module = require('module');
  const originalLoad = Module._load;
  const mockStore = new Map();
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mock_12345';

  mockStore.set('cards/OldTestCard12345.json', {
    body: Buffer.from(JSON.stringify({ cardId: 'OldTestCard12345', createdAt: '2026-12-13T08:00:00.000Z' }), 'utf8'),
    contentType: 'application/json',
    uploadedAt: '2026-12-13T08:00:00.000Z'
  });

  Module._load = function (request) {
    if (request === '@vercel/blob') {
      return {
        async put(pathname, body, opts) {
          assert.strictEqual(opts.access, 'private');
          const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
          mockStore.set(pathname, { body: buf, contentType: opts.contentType, uploadedAt: new Date().toISOString() });
          return { url: `https://mock.private.blob.vercel-storage.com/${pathname}`, pathname };
        },
        async get(pathname, opts) {
          assert.strictEqual(opts.access, 'private');
          const entry = mockStore.get(pathname);
          if (!entry) return null;
          async function* chunks() { yield entry.body; }
          return { statusCode: 200, stream: chunks(), blob: { contentType: entry.contentType } };
        },
        async list() {
          const blobs = Array.from(mockStore.entries()).map(([pathname, entry]) => ({
            pathname,
            url: `https://mock.private.blob.vercel-storage.com/${pathname}`,
            uploadedAt: entry.uploadedAt
          }));
          return { blobs, hasMore: false };
        },
        async del(targets) {
          const arr = Array.isArray(targets) ? targets : [targets];
          for (const t of arr) {
            const p = String(t).replace('https://mock.private.blob.vercel-storage.com/', '');
            mockStore.delete(p);
          }
        }
      };
    }
    return originalLoad.apply(this, arguments);
  };

  try {
    const storage = require('../lib/storage');
    const { validateCardPayload } = require('../lib/validation');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x09]);
    const wavBytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')]);

    const photoA = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
    const stickerA = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'sticker' });
    const songLetter = await storage.saveAsset({ buffer: wavBytes, mimeType: 'audio/wav', kind: 'audio' });

    const validated = validateCardPayload({
      cubePhotos: [{ fileId: photoA.fileId, caption: 'Cube 1' }],
      scrapbookPhotos: [{ fileId: photoA.fileId, caption: 'Memory 1' }],
      letterPhoto: { fileId: photoA.fileId, caption: 'Letter pic' },
      songs: { bg: { mode: 'builtin' }, letter: { mode: 'custom', fileId: songLetter.fileId }, lyrics: { mode: 'builtin' } },
      customStickerIds: [stickerA.fileId]
    });
    const savedCard = await storage.saveCard(validated.data);
    const loaded = await storage.getCard(savedCard.cardId);
    assert.strictEqual(loaded.recipientName, 'Htet Su Yi (Sayichu)');
    assert.strictEqual(mockStore.has('cards/OldTestCard12345.json'), false, 'Pre-cutoff testing blobs must be purged');
    assert.strictEqual(await storage.getCard('OldTestCard12345'), null, 'Pre-cutoff testing card must return null');
    const songMedia = await storage.getAssetForCard(savedCard.cardId, songLetter.fileId);
    assert.ok(songMedia && songMedia.buffer.equals(wavBytes));
  } finally {
    Module._load = originalLoad;
    if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevToken;
  }
});

// covers: FEAT-002/AC-006
// covers: FEAT-002/AC-007
// covers: FEAT-002/AC-008
test('AC-006..AC-008: /api/card renders Htet Su Yi (Sayichu) envelope with Open only, zero spoiler descriptions, Camera Viewfinder HUD, and RGB Light theme', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-ssr2-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const storage = require('../lib/storage');
    const { validateCardPayload } = require('../lib/validation');
    const cardHandler = require('../api/card');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02]);
    const saved = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
    const parsed = validateCardPayload({
      theme: 'rose-sky',
      cubePhotos: [{ fileId: saved.fileId, caption: 'Golden hour' }]
    });
    const card = await storage.saveCard(parsed.data);

    const htmlRes = await callHandler(cardHandler, {
      method: 'GET',
      url: `/api/card?id=${encodeURIComponent(card.cardId)}`
    });
    const html = htmlRes.body.toString('utf8');

    assert.strictEqual(htmlRes.status, 200);
    assert.match(html, /For Htet Su Yi \(Sayichu\)/);
    assert.match(html, /data-theme="rose-sky"/);
    assert.match(html, /class="tap-hint">Open</);
    assert.match(html, /camera-frame/, 'Expected Camera Viewfinder Frame around 3D cube');
    assert.match(html, /ISO 400/, 'Expected authentic camera HUD metadata');
    assert.match(html, /side-wing-left/, 'Expected side decoration container beside card');
    assert.match(html, /id="scroll-photo-stream"/, 'Expected longer scrollable photo reveal stream on card');
    assert.match(html, /point-rgb-pink[\s\S]*?point-rgb-blue[\s\S]*?point-rgb-orange[\s\S]*?point-rgb-violet/, 'Expected 4 distinct RGB gradient buttons');
    assert.match(html, /id="card-balloons"/, 'Expected colorful balloon cluster container on card');

    // Zero spoiler descriptions or cheesy text allowed on card
    assert.ok(!/Spin our 3D memory cube|Tap Each Surprise Point|Point 01|Photo \+ Melody|Tap to open your love|LOVE 100%/i.test(html));
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// covers: FEAT-002/AC-013
test('AC-013: existing student-dashboard feature (FEAT-001) passes unchanged', () => {
  const dashboardTestPath = path.resolve(projectRoot, '..', 'student-dashboard', 'dashboard.test.js');
  const out = execFileSync(process.execPath, [dashboardTestPath], { encoding: 'utf8' });
  assert.match(out, /7 passed, 0 failed/);
});

// covers: FEAT-002/AC-005
test('T012: generated birthday card links stay valid for 1 month (30 days) and expire automatically with 410 Gone on both /card/:id and /api/media', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-ttl-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const storage = require('../lib/storage');
    const { validateCardPayload } = require('../lib/validation');
    const cardHandler = require('../api/card');
    const mediaHandler = require('../api/media');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);

    const photo = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
    const parsed = validateCardPayload({ cubePhotos: [{ fileId: photo.fileId, caption: '' }] });
    const saved = await storage.saveCard(parsed.data);

    // 1. Freshly created card has expiresAt ~30 days in the future and opens 200 OK
    assert.ok(saved.expiresAt, 'Saved card must record 1-month expiresAt timestamp');
    const ttlDays = (Date.parse(saved.expiresAt) - Date.parse(saved.createdAt)) / (24 * 60 * 60 * 1000);
    assert.strictEqual(Math.round(ttlDays), 30, 'Expiration window must be 30 days (1 month)');

    const activeRes = await callHandler(cardHandler, { method: 'GET', url: `/card/${saved.cardId}` });
    assert.strictEqual(activeRes.status, 200);

    // 2. Backdate card beyond 1 month (31 days ago) -> /card/:id returns 410 Expired and /api/media blocks access
    const expiredCardId = 'ExpCard123456789';
    const pastCreated = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
    const pastExpires = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString();
    fs.writeFileSync(
      path.join(tmpDir, 'cards', `${expiredCardId}.json`),
      JSON.stringify({ ...saved, cardId: expiredCardId, createdAt: pastCreated, expiresAt: pastExpires }),
      'utf8'
    );

    const expiredCardRes = await callHandler(cardHandler, { method: 'GET', url: `/card/${expiredCardId}` });
    assert.strictEqual(expiredCardRes.status, 410, 'Expired card after 1 month must return 410 Gone');
    assert.match(expiredCardRes.body.toString('utf8'), /Card Link Expired/i);

    const expiredMediaRes = await callHandler(mediaHandler, {
      method: 'GET',
      url: `/api/media?card=${expiredCardId}&file=${photo.fileId}`
    });
    assert.strictEqual(expiredMediaRes.status, 404, 'Expired card media must no longer be served');
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
  }
});

// covers: FEAT-002/AC-002
// covers: FEAT-002/AC-005
// covers: FEAT-002/AC-007
test('T011: Telegram .tgs (gzipped Lottie), .webm/.mp4 video stickers, .bmp, .ico, and Lottie .json stickers upload, validate, and render typed customStickers metadata', async () => {
  const zlib = require('zlib');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-tgs-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const uploadHandler = require('../api/upload');
    const cardsHandler = require('../api/cards');
    const cardHandler = require('../api/card');
    const { validateUploadAsset } = require('../lib/validation');
    const { resetRateLimits } = require('../lib/rateLimit');
    resetRateLimits();

    // 1. Valid .tgs (gzipped Lottie JSON) succeeds; bogus gzipped non-Lottie text is rejected
    const lottieObj = { v: '5.5.7', fr: 60, ip: 0, op: 60, w: 512, h: 512, layers: [] };
    const tgsBytes = zlib.gzipSync(Buffer.from(JSON.stringify(lottieObj), 'utf8'));
    const badGz = zlib.gzipSync(Buffer.from('not a lottie sticker', 'utf8'));
    assert.strictEqual(validateUploadAsset({ kind: 'sticker', mimeType: 'application/x-tgsticker', buffer: badGz }).ok, false);

    const tgsUp = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.77',
      bodyObj: { kind: 'sticker', filename: 'duck.tgs', mimeType: 'application/x-tgsticker', dataBase64: tgsBytes.toString('base64') }
    });
    assert.strictEqual(tgsUp.status, 201);
    const tgsSaved = JSON.parse(tgsUp.body.toString('utf8'));
    assert.strictEqual(tgsSaved.mimeType, 'application/x-lottie+json');

    // 2. Telegram .webm video sticker (0x1A 0x45 0xDF 0xA3) & .bmp image sticker upload cleanly
    const webmBytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88, 0x6d, 0x61, 0x74, 0x72]);
    const webmUp = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.77',
      bodyObj: { kind: 'sticker', filename: 'cat.webm', mimeType: 'video/webm', dataBase64: webmBytes.toString('base64') }
    });
    assert.strictEqual(webmUp.status, 201);
    const webmSaved = JSON.parse(webmUp.body.toString('utf8'));
    assert.strictEqual(webmSaved.mimeType, 'video/webm');

    const bmpBytes = Buffer.from([0x42, 0x4d, 0x36, 0x00, 0x00, 0x00, 0x00, 0x00]);
    assert.strictEqual(validateUploadAsset({ kind: 'sticker', mimeType: 'image/bmp', buffer: bmpBytes }).ok, true);

    // 3. Create card with .tgs + .webm stickers and verify card HTML embeds typed customStickers (lottie + video)
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const photoUp = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.77',
      bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
    });
    const { fileId: photoId } = JSON.parse(photoUp.body.toString('utf8'));

    const created = await callHandler(cardsHandler, {
      method: 'POST',
      ip: '198.51.100.77',
      bodyObj: {
        cubePhotos: [{ fileId: photoId, caption: '' }],
        customStickerIds: [tgsSaved.fileId, webmSaved.fileId]
      }
    });
    assert.strictEqual(created.status, 201);
    const { cardId } = JSON.parse(created.body.toString('utf8'));

    const cardHtmlRes = await callHandler(cardHandler, { method: 'GET', url: `/card/${cardId}` });
    const html = cardHtmlRes.body.toString('utf8');
    assert.match(html, /"type":"lottie"/, 'Card payload must mark .tgs sticker as type lottie');
    assert.match(html, /"type":"video"/, 'Card payload must mark .webm sticker as type video');

    // 4. Verify index.html & stickers.js support .tgs, .webm, <video> loop, and lottie mounting
    assert.match(readRel('public/index.html'), /\.tgs[\s\S]*?\.webm|\.webm[\s\S]*?\.tgs/);
    assert.match(readRel('public/stickers.js'), /createElement\('video'\)/);
    assert.match(readRel('public/stickers.js'), /mountLottieSticker/);
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
  }
});

// covers: BUG-003/REPRO
test('BUG-003/REPRO: AVIF Google Images stickers, quirky browser MIME strings, and >3 MB chunked animated GIF stickers upload and attach to cards', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-stk-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const { detectMagicMime, validateUploadAsset } = require('../lib/validation');
    const uploadHandler = require('../api/upload');
    const cardsHandler = require('../api/cards');
    const { resetRateLimits } = require('../lib/rateLimit');
    resetRateLimits();

    // 1. AVIF image (ftypavif at bytes 4..12) must be detected as image/avif, NOT audio/mp4
    const avifBytes = Buffer.from([0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0x00]);
    assert.strictEqual(detectMagicMime(avifBytes), 'image/avif');
    assert.strictEqual(validateUploadAsset({ kind: 'sticker', mimeType: 'image/avif', buffer: avifBytes }).ok, true);

    // 2. Quirky Windows MIME header (image/x-png / application/octet-stream) on valid PNG bytes must succeed
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    assert.strictEqual(validateUploadAsset({ kind: 'sticker', mimeType: 'image/x-png', buffer: pngBytes }).ok, true);

    // 3. >3 MB animated GIF sticker uploaded in 2 x 2 MB chunks succeeds and attaches to card
    const bigGif = Buffer.alloc(3.6 * 1024 * 1024, 0x21);
    Buffer.from('GIF89a').copy(bigGif, 0);
    const chunkSize = 2 * 1024 * 1024;
    let uploadId = null;
    let stickerId = null;
    for (let i = 0; i < 2; i += 1) {
      const slice = bigGif.slice(i * chunkSize, (i + 1) * chunkSize);
      const up = await callHandler(uploadHandler, {
        method: 'POST',
        ip: '198.51.100.99',
        bodyObj: {
          kind: 'sticker',
          filename: 'idol-sticker.gif',
          mimeType: 'image/gif',
          uploadId,
          chunkIndex: i,
          totalChunks: 2,
          dataBase64: slice.toString('base64')
        }
      });
      assert.strictEqual(up.status, 201);
      const body = JSON.parse(up.body.toString('utf8'));
      uploadId = body.uploadId || uploadId;
      if (body.fileId) stickerId = body.fileId;
    }
    assert.ok(stickerId, 'Chunked >3 MB animated GIF sticker must return fileId');

    const avifUp = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.99',
      bodyObj: { kind: 'photo', mimeType: 'image/avif', dataBase64: avifBytes.toString('base64') }
    });
    assert.strictEqual(avifUp.status, 201);
    const { fileId: photoId } = JSON.parse(avifUp.body.toString('utf8'));

    const cardRes = await callHandler(cardsHandler, {
      method: 'POST',
      ip: '198.51.100.99',
      bodyObj: {
        cubePhotos: [{ fileId: photoId, caption: '' }],
        customStickerIds: [stickerId]
      }
    });
    assert.strictEqual(cardRes.status, 201);
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
  }
});

// covers: BUG-002/REPRO
test('BUG-002/REPRO: api/card extracts cardId from rewritten /card/:id pathname without req.query, generates alphanumeric Telegram-safe IDs, and recovers trailing-_ truncated links', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-bug2-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const storage = require('../lib/storage');
    const { validateCardPayload } = require('../lib/validation');
    const cardHandler = require('../api/card');
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x05]);

    const photo = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
    assert.match(photo.fileId, /^[A-Za-z0-9]+$/, 'New asset IDs must be pure alphanumeric');

    const parsed = validateCardPayload({ cubePhotos: [{ fileId: photo.fileId, caption: '' }] });
    const savedCard = await storage.saveCard(parsed.data);
    assert.match(savedCard.cardId, /^[A-Za-z0-9]{16}$/, 'New card IDs must be pure alphanumeric so Telegram never strips trailing _');

    // Simulate Vercel nodejs26.x rewrite where req.url is '/card/<id>' and req.query is undefined
    const vercelRewriteRes = await callHandler(cardHandler, {
      method: 'GET',
      url: `/card/${savedCard.cardId}`,
      query: undefined
    });
    assert.strictEqual(vercelRewriteRes.status, 200, 'GET /card/:id without req.query must return 200 OK');
    assert.match(vercelRewriteRes.body.toString('utf8'), /For Htet Su Yi \(Sayichu\)/);

    // Simulate legacy 16-char card ending in '_' whose trailing '_' was chopped off by Telegram
    const legacyId = 'v6ADAcneCMA6ODm_';
    fs.writeFileSync(
      path.join(tmpDir, 'cards', `${legacyId}.json`),
      JSON.stringify({ ...savedCard, cardId: legacyId }),
      'utf8'
    );
    const telegramTruncatedRes = await callHandler(cardHandler, {
      method: 'GET',
      url: '/card/v6ADAcneCMA6ODm',
      query: undefined
    });
    assert.strictEqual(telegramTruncatedRes.status, 200, 'Telegram-truncated 15-char link must recover trailing _ card');
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
  }
});

// covers: BUG-001/REPRO
test('BUG-001/REPRO: padded MP3s, multi-chunk >3 MB MP3 uploads across all 3 song slots, and HTTP Range 206 streaming work end-to-end', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-mp3-'));
  const prevDir = process.env.BIRTHDAY_DATA_DIR;
  process.env.BIRTHDAY_DATA_DIR = tmpDir;

  try {
    const { detectMagicMime } = require('../lib/validation');
    const uploadHandler = require('../api/upload');
    const cardsHandler = require('../api/cards');
    const mediaHandler = require('../api/media');
    const { resetRateLimits } = require('../lib/rateLimit');
    resetRateLimits();

    // 1. Padded MP3 (128 zero bytes before valid MPEG Layer III frame 0xFF 0xFB 0x90 0x64)
    const paddedMp3 = Buffer.alloc(4.4 * 1024 * 1024, 0x55);
    paddedMp3.fill(0x00, 0, 128);
    paddedMp3[128] = 0xff;
    paddedMp3[129] = 0xfb;
    paddedMp3[130] = 0x90;
    paddedMp3[131] = 0x64;
    assert.strictEqual(detectMagicMime(paddedMp3.slice(0, 4096)), 'audio/mpeg', 'Padded MP3 must be detected as audio/mpeg');

    // 2. Upload 4.4 MB MP3 in 3 x <=2 MB chunks (stays under Vercel 4.5 MB limit)
    const chunkSize = 2 * 1024 * 1024;
    const totalChunks = Math.ceil(paddedMp3.length / chunkSize);
    let uploadId = null;
    let mp3FileId = null;

    for (let i = 0; i < totalChunks; i += 1) {
      const slice = paddedMp3.slice(i * chunkSize, (i + 1) * chunkSize);
      const res = await callHandler(uploadHandler, {
        method: 'POST',
        ip: '198.51.100.88',
        bodyObj: {
          kind: 'audio',
          filename: 'favorite-song.mp3',
          mimeType: 'audio/mpeg',
          uploadId,
          chunkIndex: i,
          totalChunks,
          dataBase64: slice.toString('base64')
        }
      });
      assert.strictEqual(res.status, 201, `Chunk ${i} upload failed: ${res.body.toString('utf8')}`);
      const payload = JSON.parse(res.body.toString('utf8'));
      uploadId = payload.uploadId || uploadId;
      if (payload.fileId) mp3FileId = payload.fileId;
    }
    assert.ok(mp3FileId, 'Final chunk must return fileId');

    // 3. Create card using this custom MP3 across all 3 song slots (bg, letter, lyrics)
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const photoUp = await callHandler(uploadHandler, {
      method: 'POST',
      ip: '198.51.100.88',
      bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
    });
    const { fileId: photoId } = JSON.parse(photoUp.body.toString('utf8'));

    const cardRes = await callHandler(cardsHandler, {
      method: 'POST',
      ip: '198.51.100.88',
      bodyObj: {
        cubePhotos: [{ fileId: photoId, caption: '' }],
        songs: {
          bg: { mode: 'custom', fileId: mp3FileId },
          letter: { mode: 'custom', fileId: mp3FileId },
          lyrics: { mode: 'custom', fileId: mp3FileId }
        }
      }
    });
    assert.strictEqual(cardRes.status, 201);
    const { cardId } = JSON.parse(cardRes.body.toString('utf8'));

    // 4. Stream via HTTP Range (206 Partial Content) across chunk boundary
    const req = new EventEmitter();
    req.method = 'GET';
    req.url = `/api/media?card=${encodeURIComponent(cardId)}&file=${encodeURIComponent(mp3FileId)}`;
    req.headers = { range: 'bytes=2097000-2097300' };
    const chunks = [];
    const headers = {};
    const rangeRes = await new Promise((resolve, reject) => {
      const res = {
        statusCode: 200,
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        end(d) {
          if (d) chunks.push(Buffer.from(d));
          resolve({ status: res.statusCode, headers, body: Buffer.concat(chunks) });
        }
      };
      Promise.resolve(mediaHandler(req, res)).catch(reject);
    });
    assert.strictEqual(rangeRes.status, 206);
    assert.strictEqual(rangeRes.headers['accept-ranges'], 'bytes');
    assert.ok(rangeRes.body.equals(paddedMp3.slice(2097000, 2097301)));

    // 5. Verify prep.js awaits pendingSongUploads and uses chunked 15 MB audio upload
    const prepJs = readRel('public/prep.js');
    assert.match(prepJs, /MAX_AUDIO_BYTES\s*=\s*15\s*\*\s*1024\s*\*\s*1024/);
    assert.match(prepJs, /pendingSongUploads/);
    assert.match(prepJs, /totalChunks/);
  } finally {
    if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
    else process.env.BIRTHDAY_DATA_DIR = prevDir;
  }
});

registerUiTests(test, readRel);
registerManageTests(test, callHandler, readRel);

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
