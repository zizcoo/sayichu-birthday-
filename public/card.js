(function () {
  const SLIDE_INTERVAL_MS = 2500;

  const dataEl = document.getElementById('card-data');
  const cardData = dataEl ? JSON.parse(dataEl.textContent) : null;
  if (!cardData) return;

  const cubePhotos = Array.isArray(cardData.cubePhotos) && cardData.cubePhotos.length > 0
    ? cardData.cubePhotos
    : cardData.photos || [];

  const labels = Object.assign(
    { letter: 'Letter', lyrics: 'Memory & Photo', scrapbook: 'Memories', wish: 'Birthday Wish' },
    cardData.buttonLabels || {}
  );

  const stageEnvelope = document.getElementById('stage-envelope');
  const stageBox = document.getElementById('stage-box');
  const stageInterior = document.getElementById('stage-interior');
  const envelopeBtn = document.getElementById('envelope-btn');
  const openBoxBtn = document.getElementById('open-box-btn');
  const interiorHeading = document.getElementById('interior-heading');

  const musicOrbBtn = document.getElementById('music-orb-btn');
  const vinylDisc = document.getElementById('vinyl-disc');
  const eqBars = document.getElementById('eq-bars');

  const cubeGallery = document.getElementById('cube-gallery');
  const cubeRotor = document.getElementById('cube-rotor');
  const cubeImgs = [0, 1, 2, 3].map((i) => document.getElementById(`cube-img-${i}`));
  const cubeCaption = document.getElementById('cube-caption');
  const slideCounter = document.getElementById('slide-counter');
  const ringProgress = document.getElementById('ring-progress');
  const prevSlideBtn = document.getElementById('prev-slide-btn');
  const nextSlideBtn = document.getElementById('next-slide-btn');
  const autoplayToggleBtn = document.getElementById('autoplay-toggle-btn');

  const pointLetterBtn = document.getElementById('point-letter-btn');
  const pointLyricsBtn = document.getElementById('point-lyrics-btn');
  const pointScrapbookBtn = document.getElementById('point-scrapbook-btn');
  const pointWishBtn = document.getElementById('point-wish-btn');

  const modalEl = document.getElementById('card-modal');
  const modalTitleEl = document.getElementById('card-modal-title');
  const modalContentEl = document.getElementById('card-modal-content');
  const modalCloseBtn = document.getElementById('card-modal-close');
  const cardViewport = document.querySelector('.card-viewport');

  let cubeStep = 0;
  let photoIndex = 0;
  let autoPlayEnabled = true;
  let slideTimer = null;
  let touchStartX = null;
  let activeLyricIndex = 0;
  let modalMode = '';
  let lastTriggerEl = null;
  let scrollObserver = null;

  const stickerSource = cardData.customStickers || cardData.customStickerUrls;
  if (window.CardStickers) {
    window.CardStickers.renderStickers(
      document.getElementById('box-stickers'),
      cardData.stickerIds,
      stickerSource
    );
    window.CardStickers.renderStickers(
      document.getElementById('interior-stickers'),
      cardData.stickerIds,
      stickerSource
    );
    window.CardStickers.renderEdgeFloats(document.getElementById('ambient-floats'));
    window.CardStickers.renderBalloonCluster(
      document.getElementById('card-balloons'),
      document.querySelectorAll('.scroll-balloon-tag')
    );
    window.CardStickers.renderSideWings(
      document.getElementById('side-wing-left'),
      document.getElementById('side-wing-right'),
      cardData
    );
  }

  /**
   * Warm-preloads all card photos into browser/CDN cache while the closed Envelope is displayed.
   */
  function preloadCardPhotos() {
    if (typeof window.Image !== 'function') return;
    const urls = new Set();
    const pushEntry = (p) => { if (p && p.url) urls.add(p.url); };
    cubePhotos.forEach(pushEntry);
    pushEntry(cardData.letterPhoto);
    pushEntry(cardData.wishPhoto);
    (cardData.memoryPhotos || []).forEach(pushEntry);
    (cardData.scrapbookPhotos || []).forEach(pushEntry);
    if (Array.isArray(cardData.customStickers)) {
      cardData.customStickers.forEach((s) => {
        if (s && s.type === 'image' && s.url) urls.add(s.url);
      });
    } else {
      (cardData.customStickerUrls || []).forEach((u) => { if (u) urls.add(u); });
    }

    Array.from(urls).forEach((url, idx) => {
      setTimeout(() => {
        const img = new window.Image();
        img.decoding = 'async';
        img.src = url;
      }, idx * 70);
    });
  }
  preloadCardPhotos();
  /**
   * Animates each photo card in #scroll-photo-stream into view as the user scrolls down.
   */
  function initScrollReveal() {
    const items = Array.from(document.querySelectorAll('.scroll-photo-item'));
    if (items.length === 0) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof window.IntersectionObserver !== 'function') {
      items.forEach((el) => el.classList.add('is-in-view'));
      return;
    }

    if (scrollObserver) scrollObserver.disconnect();
    scrollObserver = new window.IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in-view');
          }
        });
      },
      { threshold: 0.16, rootMargin: '0px 0px -35px 0px' }
    );
    items.forEach((el) => scrollObserver.observe(el));
  }

  const audio = window.CardAudio && window.CardAudio.createMultiTrackController
    ? window.CardAudio.createMultiTrackController({
        songs: cardData.songs,
        lineCount: (cardData.lyrics || []).length,
        onStateChange(playing) {
          if (musicOrbBtn) musicOrbBtn.setAttribute('aria-pressed', String(playing));
          if (vinylDisc) vinylDisc.classList.toggle('is-spinning', playing);
          if (eqBars) eqBars.classList.toggle('is-playing', playing);
          if (!playing && modalMode === 'lyrics') syncLyricHighlight(-1);
        },
        onLineChange: syncLyricHighlight
      })
    : null;

  function syncLyricHighlight(lineIdx) {
    activeLyricIndex = lineIdx;
    if (modalMode !== 'lyrics' || !modalContentEl) return;
    const lines = modalContentEl.querySelectorAll('.lyric-line');
    lines.forEach((li, idx) => {
      const active = idx === activeLyricIndex;
      li.classList.toggle('is-active-line', active);
      if (active) li.setAttribute('aria-current', 'true');
      else if (typeof li.removeAttribute === 'function') li.removeAttribute('aria-current');
      else if (li.attrs) delete li.attrs['aria-current'];
    });
  }

  function resetProgressRing() {
    if (!ringProgress) return;
    ringProgress.classList.remove('is-running');
    void ringProgress.getBoundingClientRect();
    if (autoPlayEnabled && cubePhotos.length >= 1) {
      ringProgress.classList.add('is-running');
    }
  }

  function turnCube(delta) {
    if (cubePhotos.length === 0) return;

    cubeStep += delta;
    photoIndex = ((photoIndex + delta) % cubePhotos.length + cubePhotos.length) % cubePhotos.length;
    const faceIdx = ((cubeStep % 4) + 4) % 4;
    const nextPhoto = cubePhotos[photoIndex];

    if (cubeImgs[faceIdx]) {
      cubeImgs[faceIdx].src = nextPhoto.url;
      cubeImgs[faceIdx].alt = nextPhoto.alt || 'Birthday photo';
    }
    if (cubeRotor) {
      cubeRotor.style.setProperty('--cube-angle', `${-cubeStep * 90}deg`);
      cubeRotor.dataset.step = String(cubeStep);
    }
    if (cubeCaption) {
      cubeCaption.textContent = nextPhoto.caption || '';
    }
    if (slideCounter) {
      slideCounter.textContent = `${photoIndex + 1} / ${cubePhotos.length}`;
    }
    resetProgressRing();
  }

  function stopAutoCube() {
    if (slideTimer) {
      clearInterval(slideTimer);
      slideTimer = null;
    }
    if (ringProgress) ringProgress.classList.remove('is-running');
  }

  function startAutoCube() {
    stopAutoCube();
    if (!autoPlayEnabled || cubePhotos.length === 0) return;
    resetProgressRing();
    slideTimer = setInterval(() => turnCube(1), SLIDE_INTERVAL_MS);
  }

  function openEnvelope() {
    if (!envelopeBtn || envelopeBtn.classList.contains('is-opening')) return;
    envelopeBtn.classList.add('is-opening');

    if (musicOrbBtn) musicOrbBtn.hidden = false;
    if (audio) audio.activateTrack('bg');
    if (window.CardConfetti) window.CardConfetti.burst({ count: 65, originY: 0.48 });

    const reducedMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      stageEnvelope.hidden = true;
      stageBox.hidden = false;
      if (openBoxBtn) openBoxBtn.focus();
    }, reducedMotion ? 80 : 1150);
  }

  function openCardBox() {
    if (audio) audio.activateTrack('bg');
    if (window.CardConfetti) window.CardConfetti.burst({ count: 90, originY: 0.42 });
    stageBox.hidden = true;
    stageInterior.hidden = false;
    startAutoCube();
    initScrollReveal();
    if (interiorHeading) interiorHeading.focus();
  }

  function currentFeaturedPhoto() {
    return cubePhotos[photoIndex] || cubePhotos[0] || null;
  }

  function openSurprise(mode, triggerEl) {
    if (!modalEl || !modalTitleEl || !modalContentEl || !window.CardSurprises) return;
    modalMode = mode;
    lastTriggerEl = triggerEl || null;
    stopAutoCube();

    const fallbackPhoto = currentFeaturedPhoto();
    if (mode === 'letter') {
      if (audio) audio.activateTrack('letter');
      modalTitleEl.textContent = labels.letter;
      window.CardSurprises.renderLetterSurprise(modalContentEl, cardData, fallbackPhoto);
    } else if (mode === 'lyrics') {
      if (audio) audio.activateTrack('lyrics');
      modalTitleEl.textContent = labels.lyrics;
      window.CardSurprises.renderMemoryPhotoSurprise(modalContentEl, cardData, fallbackPhoto);
    } else if (mode === 'scrapbook') {
      if (audio) audio.activateTrack('bg');
      modalTitleEl.textContent = labels.scrapbook;
      window.CardSurprises.renderScrapbookSurprise(modalContentEl, cardData);
    } else if (mode === 'wish') {
      if (audio) audio.activateTrack('bg');
      modalTitleEl.textContent = labels.wish;
      window.CardSurprises.renderWishCakeSurprise(modalContentEl, cardData, fallbackPhoto, () => {
        if (window.CardConfetti) window.CardConfetti.burst({ count: 80, originY: 0.55 });
      });
    }

    modalEl.hidden = false;
    if (cardViewport) cardViewport.inert = true;
    if (modalCloseBtn) modalCloseBtn.focus();
  }

  function closeCardModal() {
    if (!modalEl || modalEl.hidden) return;
    const closedMode = modalMode;
    if (window.CardSurprises) window.CardSurprises.clearLetterTimers();
    modalEl.hidden = true;
    modalMode = '';
    if ((closedMode === 'letter' || closedMode === 'lyrics') && audio) {
      audio.activateTrack('bg');
    }
    if (cardViewport) cardViewport.inert = false;
    if (stageInterior && !stageInterior.hidden && autoPlayEnabled) {
      startAutoCube();
    }
    if (lastTriggerEl) lastTriggerEl.focus();
  }

  if (envelopeBtn) envelopeBtn.addEventListener('click', openEnvelope);
  if (openBoxBtn) openBoxBtn.addEventListener('click', openCardBox);

  if (musicOrbBtn && audio) {
    musicOrbBtn.addEventListener('click', () => {
      audio.toggleMute();
    });
  }

  if (prevSlideBtn) {
    prevSlideBtn.addEventListener('click', () => {
      turnCube(-1);
      startAutoCube();
    });
  }
  if (nextSlideBtn) {
    nextSlideBtn.addEventListener('click', () => {
      turnCube(1);
      startAutoCube();
    });
  }
  if (autoplayToggleBtn) {
    autoplayToggleBtn.addEventListener('click', () => {
      autoPlayEnabled = !autoPlayEnabled;
      autoplayToggleBtn.setAttribute('aria-pressed', String(autoPlayEnabled));
      autoplayToggleBtn.textContent = autoPlayEnabled ? 'Pause' : 'Play';
      if (autoPlayEnabled) startAutoCube();
      else stopAutoCube();
    });
  }

  if (cubeGallery) {
    cubeGallery.addEventListener('touchstart', (e) => {
      if (e.changedTouches && e.changedTouches[0]) touchStartX = e.changedTouches[0].clientX;
    }, { passive: true });

    cubeGallery.addEventListener('touchend', (e) => {
      if (touchStartX === null || !e.changedTouches || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) >= 40) {
        turnCube(dx < 0 ? 1 : -1);
        startAutoCube();
      }
    }, { passive: true });

    cubeGallery.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        turnCube(-1);
        startAutoCube();
      } else if (e.key === 'ArrowRight') {
        turnCube(1);
        startAutoCube();
      }
    });
  }

  if (pointLetterBtn) pointLetterBtn.addEventListener('click', () => openSurprise('letter', pointLetterBtn));
  if (pointLyricsBtn) pointLyricsBtn.addEventListener('click', () => openSurprise('lyrics', pointLyricsBtn));
  if (pointScrapbookBtn) pointScrapbookBtn.addEventListener('click', () => openSurprise('scrapbook', pointScrapbookBtn));
  if (pointWishBtn) pointWishBtn.addEventListener('click', () => openSurprise('wish', pointWishBtn));

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeCardModal);
  if (modalEl) {
    modalEl.addEventListener('click', (event) => {
      if (event.target === modalEl) closeCardModal();
    });
  }
  document.addEventListener('contextmenu', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  });
  document.addEventListener('dragstart', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeCardModal();
    if ((event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 's') {
      if (typeof event.preventDefault === 'function') event.preventDefault();
    }
  });

  window.BirthdayCardApp = {
    cardData,
    openEnvelope,
    openCardBox,
    turnCube,
    openSurprise,
    closeCardModal
  };
})();
