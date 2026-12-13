const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

function registerManageTests(test, callHandler, readRel) {
  // covers: FEAT-003/AC-001
  // covers: FEAT-003/AC-002
  // covers: FEAT-003/AC-003
  // covers: FEAT-003/AC-004
  test('FEAT-003 AC-001..AC-004 (local): first-time hashed PIN setup, brute-force rate limit, zero-detail card list, and manual single/all deletion', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-mgr-'));
    const prevDir = process.env.BIRTHDAY_DATA_DIR;
    const prevPin = process.env.ADMIN_PIN;
    process.env.BIRTHDAY_DATA_DIR = tmpDir;
    delete process.env.ADMIN_PIN;

    try {
      const { resetRateLimits } = require('../lib/rateLimit');
      resetRateLimits();
      const uploadHandler = require('../api/upload');
      const cardsHandler = require('../api/cards');
      const cardHandler = require('../api/card');
      const mediaHandler = require('../api/media');
      const manageHandler = require('../api/manage');

      // 1. Initial status is unconfigured
      const statusBefore = await callHandler(manageHandler, { method: 'GET', url: '/api/manage?action=status', ip: '198.51.100.40' });
      assert.strictEqual(statusBefore.status, 200);
      assert.strictEqual(JSON.parse(statusBefore.body.toString('utf8')).configured, false);

      // 2. First-time PIN setup stores salted scrypt hash (never plaintext) and blocks overwrite
      const setupRes = await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.40',
        bodyObj: { action: 'setup', pin: 'SayiAdmin2026' }
      });
      assert.strictEqual(setupRes.status, 201);
      const pinFileRaw = fs.readFileSync(path.join(tmpDir, 'admin', 'pin.json'), 'utf8');
      assert.ok(!pinFileRaw.includes('SayiAdmin2026'), 'Plaintext PIN must never be written to storage');
      assert.match(pinFileRaw, /"salt":/);
      assert.match(pinFileRaw, /"hash":/);

      const overwriteRes = await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.41',
        bodyObj: { action: 'setup', pin: 'Attacker9999' }
      });
      assert.strictEqual(overwriteRes.status, 409, 'Second setup attempt must be rejected with 409');

      // 3. Wrong PIN returns 401 and brute-force attempts hit 429 from attacker IP
      for (let i = 0; i < 5; i += 1) {
        const bad = await callHandler(manageHandler, {
          method: 'POST',
          url: '/api/manage',
          ip: '198.51.100.99',
          bodyObj: { action: 'list', pin: 'wrong-pin' }
        });
        assert.strictEqual(bad.status, 401);
      }
      const lockedOut = await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.99',
        bodyObj: { action: 'list', pin: 'SayiAdmin2026' }
      });
      assert.strictEqual(lockedOut.status, 429, '6th attempt after 5 failures must be rate-limited');

      // 4. Create 2 cards with private messages & media
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
      const up1 = await callHandler(uploadHandler, {
        method: 'POST',
        ip: '198.51.100.40',
        bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
      });
      const { fileId: photo1 } = JSON.parse(up1.body.toString('utf8'));

      const up2 = await callHandler(uploadHandler, {
        method: 'POST',
        ip: '198.51.100.40',
        bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
      });
      const { fileId: photo2 } = JSON.parse(up2.body.toString('utf8'));

      const c1 = JSON.parse((await callHandler(cardsHandler, {
        method: 'POST',
        ip: '198.51.100.40',
        bodyObj: {
          recipientName: 'Test Card One',
          message: 'TOP_SECRET_PRIVATE_LETTER_TEXT',
          lyrics: 'TOP_SECRET_MEMORY_SAYING',
          wishMessage: 'TOP_SECRET_WISH',
          cubePhotos: [{ fileId: photo1, caption: 'TOP_SECRET_CAPTION' }]
        }
      })).body.toString('utf8'));

      const c2 = JSON.parse((await callHandler(cardsHandler, {
        method: 'POST',
        ip: '198.51.100.40',
        bodyObj: {
          recipientName: 'Htet Su Yi (Sayichu)',
          message: 'ANOTHER_PRIVATE_LETTER',
          cubePhotos: [{ fileId: photo2, caption: 'SECRET_TWO' }]
        }
      })).body.toString('utf8'));

      // 5. List returns ONLY privacy-safe summary fields (zero messages, captions, photos, songs, or /card/ URLs)
      const listRes = await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.40',
        bodyObj: { action: 'list', pin: 'SayiAdmin2026' }
      });
      assert.strictEqual(listRes.status, 200);
      const rawListText = listRes.body.toString('utf8');
      assert.ok(!rawListText.includes('TOP_SECRET_PRIVATE_LETTER_TEXT'), 'List must not leak letter message');
      assert.ok(!rawListText.includes('TOP_SECRET_MEMORY_SAYING'), 'List must not leak memory notes');
      assert.ok(!rawListText.includes('TOP_SECRET_WISH'), 'List must not leak wish message');
      assert.ok(!rawListText.includes('TOP_SECRET_CAPTION'), 'List must not leak photo captions');
      assert.ok(!rawListText.includes(photo1), 'List must not leak asset fileIds');
      assert.ok(!rawListText.includes('/card/'), 'List must not leak shareable /card/<id> URLs');

      const { cards } = JSON.parse(rawListText);
      assert.strictEqual(cards.length, 2);
      cards.forEach((row) => {
        assert.deepStrictEqual(
          Object.keys(row).sort(),
          ['cardId', 'createdAt', 'expired', 'expiresAt', 'recipientName'],
          'Summary row must expose only safe metadata keys'
        );
      });

      // 6. Delete card 1 manually -> card 1 & its photo immediately return 404, card 2 stays 200 OK
      const delOne = await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.40',
        bodyObj: { action: 'delete', pin: 'SayiAdmin2026', cardId: c1.cardId }
      });
      assert.strictEqual(delOne.status, 200);

      const c1View = await callHandler(cardHandler, { method: 'GET', url: `/card/${c1.cardId}` });
      assert.strictEqual(c1View.status, 404, 'Deleted card must immediately return 404');
      const c1Media = await callHandler(mediaHandler, { method: 'GET', url: `/api/media?card=${c1.cardId}&file=${photo1}` });
      assert.strictEqual(c1Media.status, 404, 'Deleted card media must immediately return 404');
      assert.strictEqual(fs.existsSync(path.join(tmpDir, 'assets', `${photo1}.bin`)), false, 'Deleted card asset file must be removed');

      const c2View = await callHandler(cardHandler, { method: 'GET', url: `/card/${c2.cardId}` });
      assert.strictEqual(c2View.status, 200, 'Non-deleted card must remain active');

      // 7. Delete all remaining cards -> card 2 returns 404 and list becomes empty
      const delAll = await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.40',
        bodyObj: { action: 'delete-all', pin: 'SayiAdmin2026' }
      });
      assert.strictEqual(delAll.status, 200);
      assert.strictEqual((await callHandler(cardHandler, { method: 'GET', url: `/card/${c2.cardId}` })).status, 404);

      const finalList = JSON.parse((await callHandler(manageHandler, {
        method: 'POST',
        url: '/api/manage',
        ip: '198.51.100.40',
        bodyObj: { action: 'list', pin: 'SayiAdmin2026' }
      })).body.toString('utf8'));
      assert.strictEqual(finalList.cards.length, 0);
    } finally {
      if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
      else process.env.BIRTHDAY_DATA_DIR = prevDir;
      if (prevPin !== undefined) process.env.ADMIN_PIN = prevPin;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // covers: FEAT-003/AC-004
  // covers: FEAT-003/AC-005
  test('FEAT-003 AC-004 & AC-005 (Vercel Blob + UI): /manage works on Private Vercel Blob and leaves Upload Studio & Birthday Card untouched', async () => {
    const Module = require('module');
    const originalLoad = Module._load;
    const mockStore = new Map();
    const prevToken = process.env.BLOB_READ_WRITE_TOKEN;
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mgr_mock99';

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
          async list(opts = {}) {
            const prefix = opts.prefix || '';
            const blobs = Array.from(mockStore.entries())
              .filter(([pathname]) => pathname.startsWith(prefix))
              .map(([pathname, entry]) => ({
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
      const manageStore = require('../lib/manageStore');
      const { validateCardPayload } = require('../lib/validation');

      await manageStore.setupInitialPin('BlobPin888');
      assert.strictEqual(await manageStore.verifyAdminPin('BlobPin888'), true);
      assert.strictEqual(await manageStore.verifyAdminPin('WrongPin'), false);

      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x05]);
      const photo = await storage.saveAsset({ buffer: pngBytes, mimeType: 'image/png', kind: 'photo' });
      const saved = await storage.saveCard(validateCardPayload({ cubePhotos: [{ fileId: photo.fileId, caption: '' }] }).data);

      const listBefore = await manageStore.listCardsSummary();
      assert.strictEqual(listBefore.length, 1);
      assert.strictEqual(listBefore[0].recipientName, 'Htet Su Yi (Sayichu)');

      await manageStore.deleteCardById(saved.cardId);
      assert.strictEqual(await storage.getCard(saved.cardId), null);
      assert.strictEqual(mockStore.has(`assets/${photo.fileId}.bin`), false);
      assert.strictEqual((await manageStore.listCardsSummary()).length, 0);

      // Verify /manage static UI exists and never renders private card previews/links
      const manageHtml = readRel('public/manage.html');
      const manageJs = readRel('public/manage.js');
      const vercelJson = readRel('vercel.json');
      assert.match(manageHtml, /Card Manager/i);
      assert.ok(!manageJs.includes('/card/'), 'manage.js must never construct or display shareable /card/<id> links');
      assert.match(vercelJson, /"\/manage"/);
      assert.match(readRel('public/recover.js'), /recoverOpenTabWithoutRefresh/, 'Zero-refresh live tab recovery script must exist');
      assert.match(readRel('public/prep.js'), /resyncMissingAssets/, 'prep.js must auto-resync missing assets without requiring page refresh');
      assert.match(readRel('public/draftStore.js'), /bday_upload_draft_v1/, 'IndexedDB draft store must persist uploads across refreshes');
      assert.match(readRel('public/index.html'), /\/draftStore\.js/, 'Upload Studio must load draftStore.js');
    } finally {
      Module._load = originalLoad;
      if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
      else process.env.BLOB_READ_WRITE_TOKEN = prevToken;
    }
  });

  // covers: FEAT-002/AC-005
  // covers: FEAT-002/AC-008
  test('Birthday Card anti-download security: blocks direct /api/media URL downloads (403) and shields card photos against right-click, long-press, and drag saving', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-nodl-'));
    const prevDir = process.env.BIRTHDAY_DATA_DIR;
    process.env.BIRTHDAY_DATA_DIR = tmpDir;

    try {
      const { resetRateLimits } = require('../lib/rateLimit');
      resetRateLimits();
      const uploadHandler = require('../api/upload');
      const cardsHandler = require('../api/cards');
      const cardHandler = require('../api/card');
      const mediaHandler = require('../api/media');

      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
      const up = await callHandler(uploadHandler, {
        method: 'POST',
        ip: '198.51.100.55',
        bodyObj: { kind: 'photo', mimeType: 'image/png', dataBase64: pngBytes.toString('base64') }
      });
      const { fileId } = JSON.parse(up.body.toString('utf8'));
      const cardRes = await callHandler(cardsHandler, {
        method: 'POST',
        ip: '198.51.100.55',
        bodyObj: { cubePhotos: [{ fileId, caption: '' }] }
      });
      const { cardId } = JSON.parse(cardRes.body.toString('utf8'));
      const mediaUrl = `/api/media?card=${encodeURIComponent(cardId)}&file=${encodeURIComponent(fileId)}`;

      // 1. Direct browser tab / URL navigation or "Save link as" to /api/media must be blocked with 403
      const directNav = await callHandler(mediaHandler, {
        method: 'GET',
        url: mediaUrl,
        headers: { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', accept: 'text/html,application/xhtml+xml' }
      });
      assert.strictEqual(directNav.status, 403, 'Direct browser tab navigation to /api/media must return 403');

      const crossSite = await callHandler(mediaHandler, {
        method: 'GET',
        url: mediaUrl,
        headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' }
      });
      assert.strictEqual(crossSite.status, 403, 'Cross-site hotlink/scraper access to /api/media must return 403');

      // 2. Same-origin embedded card <img> request succeeds with 200 OK + Vary: Sec-Fetch-Dest
      const embeddedImg = await callHandler(mediaHandler, {
        method: 'GET',
        url: mediaUrl,
        headers: { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' }
      });
      assert.strictEqual(embeddedImg.status, 200, 'Embedded same-origin card photo must render 200 OK');
      assert.match(String(embeddedImg.headers.vary || ''), /Sec-Fetch-Dest/i);

      // 3. Rendered card HTML, CSS, and JS enforce non-draggable, pointer-shielded, right-click/long-press protected photos
      const htmlRes = await callHandler(cardHandler, { method: 'GET', url: `/card/${cardId}` });
      const html = htmlRes.body.toString('utf8');
      assert.match(html, /draggable="false"/, 'SSR card photos must set draggable="false"');

      const cardCss = readRel('public/card.css');
      const cardJs = readRel('public/card.js');
      const surprisesJs = readRel('public/surprises.js');
      assert.match(cardCss, /-webkit-touch-callout\s*:\s*none/, 'card.css must block iOS/mobile long-press save callout');
      assert.match(cardCss, /\.cam-card-viewport::after[\s\S]*?\.cube-face::after|\.cube-face::after[\s\S]*?\.cam-card-viewport::after/, 'card.css must place transparent shield overlay over photos');
      assert.match(cardJs, /contextmenu/, 'card.js must block right-click / long-press context menu');
      assert.match(cardJs, /dragstart/, 'card.js must block image drag-to-save');
      assert.match(surprisesJs, /draggable/, 'surprises.js must mark modal photos non-draggable');
    } finally {
      if (prevDir === undefined) delete process.env.BIRTHDAY_DATA_DIR;
      else process.env.BIRTHDAY_DATA_DIR = prevDir;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // covers: BUG-004/REPRO
  test('BUG-004/REPRO: .cube-face keeps position:absolute (never overridden by position:relative) and 3D cube auto-spins even with 1 photo', () => {
    const cardCss = readRel('public/card.css');
    const cardJs = readRel('public/card.js');

    assert.match(cardCss, /\.cube-face\s*\{[^}]*position\s*:\s*absolute/, '.cube-face must define position: absolute');
    const relativeCubeFaceRe = /\.cube-face(?![-\w:])[^{]*\{[^}]*position\s*:\s*relative/;
    assert.strictEqual(
      relativeCubeFaceRe.test(cardCss),
      false,
      '.cube-face must NEVER be overridden with position: relative (causes 4 faces to stack vertically outside camera frame)'
    );
    assert.ok(!/cubePhotos\.length\s*<=\s*1/.test(cardJs), '3D cube should still auto-rotate smoothly when 1 photo is uploaded');
  });

  // covers: BUG-005/REPRO
  test('BUG-005/REPRO: mobile Home button (visibilitychange hidden / blur) and Back key (pagehide / beforeunload) immediately pause music and suspend WebAudio', async () => {
    const vm = require('vm');
    const instances = {};
    const docListeners = {};
    const winListeners = {};
    let suspendedCount = 0;

    function MockAudio(url) {
      this.url = url;
      this.paused = true;
      this.currentTime = 0;
      instances[url] = this;
    }
    MockAudio.prototype.play = function () {
      this.paused = false;
      return Promise.resolve();
    };
    MockAudio.prototype.pause = function () {
      this.paused = true;
    };

    function MockAudioContext() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    MockAudioContext.prototype.suspend = function () {
      this.state = 'suspended';
      suspendedCount += 1;
      return Promise.resolve();
    };
    MockAudioContext.prototype.resume = function () {
      this.state = 'running';
      return Promise.resolve();
    };
    MockAudioContext.prototype.createOscillator = () => ({
      type: 'sine',
      frequency: { setValueAtTime() {} },
      connect() {},
      start() {},
      stop() {}
    });
    MockAudioContext.prototype.createGain = () => ({
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {}
    });

    const doc = {
      hidden: false,
      visibilityState: 'visible',
      addEventListener(evt, fn) { docListeners[evt] = fn; }
    };
    const ctx = {
      document: doc,
      Audio: MockAudio,
      AudioContext: MockAudioContext,
      addEventListener(evt, fn) { winListeners[evt] = fn; },
      setTimeout() { return 1; },
      clearTimeout() {},
      setInterval() { return 2; },
      clearInterval() {}
    };
    ctx.window = ctx;
    vm.runInNewContext(readRel('public/audio.js'), ctx);

    const ctrl = ctx.CardAudio.createMultiTrackController({
      songs: {
        bg: { mode: 'custom', url: '/bg.mp3' },
        letter: { mode: 'builtin', preset: 'tender', url: null },
        lyrics: { mode: 'builtin', preset: 'musicbox', url: null }
      },
      lineCount: 4
    });

    // 1. Start custom MP3 -> press mobile Home button (visibilitychange -> hidden) -> music immediately pauses
    ctrl.activateTrack('bg');
    await Promise.resolve();
    assert.strictEqual(instances['/bg.mp3'].paused, false);
    assert.ok(docListeners.visibilitychange, 'audio.js must listen for visibilitychange');
    assert.ok(winListeners.pagehide, 'audio.js must listen for pagehide (mobile Back key)');

    doc.hidden = true;
    doc.visibilityState = 'hidden';
    docListeners.visibilitychange();
    assert.strictEqual(instances['/bg.mp3'].paused, true, 'Pressing mobile Home button must immediately pause custom MP3');
    assert.strictEqual(ctrl.isPlaying(), false);

    // 2. Returning to visible card resumes track automatically (if not muted)
    doc.hidden = false;
    doc.visibilityState = 'visible';
    docListeners.visibilitychange();
    await Promise.resolve();
    assert.strictEqual(instances['/bg.mp3'].paused, false);

    // 3. Built-in WebAudio melody + pressing mobile Back key (pagehide) suspends AudioContext & stops playback permanently
    ctrl.activateTrack('letter');
    winListeners.pagehide();
    assert.ok(suspendedCount >= 1, 'Pressing mobile Back key (pagehide) must suspend WebAudio context');
    assert.strictEqual(ctrl.isPlaying(), false);
  });
}

module.exports = { registerManageTests };
