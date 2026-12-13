(function () {
  let letterTimers = [];

  function clearLetterTimers() {
    letterTimers.forEach((id) => clearTimeout(id));
    letterTimers = [];
  }

  /**
   * Builds a clean Camera Viewfinder photo card displaying ONLY the manually typed caption (if non-empty).
   */
  function makeCameraPhotoFigure(photo, dateStr, extraClass = '') {
    const fig = document.createElement('figure');
    fig.className = `camera-photo-card ${extraClass}`.trim();

    const hud = document.createElement('div');
    hud.className = 'cam-card-hud';
    hud.setAttribute('aria-hidden', 'true');

    const rec = document.createElement('span');
    rec.className = 'cam-rec';
    const dot = document.createElement('span');
    dot.className = 'cam-rec-dot';
    rec.appendChild(dot);
    const recLabel = document.createElement('span');
    recLabel.textContent = 'REC';
    rec.appendChild(recLabel);

    const stamp = document.createElement('span');
    stamp.className = 'cam-card-date';
    stamp.textContent = String(dateStr || '2026-12-16').replace(/-/g, '.');

    hud.appendChild(rec);
    hud.appendChild(stamp);

    const frame = document.createElement('div');
    frame.className = 'cam-card-viewport';
    ['cam-tl', 'cam-tr', 'cam-bl', 'cam-br'].forEach((pos) => {
      const c = document.createElement('span');
      c.className = `cam-corner ${pos}`;
      c.setAttribute('aria-hidden', 'true');
      frame.appendChild(c);
    });

    const img = document.createElement('img');
    img.src = photo ? photo.url : '';
    img.alt = (photo && (photo.caption || photo.alt)) || 'Birthday memory';
    frame.appendChild(img);

    fig.appendChild(hud);
    fig.appendChild(frame);

    const manualCaption = photo && typeof photo.caption === 'string' ? photo.caption.trim() : '';
    if (manualCaption) {
      const cap = document.createElement('figcaption');
      cap.className = 'manual-caption';
      cap.textContent = manualCaption;
      fig.appendChild(cap);
    }
    return fig;
  }

  /**
   * Button 1: Dedicated Letter Photo + Manual Caption + Line-by-Line Scrollable Letter.
   */
  function renderLetterSurprise(container, cardData, fallbackPhoto) {
    clearLetterTimers();
    container.textContent = '';

    const layout = document.createElement('div');
    layout.className = 'surprise-split';

    const mediaCol = document.createElement('div');
    mediaCol.className = 'surprise-media-col';
    const targetPhoto = cardData.letterPhoto || fallbackPhoto;
    mediaCol.appendChild(makeCameraPhotoFigure(targetPhoto, cardData.date, 'cam-card-hero'));

    const paper = document.createElement('div');
    paper.className = 'letter-scroll-paper';
    paper.setAttribute('tabindex', '0');
    paper.setAttribute('aria-label', 'Birthday letter');

    const rawLines = String(cardData.message || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const lines = rawLines.length > 0 ? rawLines : ['Happy Birthday!'];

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
        }, 110 + idx * 340);
        letterTimers.push(timerId);
      }
    });

    layout.appendChild(mediaCol);
    layout.appendChild(paper);
    container.appendChild(layout);
  }

  /**
   * Button 2: Dedicated Song Photo + Manual Caption + Synced Song Lyrics.
   */
  function renderLyricsSurprise(container, cardData, fallbackPhoto, activeLyricIdx, isPlaying) {
    clearLetterTimers();
    container.textContent = '';

    const layout = document.createElement('div');
    layout.className = 'surprise-split';

    const mediaCol = document.createElement('div');
    mediaCol.className = 'surprise-media-col';
    const targetPhoto = cardData.lyricsPhoto || fallbackPhoto;
    mediaCol.appendChild(makeCameraPhotoFigure(targetPhoto, cardData.date, 'cam-card-hero'));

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
   * Button 3: Memories Collage Wall showing ONLY manually uploaded Memories photos & manually typed captions.
   */
  function renderScrapbookSurprise(container, cardData) {
    clearLetterTimers();
    container.textContent = '';

    const wall = document.createElement('div');
    wall.className = 'polaroid-wall';

    const list = Array.isArray(cardData.scrapbookPhotos) && cardData.scrapbookPhotos.length > 0
      ? cardData.scrapbookPhotos
      : cardData.photos || [];

    list.forEach((photo, idx) => {
      const tiltClass = idx % 2 === 0 ? 'tilt-a' : 'tilt-b';
      wall.appendChild(makeCameraPhotoFigure(photo, cardData.date, `polaroid-item ${tiltClass}`));
    });

    container.appendChild(wall);
  }

  /**
   * Button 4: Multi-Layer Frosted Birthday Cake -> Candle Blow -> Wish Photo & Manual Caption Reveal.
   */
  function renderWishCakeSurprise(container, cardData, fallbackPhoto, onBurst) {
    clearLetterTimers();
    container.textContent = '';

    const stage = document.createElement('div');
    stage.className = 'cake-wish-stage';

    const cakeBtn = document.createElement('button');
    cakeBtn.type = 'button';
    cakeBtn.className = 'realistic-cake-btn';
    cakeBtn.setAttribute('aria-label', 'Tap the cake to blow out the candles');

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
    prompt.textContent = 'Tap the cake to blow out the candles';

    cakeBtn.appendChild(cake);
    cakeBtn.appendChild(prompt);

    const wishReveal = document.createElement('div');
    wishReveal.className = 'wish-reveal-card';
    wishReveal.hidden = true;
    const targetPhoto = cardData.wishPhoto || fallbackPhoto;
    wishReveal.appendChild(makeCameraPhotoFigure(targetPhoto, cardData.date, 'cam-card-mini'));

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
        ? 'Make a wish (tap to relight)'
        : 'Tap the cake to blow out the candles';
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
