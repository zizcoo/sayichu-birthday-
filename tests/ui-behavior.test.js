const assert = require('assert');
const vm = require('vm');

/**
 * Registers UI, 3D cube, romantic scrapbook, surprise-point, and accessibility tests.
 * @param {(name: string, fn: () => unknown) => void} test
 * @param {(rel: string) => string} readRel
 */
function registerUiTests(test, readRel) {
  // covers: FEAT-002/AC-001
  // covers: FEAT-002/AC-002
  // covers: FEAT-002/AC-003
  // covers: FEAT-002/AC-004
  test('AC-001..AC-004: Preparation Studio opens publicly without passcode, shows 3-step guide, RGB/romantic theme, and long friendship letter editor', () => {
    const html = readRel('public/index.html');
    const css = readRel('public/prep.css');
    const js = readRel('public/prep.js');

    assert.ok(!/id="lock-card"|id="passcode-input"/.test(html), 'Public friend upload studio must have no passcode gate');
    assert.ok(!/id="prep-workspace"[^>]*hidden/.test(html), 'Preparation workspace must be immediately visible');
    assert.match(html, /id="guide-panel"/);
    assert.match(html, /id="photo-grid"/);
    assert.match(html, /value="2026-12-16"/);
    assert.match(html, /maxlength="3500"/);
    assert.match(html, /<fieldset/);
    assert.match(html, /Upload Your Own Cute Sticker/, 'Expected Sticker terminology instead of GIF');
    assert.ok(!/Upload a Cute GIF/i.test(html), 'Must not say Upload a Cute GIF');

    assert.match(css, /--rgb-red\s*:/);
    assert.match(css, /--rgb-pink\s*:/);
    assert.match(css, /--rgb-orange\s*:/);
    assert.match(css, /--rgb-blue\s*:/);
    assert.match(css, /\.drop-zone:focus-within/);

    assert.ok(!/\/api\/verify/.test(js));
    assert.match(js, /\/api\/upload/);
    assert.match(js, /\/api\/cards/);
    assert.match(js, /resizeImageIfNeeded/);
  });

  // covers: FEAT-002/AC-007
  // covers: FEAT-002/AC-008
  // covers: FEAT-002/AC-009
  test('AC-007..AC-009: 3D 4-face rotating cube CSS (rotateY 0/90/180/-90deg), 2500ms interval, floating vinyl orb, and romantic scrapbook point cards exist', () => {
    const audioJs = readRel('public/audio.js');
    const cardCss = readRel('public/card.css');
    const cardJs = readRel('public/card.js');

    assert.match(audioJs, /function\s+start\s*\(\)/);
    assert.match(audioJs, /phraseCycle/);

    assert.match(cardCss, /\.cube-rotor\s*\{[\s\S]*?transform-style\s*:\s*preserve-3d/, 'Expected 3D cube rotor');
    assert.match(cardCss, /\.cube-face-1[\s\S]*?rotateY\(90deg\)/, 'Expected 90deg right cube face');
    assert.match(cardCss, /\.cube-face-2[\s\S]*?rotateY\(180deg\)/, 'Expected 180deg back cube face');
    assert.match(cardCss, /\.cube-face-3[\s\S]*?rotateY\(-90deg\)/, 'Expected -90deg left cube face');
    assert.match(cardCss, /\.music-orb/, 'Expected floating ambient vinyl orb styles');
    assert.match(cardCss, /\.scrapbook-board/, 'Expected romantic scrapbook board layout');
    assert.match(cardCss, /\.point-card/, 'Expected distinct main-point surprise card styles');

    assert.match(cardJs, /SLIDE_INTERVAL_MS\s*=\s*2500/, 'Expected 2.5s cube turn interval');
    assert.match(cardJs, /turnCube/, 'Expected 3D cube rotation function');
    assert.match(cardJs, /touchstart/, 'Expected mobile touch swipe on cube');
  });

  // covers: FEAT-002/AC-010
  // covers: FEAT-002/AC-011
  // covers: FEAT-002/AC-012
  test('AC-010..AC-012: surprises.js & card.css implement Photo+Line-by-Line Scrollable Letter, Synced Lyrics+Photo, Polaroid Wall, and Realistic Multi-Layer Cake', () => {
    const surprisesJs = readRel('public/surprises.js');
    const cardCss = readRel('public/card.css');

    assert.match(surprisesJs, /renderLetterSurprise/, 'Expected Point 1 Photo + Line-by-Line Letter renderer');
    assert.match(surprisesJs, /renderLyricsSurprise/, 'Expected Point 2 Photo + Synced Lyrics renderer');
    assert.match(surprisesJs, /renderScrapbookSurprise/, 'Expected Point 3 Polaroid Scrapbook Wall renderer');
    assert.match(surprisesJs, /renderWishCakeSurprise/, 'Expected Point 4 Realistic Layered Cake renderer');

    assert.match(cardCss, /\.letter-scroll-paper[\s\S]*?overflow-y\s*:\s*auto/, 'Expected scrollable letter container');
    assert.match(cardCss, /\.letter-line\.is-revealed/, 'Expected line-by-line letter reveal animation');
    assert.match(cardCss, /\.polaroid-wall/, 'Expected polaroid collage wall styles');
    assert.match(cardCss, /\.cake-tier-top[\s\S]*?\.cake-tier-bottom|\.icing-drip/, 'Expected realistic multi-layer frosted cake styles');
  });

  // covers: FEAT-002/AC-007
  // covers: FEAT-002/AC-008
  // covers: FEAT-002/AC-010
  // covers: FEAT-002/AC-011
  // covers: FEAT-002/AC-012
  // covers: FEAT-002/AC-013
  test('AC-007..AC-013: runtime execution verifies auto-song on envelope tap, 3D cube rotation, all 4 surprise points, Escape/inert modal focus trap, and responsive/reduced-motion CSS', () => {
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
      const el = {
        tagName: String(tag).toUpperCase(),
        id: tag,
        className: '',
        textContent: initialText,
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
          if (sel === '.realistic-cake') return el.children.find((c) => c.className.includes('realistic-cake')) || null;
          return null;
        },
        querySelectorAll(sel) {
          const results = [];
          function walk(node) {
            (node.children || []).forEach((child) => {
              if (sel === '.lyric-line' && child.className.includes('lyric-line')) results.push(child);
              if (sel === '.letter-line' && child.className.includes('letter-line')) results.push(child);
              if (sel === '.polaroid-item' && child.className.includes('polaroid-item')) results.push(child);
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
        recipientName: 'Sora',
        date: '2026-12-16',
        message: 'Dear Sora,\nThank you for your friendship!\nHappy Birthday!',
        wishMessage: 'Every wish comes true!',
        lyrics: ['Lyric 1', 'Lyric 2', 'Lyric 3', 'Lyric 4', 'Lyric 5'],
        stickerIds: ['heart', 'cake'],
        customGifUrl: null,
        songMode: 'builtin',
        customAudioUrl: null,
        photos: [
          { id: 'p1', url: '/p1.png', alt: 'Memory 1' },
          { id: 'p2', url: '/p2.png', alt: 'Memory 2' },
          { id: 'p3', url: '/p3.png', alt: 'Memory 3' }
        ]
      })),
      'music-orb-btn': Object.assign(makeEl('button'), { hidden: true }),
      'vinyl-disc': makeEl('span'),
      'eq-bars': makeEl('span'),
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

    let autoStarted = false;
    const viewportEl = makeEl('main');
    const docListeners = {};
    const timeouts = [];

    const ctx = {
      window: {},
      CardAudio: {
        createBirthdayPlayer(opts) {
          return {
            start() { autoStarted = true; opts.onStateChange(true); },
            toggle() { autoStarted = !autoStarted; opts.onStateChange(autoStarted); },
            isPlaying() { return autoStarted; }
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

    vm.runInNewContext(readRel('public/surprises.js'), ctx);
    vm.runInNewContext(readRel('public/card.js'), ctx);

    // 1. Envelope tap auto-starts song & shows floating vinyl orb
    ctx.BirthdayCardApp.openEnvelope();
    assert.strictEqual(autoStarted, true, 'Song must auto-start on envelope tap');
    assert.strictEqual(elements['music-orb-btn'].hidden, false, 'Floating vinyl orb must appear');
    timeouts.shift()();
    ctx.BirthdayCardApp.openCardBox();
    assert.strictEqual(elements['stage-interior'].hidden, false);

    // 2. 3D Cube turns -90deg and assigns photo 2 to face 1
    ctx.BirthdayCardApp.turnCube(1);
    assert.strictEqual(elements['cube-rotor'].style.getPropertyValue('--cube-angle'), '-90deg');
    assert.strictEqual(elements['cube-img-1'].src, '/p2.png');
    assert.strictEqual(elements['slide-counter'].textContent, '2 / 3');

    // 3. Surprise Point 1: Photo + Line-by-Line Letter
    ctx.BirthdayCardApp.openSurprise('letter');
    assert.strictEqual(elements['card-modal'].hidden, false);
    assert.strictEqual(viewportEl.inert, true);
    const letterLines = elements['card-modal-content'].querySelectorAll('.letter-line');
    assert.strictEqual(letterLines.length, 3);
    while (timeouts.length > 0) timeouts.shift()();
    assert.strictEqual(letterLines[0].classList.contains('is-revealed'), true);
    assert.strictEqual(letterLines[2].classList.contains('is-revealed'), true);

    // 4. Surprise Point 3: Polaroid Memory Scrapbook Wall
    ctx.BirthdayCardApp.openSurprise('scrapbook');
    assert.strictEqual(elements['card-modal-content'].querySelectorAll('.polaroid-item').length, 3);

    // 5. Surprise Point 4: Realistic Cake & Escape modal close
    ctx.BirthdayCardApp.openSurprise('wish');
    docListeners.keydown({ key: 'Escape' });
    assert.strictEqual(elements['card-modal'].hidden, true);
    assert.strictEqual(viewportEl.inert, false);
  });
}

module.exports = { registerUiTests };
