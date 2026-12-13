(function () {
  const SLIDE_INTERVAL_MS = 2500;

  const dataEl = document.getElementById('card-data');
  const cardData = dataEl ? JSON.parse(dataEl.textContent) : null;
  if (!cardData) return;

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
  let userMutedSong = false;

  if (window.CardStickers) {
    window.CardStickers.renderStickers(
      document.getElementById('box-stickers'),
      cardData.stickerIds,
      cardData.customGifUrl
    );
    window.CardStickers.renderStickers(
      document.getElementById('interior-stickers'),
      cardData.stickerIds,
      cardData.customGifUrl
    );
    window.CardStickers.renderEdgeFloats(document.getElementById('ambient-floats'));
  }

  const player = window.CardAudio
    ? window.CardAudio.createBirthdayPlayer({
        songMode: cardData.songMode,
        customAudioUrl: cardData.customAudioUrl,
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
      else li.attrs && delete li.attrs['aria-current'];
    });
  }

  function resetProgressRing() {
    if (!ringProgress) return;
    ringProgress.classList.remove('is-running');
    void ringProgress.getBoundingClientRect();
    if (autoPlayEnabled && (cardData.photos || []).length > 1) {
      ringProgress.classList.add('is-running');
    }
  }

  /**
   * Rotates the 4-face 3D cube by delta * 90deg and assigns the incoming photo seamlessly.
   */
  function turnCube(delta) {
    const photos = cardData.photos || [];
    if (photos.length === 0) return;

    cubeStep += delta;
    photoIndex = ((photoIndex + delta) % photos.length + photos.length) % photos.length;
    const faceIdx = ((cubeStep % 4) + 4) % 4;
    const nextPhoto = photos[photoIndex];

    if (cubeImgs[faceIdx]) {
      cubeImgs[faceIdx].src = nextPhoto.url;
      cubeImgs[faceIdx].alt = nextPhoto.alt;
    }
    if (cubeRotor) {
      cubeRotor.style.setProperty('--cube-angle', `${-cubeStep * 90}deg`);
      cubeRotor.dataset.step = String(cubeStep);
    }
    if (slideCounter) {
      slideCounter.textContent = `${photoIndex + 1} / ${photos.length}`;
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
    if (!autoPlayEnabled || (cardData.photos || []).length <= 1) return;
    resetProgressRing();
    slideTimer = setInterval(() => turnCube(1), SLIDE_INTERVAL_MS);
  }

  function openEnvelope() {
    if (!envelopeBtn || envelopeBtn.classList.contains('is-opening')) return;
    envelopeBtn.classList.add('is-opening');

    // Auto-start birthday song immediately on tap gesture & show subtle floating vinyl orb
    if (musicOrbBtn) musicOrbBtn.hidden = false;
    if (player && !userMutedSong) player.start();
    if (window.CardConfetti) window.CardConfetti.burst({ count: 60, originY: 0.48 });

    const reducedMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      stageEnvelope.hidden = true;
      stageBox.hidden = false;
      if (openBoxBtn) openBoxBtn.focus();
    }, reducedMotion ? 80 : 1200);
  }

  function openCardBox() {
    if (player && !userMutedSong) player.start();
    if (window.CardConfetti) window.CardConfetti.burst({ count: 85, originY: 0.42 });
    stageBox.hidden = true;
    stageInterior.hidden = false;
    startAutoCube();
    if (interiorHeading) interiorHeading.focus();
  }

  function currentFeaturedPhoto() {
    const photos = cardData.photos || [];
    return photos[photoIndex] || photos[0] || null;
  }

  function openSurprise(mode, triggerEl) {
    if (!modalEl || !modalTitleEl || !modalContentEl || !window.CardSurprises) return;
    modalMode = mode;
    lastTriggerEl = triggerEl || null;
    if (player && !userMutedSong) player.start();

    const photo = currentFeaturedPhoto();
    if (mode === 'letter') {
      modalTitleEl.textContent = `A Letter For ${cardData.recipientName}`;
      window.CardSurprises.renderLetterSurprise(modalContentEl, cardData, photo);
    } else if (mode === 'lyrics') {
      modalTitleEl.textContent = 'Our Melody & Glowing Words';
      window.CardSurprises.renderLyricsSurprise(
        modalContentEl,
        cardData,
        photo,
        activeLyricIndex,
        player ? player.isPlaying() : false
      );
    } else if (mode === 'scrapbook') {
      modalTitleEl.textContent = 'Our Polaroid Memory Scrapbook';
      window.CardSurprises.renderScrapbookSurprise(modalContentEl, cardData);
    } else if (mode === 'wish') {
      modalTitleEl.textContent = 'Make Your Birthday Wish';
      window.CardSurprises.renderWishCakeSurprise(modalContentEl, cardData, photo, () => {
        if (window.CardConfetti) window.CardConfetti.burst({ count: 75, originY: 0.55 });
      });
    }

    modalEl.hidden = false;
    if (cardViewport) cardViewport.inert = true;
    if (modalCloseBtn) modalCloseBtn.focus();
  }

  function closeCardModal() {
    if (!modalEl || modalEl.hidden) return;
    if (window.CardSurprises) window.CardSurprises.clearLetterTimers();
    modalEl.hidden = true;
    modalMode = '';
    if (cardViewport) cardViewport.inert = false;
    if (lastTriggerEl) lastTriggerEl.focus();
  }

  if (envelopeBtn) envelopeBtn.addEventListener('click', openEnvelope);
  if (openBoxBtn) openBoxBtn.addEventListener('click', openCardBox);

  if (musicOrbBtn && player) {
    musicOrbBtn.addEventListener('click', () => {
      player.toggle();
      userMutedSong = !player.isPlaying();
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
      autoplayToggleBtn.textContent = autoPlayEnabled ? 'Hold Cube' : 'Spin Cube';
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
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeCardModal();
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
