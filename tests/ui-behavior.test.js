const assert = require('assert');
const vm = require('vm');

/**
 * Registers UI, manual upload studio, multi-track audio, camera viewfinder, and accessibility tests.
 * @param {(name: string, fn: () => unknown) => void} test
 * @param {(rel: string) => string} readRel
 */
function registerUiTests(test, readRel) {
  // covers: FEAT-002/AC-001
  // covers: FEAT-002/AC-002
  // covers: FEAT-002/AC-003
  // covers: FEAT-002/AC-004
  test('AC-001..AC-004: Upload Studio defaults to Htet Su Yi (Sayichu), 4 RGB Light Themes, 5 manual photo/caption sections, 3 song slots, and Stickers', () => {
    const html = readRel('public/index.html');
    const css = readRel('public/prep.css');
    const js = readRel('public/prep.js');

    assert.ok(!/id="lock-card"|id="passcode-input"/.test(html), 'Public friend upload studio must have no passcode gate');
    assert.match(html, /value="Htet Su Yi \(Sayichu\)"/, 'Expected Htet Su Yi (Sayichu) default recipient');
    assert.match(html, /value="2026-12-16"/);
    assert.match(html, /value="neon-rgb"[\s\S]*?value="aurora"[\s\S]*?value="rose-sky"[\s\S]*?value="lavender"[\s\S]*?value="candy"/, 'Expected 5 vibrant RGB Theme options');
    assert.match(html, /class="visual-example-box"/, 'Expected visual example preview cards alongside upload descriptions');
    assert.match(html, /value="Memory &amp; Photo"|value="Memory & Photo"/, 'Expected Memory & Photo default button label');

    assert.match(html, /id="cube-file-input"/);
    assert.match(html, /id="scrapbook-file-input"/);
    assert.match(html, /id="letter-photo-input"/);
    assert.match(html, /id="letter-photo-caption"/);
    assert.match(html, /id="memory-photo-input"/);
    assert.match(html, /id="wish-photo-input"/);
    assert.match(html, /id="wish-photo-caption"/);

    assert.match(html, /id="song-bg-mode"/);
    assert.match(html, /id="song-letter-mode"/);
    assert.match(html, /id="song-lyrics-mode"/);

    assert.match(html, /id="label-letter"/);
    assert.match(html, /id="custom-sticker-input"/);
    assert.ok(!/Upload a Cute GIF|My Dearest Bestie/i.test(html), 'Must not say GIF or cheesy My Dearest Bestie');

    assert.match(css, /--rgb-red\s*:/);
    assert.match(css, /--rgb-pink\s*:/);
    assert.match(css, /--rgb-orange\s*:/);
    assert.match(css, /--rgb-blue\s*:/);
    assert.match(css, /\.drop-zone:focus-within/);

    assert.match(js, /\/api\/upload/);
    assert.match(js, /\/api\/cards/);
    assert.match(js, /cubePhotos/);
    assert.match(js, /scrapbookPhotos/);
    assert.match(js, /songs/);
  });

  // covers: FEAT-002/AC-007
  // covers: FEAT-002/AC-008
  // covers: FEAT-002/AC-009
  // covers: FEAT-002/AC-010
  test('AC-007..AC-010: multi-track audio controller, 4 RGB Light theme palettes, side wings, and Camera Viewfinder HUD styles exist', () => {
    const audioJs = readRel('public/audio.js');
    const stickersJs = readRel('public/stickers.js');
    const cardCss = readRel('public/card.css');
    const cardJs = readRel('public/card.js');

    assert.match(audioJs, /createMultiTrackController/, 'Expected multi-track audio switcher');
    assert.match(audioJs, /activateTrack/, 'Expected track switching API');
    assert.match(audioJs, /tender/, 'Expected distinct gentle melody preset for Letter Song');

    assert.match(stickersJs, /renderSideWings/, 'Expected side wing accent renderer');
    assert.match(stickersJs, /renderBalloonCluster/, 'Expected colorful 3D RGB balloon cluster renderer');

    assert.match(cardCss, /\[data-theme="neon-rgb"\]/);
    assert.match(cardCss, /\[data-theme="aurora"\]/);
    assert.match(cardCss, /\[data-theme="rose-sky"\]/);
    assert.match(cardCss, /\[data-theme="lavender"\]/);
    assert.match(cardCss, /\[data-theme="candy"\]/);
    assert.match(cardCss, /\.point-rgb-pink[\s\S]*?\.point-rgb-blue[\s\S]*?\.point-rgb-orange[\s\S]*?\.point-rgb-violet/, 'Expected 4 RGB gradient button styles');
    assert.match(cardCss, /\.scroll-photo-item[\s\S]*?\.scroll-photo-item\.is-in-view/, 'Expected scroll-down photo reveal animation styles');
    assert.match(cardCss, /\.camera-frame/, 'Expected Camera Viewfinder Frame styles');
    assert.match(cardCss, /\.cam-corner/, 'Expected camera focus corner bracket styles');
    assert.match(cardCss, /\.side-wing/, 'Expected side wing styles beside card');
    assert.match(cardCss, /\.cube-rotor\s*\{[\s\S]*?transform-style\s*:\s*preserve-3d/);
    assert.match(cardCss, /\.cube-face-1[\s\S]*?rotateY\(90deg\)/);
    assert.match(cardCss, /\.cube-face-2[\s\S]*?rotateY\(180deg\)/);
    assert.match(cardCss, /\.cube-face-3[\s\S]*?rotateY\(-90deg\)/);

    assert.match(cardJs, /SLIDE_INTERVAL_MS\s*=\s*2500/);
    assert.match(cardJs, /IntersectionObserver/, 'Expected IntersectionObserver scroll-down photo reveal');
    assert.match(cardJs, /turnCube/);
    assert.match(cardJs, /touchstart/);
  });

  // covers: FEAT-002/AC-011
  // covers: FEAT-002/AC-012
  test('AC-011 & AC-012: surprises.js renders Camera Viewfinder photo cards with manual-only captions, zero auto-generated captions, and multi-layer cake', () => {
    const surprisesJs = readRel('public/surprises.js');
    const cardCss = readRel('public/card.css');

    assert.match(surprisesJs, /renderLetterSurprise/);
    assert.match(surprisesJs, /renderMemoryPhotoSurprise|renderLyricsSurprise/);
    assert.match(surprisesJs, /memory-story-feed/, 'Expected scrollable animated Memory & Photo story feed');
    assert.match(surprisesJs, /renderScrapbookSurprise/);
    assert.match(surprisesJs, /renderWishCakeSurprise/);
    assert.match(surprisesJs, /camera-photo-card/, 'Expected Camera Viewfinder border on surprise photos');

    // Zero fake auto-generated captions or spoiler music badges
    assert.ok(!/Forever Friends|Golden Memory|Birthday Melody Playing With Your Letter|Our Birthday Song Moment|Wish Made/i.test(surprisesJs));

    assert.match(cardCss, /\.letter-scroll-paper[\s\S]*?overflow-y\s*:\s*auto/);
    assert.match(cardCss, /\.letter-line\.is-revealed/);
    assert.match(cardCss, /\.cake-tier-top[\s\S]*?\.cake-tier-bottom|\.icing-drip/);
  });

  // covers: FEAT-002/AC-008
  // covers: FEAT-002/AC-009
  // covers: FEAT-002/AC-010
  // covers: FEAT-002/AC-011
  // covers: FEAT-002/AC-012
  // covers: FEAT-002/AC-013
  test('AC-008..AC-013: runtime execution verifies track switching (bg -> letter -> bg, bg -> lyrics -> bg), manual-only captions, cube caption sync, and Escape focus trap', () => {
    const prepCss = readRel('public/prep.css');
    const cardCss = readRel('public/card.css');
    assert.match(prepCss, /@media\s*\(max-width:\s*720px\)/);
    assert.match(cardCss, /@media\s*\(max-width:\s*720px\)/);
    assert.match(cardCss, /:focus-visible/);
    assert.match(cardCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

    function makeClassList() {
      const set = new Set();
      return {
        add(c) { set.add(c); },
        remove(c) { set.delete(c); },
        toggle(c, force) {
          const next = force === undefined ? !set.has(c) : Boolean(force);
          if (next) set.add(c); else set.delete(c);
          return next;
        },
        contains(c) { return set.has(c); }
      };
    }

    function makeEl(tag, initialText = '') {
      const listeners = {};
      const styleProps = {};
      let txt = initialText;
      const el = {
        tagName: String(tag).toUpperCase(),
        id: tag,
        className: '',
        get textContent() { return txt; },
        set textContent(v) {
          txt = String(v);
          if (txt === '') el.children = [];
        },
        innerHTML: '',
        hidden: false,
        inert: false,
        src: '',
        alt: '',
        focused: false,
        dataset: {},
        attrs: {},
        children: [],
        classList: makeClassList(),
        style: {
          setProperty(k, v) { styleProps[k] = v; },
          getPropertyValue(k) { return styleProps[k] || ''; }
        },
        addEventListener(evt, fn) { listeners[evt] = fn; },
        trigger(evt, arg) { if (listeners[evt]) listeners[evt](arg || {}); },
        setAttribute(k, v) { el.attrs[k] = v; },
        getBoundingClientRect() { return {}; },
        focus() { el.focused = true; },
        scrollIntoView() {},
        appendChild(c) { el.children.push(c); return c; },
        querySelector(sel) {
          let found = null;
          function walk(node) {
            if (found) return;
            for (const child of node.children || []) {
              if (sel === 'figcaption' && child.tagName === 'FIGCAPTION') { found = child; return; }
              if (sel.startsWith('.') && child.className.includes(sel.slice(1))) { found = child; return; }
              walk(child);
            }
          }
          walk(el);
          return found;
        },
        querySelectorAll(sel) {
          const results = [];
          function walk(node) {
            (node.children || []).forEach((child) => {
              if (sel === 'figcaption' && child.tagName === 'FIGCAPTION') results.push(child);
              if (sel.startsWith('.') && child.className.includes(sel.slice(1))) results.push(child);
              walk(child);
            });
          }
          walk(el);
          return results;
        }
      };
      return el;
    }

    const elements = {
      'card-data': makeEl('script', JSON.stringify({
        cardId: 'card_1234567890',
        recipientName: 'Htet Su Yi (Sayichu)',
        date: '2026-12-16',
        theme: 'rose-sky',
        buttonLabels: { letter: 'Letter', lyrics: 'Song & Lyrics', scrapbook: 'Memories', wish: 'Birthday Wish' },
        message: 'Happy Birthday Sayichu!\nHope this year is wonderful.\nSee you soon!',
        wishMessage: 'Make a wish!',
        lyrics: ['Line 1', 'Line 2', 'Line 3', 'Line 4'],
        stickerIds: ['sparkles', 'cake'],
        customStickerUrls: ['/stk1.png'],
        songs: {
          bg: { mode: 'builtin', preset: 'musicbox', url: null },
          letter: { mode: 'custom', preset: 'tender', url: '/letter.mp3' },
          lyrics: { mode: 'custom', preset: 'musicbox', url: '/lyrics.mp3' }
        },
        cubePhotos: [
          { id: 'p1', url: '/p1.png', caption: 'Inya Lake', alt: 'Inya Lake' },
          { id: 'p2', url: '/p2.png', caption: 'Cafe day', alt: 'Cafe day' },
          { id: 'p3', url: '/p3.png', caption: '', alt: 'Photo 3' }
        ],
        scrapbookPhotos: [
          { id: 'm1', url: '/m1.png', caption: 'Downtown walk', alt: 'Downtown walk' },
          { id: 'm2', url: '/m2.png', caption: '', alt: 'Memory 2' }
        ],
        letterPhoto: { id: 'lp1', url: '/lp1.png', caption: 'Evening tea', alt: 'Evening tea' },
        lyricsPhoto: { id: 'sp1', url: '/sp1.png', caption: '', alt: 'Song photo' },
        wishPhoto: { id: 'wp1', url: '/wp1.png', caption: 'Birthday cake', alt: 'Birthday cake' }
      })),
      'music-orb-btn': Object.assign(makeEl('button'), { hidden: true }),
      'vinyl-disc': makeEl('span'),
      'eq-bars': makeEl('span'),
      'side-wing-left': makeEl('aside'),
      'side-wing-right': makeEl('aside'),
      'ambient-floats': makeEl('div'),
      'box-stickers': makeEl('div'),
      'interior-stickers': makeEl('div'),
      'stage-envelope': makeEl('section'),
      'stage-box': Object.assign(makeEl('section'), { hidden: true }),
      'stage-interior': Object.assign(makeEl('section'), { hidden: true }),
      'envelope-btn': makeEl('button'),
      'open-box-btn': makeEl('button'),
      'interior-heading': makeEl('h1'),
      'cube-gallery': makeEl('div'),
      'cube-rotor': makeEl('div'),
      'cube-img-0': makeEl('img'),
      'cube-img-1': makeEl('img'),
      'cube-img-2': makeEl('img'),
      'cube-img-3': makeEl('img'),
      'cube-caption': makeEl('span'),
      'slide-counter': makeEl('span'),
      'ring-progress': makeEl('circle'),
      'prev-slide-btn': makeEl('button'),
      'next-slide-btn': makeEl('button'),
      'autoplay-toggle-btn': makeEl('button'),
      'point-letter-btn': makeEl('button'),
      'point-lyrics-btn': makeEl('button'),
      'point-scrapbook-btn': makeEl('button'),
      'point-wish-btn': makeEl('button'),
      'card-modal': Object.assign(makeEl('div'), { hidden: true }),
      'card-modal-title': makeEl('h2'),
      'card-modal-content': makeEl('div'),
      'card-modal-close': makeEl('button')
    };

    const trackHistory = [];
    let activeTrack = null;
    let muted = false;
    const viewportEl = makeEl('main');
    const docListeners = {};
    const timeouts = [];

    const ctx = {
      window: {},
      CardAudio: {
        createMultiTrackController(opts) {
          return {
            activateTrack(name) {
              activeTrack = muted ? null : name;
              trackHistory.push(name);
              opts.onStateChange(!muted, name);
            },
            toggleMute() {
              muted = !muted;
              opts.onStateChange(!muted, activeTrack);
            },
            isPlaying() { return !muted && Boolean(activeTrack); },
            getActiveTrack() { return muted ? null : activeTrack; }
          };
        }
      },
      document: {
        getElementById(id) { return elements[id] || null; },
        querySelector(sel) { return sel === '.card-viewport' ? viewportEl : null; },
        querySelectorAll() { return []; },
        createElement(tag) { return makeEl(tag); },
        addEventListener(evt, fn) { docListeners[evt] = fn; }
      },
      setTimeout(fn) { timeouts.push(fn); return timeouts.length; },
      clearTimeout() {},
      setInterval() { return 1; },
      clearInterval() {}
    };
    ctx.window = ctx;

    vm.runInNewContext(readRel('public/stickers.js'), ctx);
    vm.runInNewContext(readRel('public/surprises.js'), ctx);
    vm.runInNewContext(readRel('public/card.js'), ctx);

    // 1. Side wings populated with accents & stickers
    assert.ok(elements['side-wing-left'].children.length > 0, 'Left side wing must render accents');
    assert.ok(elements['side-wing-right'].children.length > 0, 'Right side wing must render accents');

    // 2. Envelope tap auto-starts 'bg' song & shows vinyl orb
    ctx.BirthdayCardApp.openEnvelope();
    assert.strictEqual(activeTrack, 'bg');
    assert.strictEqual(elements['music-orb-btn'].hidden, false);
    timeouts.shift()();
    ctx.BirthdayCardApp.openCardBox();
    assert.strictEqual(elements['stage-interior'].hidden, false);

    // 3. 3D Cube turns -90deg and syncs manual cube caption
    ctx.BirthdayCardApp.turnCube(1);
    assert.strictEqual(elements['cube-rotor'].style.getPropertyValue('--cube-angle'), '-90deg');
    assert.strictEqual(elements['cube-img-1'].src, '/p2.png');
    assert.strictEqual(elements['cube-caption'].textContent, 'Cafe day');
    assert.strictEqual(elements['slide-counter'].textContent, '2 / 3');

    // 4. Opening Letter switches track from 'bg' -> 'letter', renders dedicated letterPhoto + manual caption, closing resumes 'bg'
    ctx.BirthdayCardApp.openSurprise('letter');
    assert.strictEqual(activeTrack, 'letter', 'Opening Letter must switch to Letter Song');
    assert.strictEqual(viewportEl.inert, true);
    const letterLines = elements['card-modal-content'].querySelectorAll('.letter-line');
    assert.strictEqual(letterLines.length, 3);
    while (timeouts.length > 0) timeouts.shift()();
    assert.strictEqual(letterLines[0].classList.contains('is-revealed'), true);
    const letterCap = elements['card-modal-content'].querySelector('figcaption');
    assert.ok(letterCap && letterCap.textContent === 'Evening tea');

    ctx.BirthdayCardApp.closeCardModal();
    assert.strictEqual(activeTrack, 'bg', 'Closing Letter must resume Main Background Song');

    // 5. Opening Song & Lyrics switches track to 'lyrics', blank caption omits figcaption, closing resumes 'bg'
    ctx.BirthdayCardApp.openSurprise('lyrics');
    assert.strictEqual(activeTrack, 'lyrics', 'Opening Song & Lyrics must switch to Lyrics Song');
    assert.strictEqual(elements['card-modal-content'].querySelector('figcaption'), null, 'Blank manual caption must not render fake caption');
    docListeners.keydown({ key: 'Escape' });
    assert.strictEqual(activeTrack, 'bg', 'Escape close on Song & Lyrics must resume Main Background Song');
    assert.strictEqual(elements['card-modal'].hidden, true);
    assert.strictEqual(viewportEl.inert, false);

    // 6. Memories Collage renders ONLY manual captions (1 captioned, 1 blank = 1 figcaption total)
    ctx.BirthdayCardApp.openSurprise('scrapbook');
    const memCards = elements['card-modal-content'].querySelectorAll('.polaroid-item');
    assert.strictEqual(memCards.length, 2);
    const memCaps = elements['card-modal-content'].querySelectorAll('figcaption');
    assert.strictEqual(memCaps.length, 1, 'Only the photo with a manual caption should render a figcaption');
    assert.strictEqual(memCaps[0].textContent, 'Downtown walk');
  });

  // covers: FEAT-002/AC-009
  // covers: FEAT-002/AC-010
  test('AC-009 & AC-010: CardAudio.createMultiTrackController pauses previous <audio> track when switching bg <-> letter <-> lyrics and honors mute toggle', async () => {
    const instances = {};
    function MockAudio(url) {
      this.url = url;
      this.paused = true;
      this.currentTime = 5;
      instances[url] = this;
    }
    MockAudio.prototype.play = function () {
      this.paused = false;
      return Promise.resolve();
    };
    MockAudio.prototype.pause = function () {
      this.paused = true;
    };

    const audioCtx = {
      window: {},
      Audio: MockAudio,
      setTimeout() { return 1; },
      clearTimeout() {},
      setInterval() { return 2; },
      clearInterval() {}
    };
    audioCtx.window = audioCtx;
    vm.runInNewContext(readRel('public/audio.js'), audioCtx);

    const ctrl = audioCtx.CardAudio.createMultiTrackController({
      songs: {
        bg: { mode: 'custom', url: '/bg.mp3' },
        letter: { mode: 'custom', url: '/letter.mp3' },
        lyrics: { mode: 'custom', url: '/lyrics.mp3' }
      },
      lineCount: 4
    });

    ctrl.activateTrack('bg');
    await Promise.resolve();
    assert.strictEqual(instances['/bg.mp3'].paused, false);
    assert.strictEqual(ctrl.getActiveTrack(), 'bg');

    ctrl.activateTrack('letter');
    await Promise.resolve();
    assert.strictEqual(instances['/bg.mp3'].paused, true, 'Background track must pause when Letter opens');
    assert.strictEqual(instances['/letter.mp3'].paused, false, 'Letter track must play');
    assert.strictEqual(ctrl.getActiveTrack(), 'letter');

    ctrl.activateTrack('bg');
    await Promise.resolve();
    assert.strictEqual(instances['/letter.mp3'].paused, true, 'Letter track must pause when Letter closes');
    assert.strictEqual(instances['/bg.mp3'].paused, false, 'Background track must resume');

    ctrl.toggleMute();
    assert.strictEqual(instances['/bg.mp3'].paused, true, 'Muting orb must pause active track');
    assert.strictEqual(ctrl.isPlaying(), false);
  });
}

module.exports = { registerUiTests };
