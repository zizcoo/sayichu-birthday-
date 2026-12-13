(function () {
  const SCRAPBOOK_CAPTIONS = [
    'Forever Friends',
    'Golden Memory',
    'Our Favorite Laugh',
    'Sweetest Moment',
    'Pure Sunshine',
    'Unforgettable Day'
  ];

  let letterTimers = [];

  function clearLetterTimers() {
    letterTimers.forEach((id) => clearTimeout(id));
    letterTimers = [];
  }

  function makePolaroidFigure(photo, captionText, extraClass = '') {
    const fig = document.createElement('figure');
    fig.className = `polaroid-frame ${extraClass}`.trim();

    const tape = document.createElement('span');
    tape.className = 'polaroid-tape';
    tape.setAttribute('aria-hidden', 'true');

    const img = document.createElement('img');
    img.src = photo ? photo.url : '';
    img.alt = photo ? photo.alt : 'Friendship memory';

    const cap = document.createElement('figcaption');
    cap.textContent = captionText;

    fig.appendChild(tape);
    fig.appendChild(img);
    fig.appendChild(cap);
    return fig;
  }

  /**
   * Point 1: Featured Polaroid Photo + Playing Melody Indicator + Line-by-Line Animated Scrollable Letter.
   */
  function renderLetterSurprise(container, cardData, activePhoto) {
    clearLetterTimers();
    container.textContent = '';

    const layout = document.createElement('div');
    layout.className = 'surprise-split';

    const mediaCol = document.createElement('div');
    mediaCol.className = 'surprise-media-col';
    mediaCol.appendChild(
      makePolaroidFigure(activePhoto, `${cardData.recipientName} · ${cardData.date}`, 'polaroid-hero')
    );

    const musicTag = document.createElement('div');
    musicTag.className = 'melody-note-badge';
    musicTag.textContent = '♪ Birthday Melody Playing With Your Letter';
    mediaCol.appendChild(musicTag);

    const paper = document.createElement('div');
    paper.className = 'letter-scroll-paper';
    paper.setAttribute('tabindex', '0');
    paper.setAttribute('aria-label', 'Friendship birthday letter');

    const rawLines = String(cardData.message || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const lines = rawLines.length > 0 ? rawLines : ['Happy Birthday, my dearest friend!'];

    const reducedMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    lines.forEach((text, idx) => {
      const p = document.createElement('p');
      p.className = 'letter-line';
      p.textContent = text;
      paper.appendChild(p);

      if (reducedMotion) {
        p.classList.add('is-revealed');
      } else {
        const timerId = setTimeout(() => {
          p.classList.add('is-revealed');
        }, 120 + idx * 360);
        letterTimers.push(timerId);
      }
    });

    layout.appendChild(mediaCol);
    layout.appendChild(paper);
    container.appendChild(layout);
  }

  /**
   * Point 2: Featured Memory Photo + Glowing Synced Song Lyrics.
   */
  function renderLyricsSurprise(container, cardData, activePhoto, activeLyricIdx, isPlaying) {
    clearLetterTimers();
    container.textContent = '';

    const layout = document.createElement('div');
    layout.className = 'surprise-split';

    const mediaCol = document.createElement('div');
    mediaCol.className = 'surprise-media-col';
    mediaCol.appendChild(makePolaroidFigure(activePhoto, 'Our Birthday Song Moment', 'polaroid-hero'));

    const list = document.createElement('ul');
    list.className = 'lyrics-list';
    (cardData.lyrics || []).forEach((line, idx) => {
      const li = document.createElement('li');
      const active = Boolean(isPlaying) && idx === activeLyricIdx;
      li.className = `lyric-line${active ? ' is-active-line' : ''}`;
      if (active) li.setAttribute('aria-current', 'true');
      li.textContent = line;
      list.appendChild(li);
    });

    layout.appendChild(mediaCol);
    layout.appendChild(list);
    container.appendChild(layout);
  }

  /**
   * Point 3: Playful Tilted Polaroid Memory Scrapbook Wall of all selected photos.
   */
  function renderScrapbookSurprise(container, cardData) {
    clearLetterTimers();
    container.textContent = '';

    const wall = document.createElement('div');
    wall.className = 'polaroid-wall';

    (cardData.photos || []).forEach((photo, idx) => {
      const tiltClass = idx % 2 === 0 ? 'tilt-a' : 'tilt-b';
      const label = `${SCRAPBOOK_CAPTIONS[idx % SCRAPBOOK_CAPTIONS.length]} · #${idx + 1}`;
      const card = makePolaroidFigure(photo, label, `polaroid-item ${tiltClass}`);
      wall.appendChild(card);
    });

    container.appendChild(wall);
  }

  /**
   * Point 4: Realistic Multi-Layer Frosted Birthday Cake + Candle Blow -> Wish & Photo Reveal.
   */
  function renderWishCakeSurprise(container, cardData, activePhoto, onBurst) {
    clearLetterTimers();
    container.textContent = '';

    const stage = document.createElement('div');
    stage.className = 'cake-wish-stage';

    const cakeBtn = document.createElement('button');
    cakeBtn.type = 'button';
    cakeBtn.className = 'realistic-cake-btn';
    cakeBtn.setAttribute('aria-label', 'Tap the birthday cake to blow out the candles');

    const cake = document.createElement('div');
    cake.className = 'realistic-cake';
    cake.setAttribute('aria-hidden', 'true');

    const candleRow = document.createElement('div');
    candleRow.className = 'realistic-candles';
    for (let i = 0; i < 3; i += 1) {
      const c = document.createElement('span');
      c.className = 'striped-candle';
      const halo = document.createElement('span');
      halo.className = 'flame-halo';
      const flame = document.createElement('span');
      flame.className = 'realistic-flame';
      const smoke = document.createElement('span');
      smoke.className = 'smoke-wisp';
      c.appendChild(halo);
      c.appendChild(flame);
      c.appendChild(smoke);
      candleRow.appendChild(c);
    }

    const tierTop = document.createElement('div');
    tierTop.className = 'cake-tier-top';
    for (let d = 0; d < 5; d += 1) {
      const drip = document.createElement('span');
      drip.className = `icing-drip drip-${d + 1}`;
      tierTop.appendChild(drip);
    }

    const tierBottom = document.createElement('div');
    tierBottom.className = 'cake-tier-bottom';
    const creamBand = document.createElement('span');
    creamBand.className = 'berry-cream-band';
    tierBottom.appendChild(creamBand);

    const platter = document.createElement('div');
    platter.className = 'cake-platter';

    cake.appendChild(candleRow);
    cake.appendChild(tierTop);
    cake.appendChild(tierBottom);
    cake.appendChild(platter);

    const prompt = document.createElement('span');
    prompt.className = 'cake-tap-prompt';
    prompt.textContent = 'Close Your Eyes & Tap the Cake to Blow Out the Candles';

    cakeBtn.appendChild(cake);
    cakeBtn.appendChild(prompt);

    const wishReveal = document.createElement('div');
    wishReveal.className = 'wish-reveal-card';
    wishReveal.hidden = true;
    wishReveal.appendChild(makePolaroidFigure(activePhoto, `Wish Made · ${cardData.date}`, 'polaroid-mini'));

    const wishText = document.createElement('p');
    wishText.className = 'wish-reveal-text';
    wishText.textContent = cardData.wishMessage;
    wishReveal.appendChild(wishText);

    let blown = false;
    cakeBtn.addEventListener('click', () => {
      blown = !blown;
      cake.classList.toggle('is-blown', blown);
      wishReveal.hidden = !blown;
      prompt.textContent = blown
        ? 'Your Birthday Wish Is Sent! (Tap to Relight Candles)'
        : 'Close Your Eyes & Tap the Cake to Blow Out the Candles';
      if (blown && typeof onBurst === 'function') onBurst();
    });

    stage.appendChild(cakeBtn);
    stage.appendChild(wishReveal);
    container.appendChild(stage);
  }

  window.CardSurprises = {
    clearLetterTimers,
    renderLetterSurprise,
    renderLyricsSurprise,
    renderScrapbookSurprise,
    renderWishCakeSurprise
  };
})();
