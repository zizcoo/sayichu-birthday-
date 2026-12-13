const { escapeHtml, safeJsonForScript } = require('./validation');

function mediaUrl(cardId, fileId) {
  return `/api/media?card=${encodeURIComponent(cardId)}&file=${encodeURIComponent(fileId)}`;
}

function mapPhotoEntry(cardId, recipientName, entry, index, label) {
  if (!entry || !entry.fileId) return null;
  const caption = typeof entry.caption === 'string' ? entry.caption : '';
  return {
    id: entry.fileId,
    url: mediaUrl(cardId, entry.fileId),
    caption,
    alt: caption || `${label} ${index + 1} for ${recipientName}`
  };
}

function normalizeSongClient(cardId, slot, fallbackPreset) {
  if (!slot || typeof slot !== 'object') {
    return { mode: 'builtin', preset: fallbackPreset, url: null };
  }
  const mode = slot.mode === 'custom' && slot.fileId ? 'custom' : 'builtin';
  return {
    mode,
    preset: slot.preset || fallbackPreset,
    url: mode === 'custom' ? mediaUrl(cardId, slot.fileId) : null
  };
}

function renderScrollPhotoItems(photos, dotDate) {
  const colors = ['rgb-glow-pink', 'rgb-glow-blue', 'rgb-glow-orange', 'rgb-glow-violet'];
  return photos
    .map((photo, idx) => {
      const sideClass = idx % 2 === 0 ? 'scroll-from-left' : 'scroll-from-right';
      const glowClass = colors[idx % colors.length];
      const frameNum = String(idx + 1).padStart(2, '0');
      const captionHtml = photo.caption
        ? `<figcaption class="scroll-photo-caption">${escapeHtml(photo.caption)}</figcaption>`
        : '';
      const loadAttr = idx < 2 ? 'eager' : 'lazy';
      return `
          <article class="scroll-photo-item ${sideClass} ${glowClass}">
            <div class="scroll-balloon-tag" data-balloon-idx="${idx % 4}" aria-hidden="true"></div>
            <figure class="camera-photo-card scroll-cam-card">
              <div class="cam-card-hud" aria-hidden="true">
                <span class="cam-rec"><span class="cam-rec-dot"></span>REC &middot; ${frameNum}</span>
                <span class="cam-card-date">ISO 400 &middot; ${dotDate}</span>
              </div>
              <div class="cam-card-viewport">
                <span class="cam-corner cam-tl" aria-hidden="true"></span>
                <span class="cam-corner cam-tr" aria-hidden="true"></span>
                <span class="cam-corner cam-bl" aria-hidden="true"></span>
                <span class="cam-corner cam-br" aria-hidden="true"></span>
                <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt)}" loading="${loadAttr}" decoding="async" draggable="false" />
              </div>
              ${captionHtml}
            </figure>
          </article>`;
    })
    .join('\n');
}

/**
 * Renders an instant-ready, vibrant RGB-Light 3D Cube + Scroll-Down Photo Story Birthday Card.
 * @param {Record<string, unknown>} card
 * @returns {string}
 */
function renderCardHtml(card) {
  const safeName = escapeHtml(card.recipientName || 'Htet Su Yi (Sayichu)');
  const rawDate = String(card.date || '2026-12-16');
  const safeDate = escapeHtml(rawDate);
  const dotDate = escapeHtml(rawDate.replace(/-/g, '.'));
  const theme = card.theme || 'neon-rgb';

  const rawCube = Array.isArray(card.cubePhotos) && card.cubePhotos.length > 0
    ? card.cubePhotos
    : (card.selectedPhotoIds || []).map((fileId) => ({ fileId, caption: '' }));

  const cubePhotos = rawCube
    .map((entry, idx) => mapPhotoEntry(card.cardId, card.recipientName, entry, idx, 'Photo'))
    .filter(Boolean);

  const rawScrapbook = Array.isArray(card.scrapbookPhotos) && card.scrapbookPhotos.length > 0
    ? card.scrapbookPhotos
    : rawCube;
  const scrapbookPhotos = rawScrapbook
    .map((entry, idx) => mapPhotoEntry(card.cardId, card.recipientName, entry, idx, 'Memory'))
    .filter(Boolean);

  const fallbackFirst = cubePhotos[0] || { id: '', url: '', caption: '', alt: 'Birthday photo' };
  const letterPhoto = mapPhotoEntry(card.cardId, card.recipientName, card.letterPhoto, 0, 'Letter photo') || fallbackFirst;
  const lyricsPhoto = mapPhotoEntry(card.cardId, card.recipientName, card.lyricsPhoto, 0, 'Memory photo') || fallbackFirst;
  const wishPhoto = mapPhotoEntry(card.cardId, card.recipientName, card.wishPhoto, 0, 'Birthday wish photo') || fallbackFirst;

  const rawMemoryList = Array.isArray(card.memoryPhotos) && card.memoryPhotos.length > 0
    ? card.memoryPhotos
    : (card.lyricsPhoto ? [card.lyricsPhoto] : rawCube);
  const memoryPhotos = rawMemoryList
    .map((entry, idx) => mapPhotoEntry(card.cardId, card.recipientName, entry, idx, 'Memory photo'))
    .filter(Boolean);

  const seenScrollIds = new Set();
  const scrollStreamPhotos = [];
  cubePhotos.concat(scrapbookPhotos).forEach((p) => {
    if (scrollStreamPhotos.length < 10 && (!seenScrollIds.has(p.id) || cubePhotos.length <= 2)) {
      seenScrollIds.add(p.id);
      scrollStreamPhotos.push(p);
    }
  });

  const facePhoto = (i) => cubePhotos[i % cubePhotos.length] || fallbackFirst;

  const labels = Object.assign(
    { letter: 'Letter', lyrics: 'Memory & Photo', scrapbook: 'Memories', wish: 'Birthday Wish' },
    card.buttonLabels || {}
  );
  if (labels.lyrics === 'Song & Lyrics') labels.lyrics = 'Memory & Photo';

  const rawStickerIds = Array.isArray(card.customStickerIds) ? card.customStickerIds.slice() : [];
  if (card.customGifId && !rawStickerIds.includes(card.customGifId)) rawStickerIds.push(card.customGifId);
  const customStickerUrls = rawStickerIds.map((id) => mediaUrl(card.cardId, id));
  const customStickers = rawStickerIds.map((id) => {
    const info = (card.assets && card.assets[id]) || {};
    const mime = info.mimeType || 'image/png';
    const type = mime.startsWith('video/')
      ? 'video'
      : mime === 'application/x-lottie+json'
        ? 'lottie'
        : 'image';
    return { id, url: mediaUrl(card.cardId, id), mimeType: mime, type };
  });

  const rawSongs = card.songs || {};
  const legacyBg = !card.songs && card.songMode === 'custom' && card.customAudioId
    ? { mode: 'custom', preset: 'musicbox', fileId: card.customAudioId }
    : rawSongs.bg;

  const songs = {
    bg: normalizeSongClient(card.cardId, legacyBg, 'musicbox'),
    letter: normalizeSongClient(card.cardId, rawSongs.letter, 'tender'),
    lyrics: normalizeSongClient(card.cardId, rawSongs.lyrics, 'musicbox')
  };

  const clientPayload = {
    cardId: card.cardId,
    recipientName: card.recipientName,
    date: rawDate,
    theme,
    buttonLabels: labels,
    message: card.message,
    wishMessage: card.wishMessage,
    lyrics: card.lyrics,
    stickerIds: Array.isArray(card.stickerIds) ? card.stickerIds : ['balloon', 'sparkles', 'cake', 'heart'],
    customStickerUrls,
    customStickers,
    songs,
    cubePhotos,
    scrapbookPhotos,
    memoryPhotos,
    letterPhoto,
    lyricsPhoto,
    wishPhoto,
    photos: cubePhotos
  };

  const preloadUrls = Array.from(new Set(cubePhotos.slice(0, 4).map((p) => p.url).filter(Boolean)));
  const preloadLinks = preloadUrls
    .map((u) => `  <link rel="preload" as="image" href="${escapeHtml(u)}" />`)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>Happy Birthday, ${safeName}</title>
  <link rel="stylesheet" href="/card.css" />
${preloadLinks}
</head>
<body class="card-body" data-theme="${escapeHtml(theme)}">
  <canvas id="confetti-canvas" class="confetti-layer" aria-hidden="true"></canvas>
  <div id="ambient-floats" class="ambient-floats" aria-hidden="true"></div>
  <aside id="side-wing-left" class="side-wing side-wing-left" aria-hidden="true"></aside>
  <aside id="side-wing-right" class="side-wing side-wing-right" aria-hidden="true"></aside>

  <button type="button" id="music-orb-btn" class="music-orb" aria-label="Toggle music" aria-pressed="false" hidden>
    <span class="vinyl-disc" id="vinyl-disc" aria-hidden="true">
      <span class="vinyl-core"></span>
    </span>
    <span class="eq-bars" id="eq-bars" aria-hidden="true">
      <span></span><span></span><span></span><span></span>
    </span>
  </button>

  <main class="card-viewport">
    <section id="stage-envelope" class="stage-panel is-active" aria-label="Birthday envelope">
      <h1 class="sr-only">Birthday Card for ${safeName}</h1>
      <div class="envelope-wrap">
        <button type="button" id="envelope-btn" class="envelope-card" aria-label="Open birthday card for ${safeName}">
          <span class="envelope-flap" aria-hidden="true"></span>
          <span class="envelope-pocket" aria-hidden="true"></span>
          <span class="envelope-seal" aria-hidden="true">&#10022;</span>
          <span class="envelope-letter-preview">
            <span class="date-pill">${safeDate}</span>
            <strong class="envelope-to">For ${safeName}</strong>
            <span class="tap-hint">Open</span>
          </span>
        </button>
      </div>
    </section>

    <section id="stage-box" class="stage-panel" aria-label="Birthday card cover" hidden>
      <div class="rgb-box-frame">
        <div class="rgb-box-inner">
          <div class="box-stickers" id="box-stickers" aria-hidden="true"></div>
          <span class="date-pill">${safeDate}</span>
          <h1 class="display-title">Happy Birthday, ${safeName}</h1>
          <button type="button" id="open-box-btn" class="btn-rgb-primary">Open</button>
        </div>
      </div>
    </section>

    <section id="stage-interior" class="stage-panel stage-wide" aria-label="Birthday card" hidden>
      <div class="rgb-board-shell">
        <div class="scrapbook-board">
          <div id="card-balloons" class="card-balloon-bouquet" aria-hidden="true"></div>

          <header class="scrapbook-header">
            <span class="date-pill">${safeDate}</span>
            <h1 id="interior-heading" class="interior-heading" tabindex="-1">Happy Birthday, ${safeName}</h1>
            <div class="sticker-strip" id="interior-stickers" aria-hidden="true"></div>
          </header>

          <section class="cube-showcase" aria-label="3D photo gallery">
            <div class="camera-frame">
              <div class="camera-hud-top" aria-hidden="true">
                <span class="cam-rec"><span class="cam-rec-dot"></span>REC</span>
                <span class="cam-meta">ISO 400 &middot; F/2.8</span>
                <span class="cam-battery"><span></span></span>
              </div>

              <div class="camera-viewport">
                <span class="cam-corner cam-tl" aria-hidden="true"></span>
                <span class="cam-corner cam-tr" aria-hidden="true"></span>
                <span class="cam-corner cam-bl" aria-hidden="true"></span>
                <span class="cam-corner cam-br" aria-hidden="true"></span>

                <div id="cube-gallery" class="cube-scene" tabindex="0" role="region" aria-roledescription="3D photo cube carousel" aria-label="3D rotating birthday photos, swipe or use arrow keys">
                  <div id="cube-rotor" class="cube-rotor">
                    <div class="cube-face cube-face-0"><img id="cube-img-0" src="${escapeHtml(facePhoto(0).url)}" alt="${escapeHtml(facePhoto(0).alt)}" decoding="async" fetchpriority="high" draggable="false" /></div>
                    <div class="cube-face cube-face-1"><img id="cube-img-1" src="${escapeHtml(facePhoto(1).url)}" alt="${escapeHtml(facePhoto(1).alt)}" decoding="async" draggable="false" /></div>
                    <div class="cube-face cube-face-2"><img id="cube-img-2" src="${escapeHtml(facePhoto(2).url)}" alt="${escapeHtml(facePhoto(2).alt)}" decoding="async" draggable="false" /></div>
                    <div class="cube-face cube-face-3"><img id="cube-img-3" src="${escapeHtml(facePhoto(3).url)}" alt="${escapeHtml(facePhoto(3).alt)}" decoding="async" draggable="false" /></div>
                  </div>
                  <svg class="progress-ring" viewBox="0 0 44 44" aria-hidden="true">
                    <circle class="ring-track" cx="22" cy="22" r="18"></circle>
                    <circle id="ring-progress" class="ring-fill" cx="22" cy="22" r="18"></circle>
                  </svg>
                </div>
              </div>

              <div class="camera-hud-bottom">
                <span id="cube-caption" class="cam-caption">${escapeHtml(facePhoto(0).caption || '')}</span>
                <span class="cam-timestamp" aria-hidden="true">${dotDate}</span>
              </div>

              <div class="gallery-controls">
                <button type="button" id="prev-slide-btn" class="btn-circle" aria-label="Previous photo">&#8592;</button>
                <button type="button" id="autoplay-toggle-btn" class="btn-pill-subtle" aria-pressed="true">Pause</button>
                <span id="slide-counter" class="slide-counter" aria-live="polite">1 / ${cubePhotos.length}</span>
                <button type="button" id="next-slide-btn" class="btn-circle" aria-label="Next photo">&#8594;</button>
              </div>
            </div>

            <div class="scroll-down-cue" aria-hidden="true">
              <span class="scroll-chevron">&#8595;</span>
            </div>
          </section>

          <section id="scroll-photo-stream" class="scroll-photo-stream" aria-label="Birthday photo stream">
            ${renderScrollPhotoItems(scrollStreamPhotos, dotDate)}
          </section>

          <section class="surprise-points-section" aria-label="Card sections">
            <div class="surprise-points-grid">
              <button type="button" id="point-letter-btn" class="point-card point-rgb-pink">
                <span class="point-icon" aria-hidden="true">&#9993;</span>
                <strong class="point-title">${escapeHtml(labels.letter)}</strong>
              </button>

              <button type="button" id="point-lyrics-btn" class="point-card point-rgb-blue">
                <span class="point-icon" aria-hidden="true">&#10024;</span>
                <strong class="point-title">${escapeHtml(labels.lyrics)}</strong>
              </button>

              <button type="button" id="point-scrapbook-btn" class="point-card point-rgb-orange">
                <span class="point-icon" aria-hidden="true">&#9635;</span>
                <strong class="point-title">${escapeHtml(labels.scrapbook)}</strong>
              </button>

              <button type="button" id="point-wish-btn" class="point-card point-rgb-violet">
                <span class="point-icon" aria-hidden="true">&#127874;</span>
                <strong class="point-title">${escapeHtml(labels.wish)}</strong>
              </button>
            </div>
          </section>
        </div>
      </div>
    </section>
  </main>

  <div id="card-modal" class="card-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="card-modal-title" hidden>
    <div class="card-modal-box">
      <div class="card-modal-head">
        <h2 id="card-modal-title">Birthday</h2>
        <button type="button" id="card-modal-close" class="modal-x" aria-label="Close">&times;</button>
      </div>
      <div id="card-modal-content" class="card-modal-content"></div>
    </div>
  </div>

  <script id="card-data" type="application/json">${safeJsonForScript(clientPayload)}</script>
  <script src="/stickers.js"></script>
  <script src="/confetti.js"></script>
  <script src="/audio.js"></script>
  <script src="/surprises.js"></script>
  <script src="/card.js"></script>
</body>
</html>`;
}

function renderNotFoundHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>Birthday Card Not Found</title>
  <link rel="stylesheet" href="/card.css" />
</head>
<body class="card-body" data-theme="neon-rgb">
  <main class="card-viewport">
    <div class="rgb-box-frame">
      <div class="rgb-box-inner">
        <h1 class="display-title">Card Not Found</h1>
        <p class="box-subtitle">This birthday card link is invalid or unavailable.</p>
      </div>
    </div>
  </main>
</body>
</html>`;
}

function renderExpiredHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>Birthday Card Link Expired</title>
  <link rel="stylesheet" href="/card.css" />
</head>
<body class="card-body" data-theme="neon-rgb">
  <main class="card-viewport">
    <div class="rgb-box-frame">
      <div class="rgb-box-inner">
        <h1 class="display-title">Card Link Expired</h1>
        <p class="box-subtitle">This birthday card link was valid for 1 month and has now expired.</p>
      </div>
    </div>
  </main>
</body>
</html>`;
}

module.exports = {
  renderCardHtml,
  renderExpiredHtml,
  renderNotFoundHtml
};
