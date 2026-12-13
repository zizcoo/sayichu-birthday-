const { escapeHtml, safeJsonForScript } = require('./validation');

function mediaUrl(cardId, fileId) {
  return `/api/media?card=${encodeURIComponent(cardId)}&file=${encodeURIComponent(fileId)}`;
}

/**
 * Renders an instant-ready, zero-loading-screen Romantic 3D Cube Birthday Card HTML document.
 * @param {Record<string, unknown>} card
 * @returns {string}
 */
function renderCardHtml(card) {
  const safeName = escapeHtml(card.recipientName);
  const safeDate = escapeHtml(card.date);
  const photos = (card.selectedPhotoIds || []).map((fileId, idx) => ({
    id: fileId,
    url: mediaUrl(card.cardId, fileId),
    alt: `Friendship memory ${idx + 1} for ${card.recipientName}`
  }));

  const facePhoto = (i) => photos[i % photos.length] || { url: '', alt: 'Memory photo' };

  const clientPayload = {
    cardId: card.cardId,
    recipientName: card.recipientName,
    date: card.date,
    message: card.message,
    wishMessage: card.wishMessage,
    lyrics: card.lyrics,
    stickerIds: card.stickerIds || ['heart', 'sparkles', 'cake'],
    customGifUrl: card.customGifId ? mediaUrl(card.cardId, card.customGifId) : null,
    songMode: card.songMode || 'builtin',
    customAudioUrl: card.customAudioId ? mediaUrl(card.cardId, card.customAudioId) : null,
    photos
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>Happy Birthday, ${safeName}!</title>
  <link rel="stylesheet" href="/card.css" />
</head>
<body class="card-body">
  <canvas id="confetti-canvas" class="confetti-layer" aria-hidden="true"></canvas>
  <div id="ambient-floats" class="ambient-floats" aria-hidden="true"></div>

  <!-- Subtle Floating Ambient Vinyl & Equalizer Orb (No "Play/Pause Song" Text Button) -->
  <button type="button" id="music-orb-btn" class="music-orb" aria-label="Toggle birthday melody" aria-pressed="false" hidden>
    <span class="vinyl-disc" id="vinyl-disc" aria-hidden="true">
      <span class="vinyl-core"></span>
    </span>
    <span class="eq-bars" id="eq-bars" aria-hidden="true">
      <span></span><span></span><span></span><span></span>
    </span>
  </button>

  <main class="card-viewport">
    <!-- Stage 1: Instant Closed Romantic Friendship Envelope -->
    <section id="stage-envelope" class="stage-panel is-active" aria-label="Birthday envelope">
      <h1 class="sr-only">Birthday Card Envelope for ${safeName}</h1>
      <div class="envelope-wrap">
        <button type="button" id="envelope-btn" class="envelope-card" aria-label="Open birthday envelope for ${safeName}">
          <span class="envelope-flap" aria-hidden="true"></span>
          <span class="envelope-pocket" aria-hidden="true"></span>
          <span class="envelope-seal" aria-hidden="true">&#10084;</span>
          <span class="envelope-letter-preview">
            <span class="date-pill">${safeDate}</span>
            <strong class="envelope-to">For ${safeName}</strong>
            <span class="tap-hint">Tap to open your love &amp; friendship surprise</span>
          </span>
        </button>
      </div>
    </section>

    <!-- Stage 2: Glowing RGB-Blue & Rose-Gold Card Box -->
    <section id="stage-box" class="stage-panel" aria-label="Birthday card box" hidden>
      <div class="rgb-box-frame">
        <div class="rgb-box-inner">
          <div class="box-stickers" id="box-stickers" aria-hidden="true"></div>
          <span class="date-pill">${safeDate}</span>
          <h1 class="display-title">Happy Birthday, ${safeName}!</h1>
          <p class="box-subtitle">Wrapped with our favorite memories, music, and friendship love.</p>
          <button type="button" id="open-box-btn" class="btn-rgb-primary">Unwrap Our Memories</button>
        </div>
      </div>
    </section>

    <!-- Stage 3: Playfully Layered Romantic Friendship Scrapbook Board -->
    <section id="stage-interior" class="stage-panel stage-wide" aria-label="Birthday scrapbook card" hidden>
      <div class="scrapbook-board">
        <span class="washi-tape tape-tl" aria-hidden="true"></span>
        <span class="washi-tape tape-tr" aria-hidden="true"></span>

        <header class="scrapbook-header">
          <span class="date-pill">${safeDate} · Friendship Edition</span>
          <h1 id="interior-heading" class="interior-heading" tabindex="-1">Happy Birthday, ${safeName}</h1>
          <p class="scrapbook-tagline">Spin our 3D memory cube &amp; tap each surprise point below</p>
          <div class="sticker-strip" id="interior-stickers" aria-hidden="true"></div>
        </header>

        <!-- Centerpiece: 3D 4-Sided Turning Photo Cube -->
        <section class="cube-showcase" aria-label="3D rotating memory cube">
          <div class="cube-frame-card">
            <span class="scrapbook-pin" aria-hidden="true">&#10022; Our Memory Cube &#10022;</span>
            <div id="cube-gallery" class="cube-scene" tabindex="0" role="region" aria-roledescription="3D photo cube carousel" aria-label="3D rotating birthday photos, swipe or use arrow keys">
              <div id="cube-rotor" class="cube-rotor">
                <div class="cube-face cube-face-0"><img id="cube-img-0" src="${escapeHtml(facePhoto(0).url)}" alt="${escapeHtml(facePhoto(0).alt)}" /></div>
                <div class="cube-face cube-face-1"><img id="cube-img-1" src="${escapeHtml(facePhoto(1).url)}" alt="${escapeHtml(facePhoto(1).alt)}" /></div>
                <div class="cube-face cube-face-2"><img id="cube-img-2" src="${escapeHtml(facePhoto(2).url)}" alt="${escapeHtml(facePhoto(2).alt)}" /></div>
                <div class="cube-face cube-face-3"><img id="cube-img-3" src="${escapeHtml(facePhoto(3).url)}" alt="${escapeHtml(facePhoto(3).alt)}" /></div>
              </div>
              <svg class="progress-ring" viewBox="0 0 44 44" aria-hidden="true">
                <circle class="ring-track" cx="22" cy="22" r="18"></circle>
                <circle id="ring-progress" class="ring-fill" cx="22" cy="22" r="18"></circle>
              </svg>
            </div>

            <div class="gallery-controls">
              <button type="button" id="prev-slide-btn" class="btn-circle" aria-label="Turn cube left">&#8592;</button>
              <button type="button" id="autoplay-toggle-btn" class="btn-pill-subtle" aria-pressed="true">Hold Cube</button>
              <span id="slide-counter" class="slide-counter" aria-live="polite">1 / ${photos.length}</span>
              <button type="button" id="next-slide-btn" class="btn-circle" aria-label="Turn cube right">&#8594;</button>
            </div>
          </div>
        </section>

        <!-- 4 Crystal-Clear Main-Point Surprise Buttons -->
        <section class="surprise-points-section" aria-label="Four birthday surprises">
          <div class="points-heading-wrap">
            <h2 class="points-heading">Tap Each Surprise Point</h2>
          </div>

          <div class="surprise-points-grid">
            <button type="button" id="point-letter-btn" class="point-card point-tilt-left">
              <span class="point-ribbon">Point 01 · Secret Letter</span>
              <strong class="point-title">Open Your Friendship Letter</strong>
              <span class="point-desc">Photo + Melody + Line-by-Line Animated Letter</span>
            </button>

            <button type="button" id="point-lyrics-btn" class="point-card point-tilt-right">
              <span class="point-ribbon">Point 02 · Song Moment</span>
              <strong class="point-title">Our Melody &amp; Glowing Words</strong>
              <span class="point-desc">Memory Photo + Glowing Rhythm Lyrics</span>
            </button>

            <button type="button" id="point-scrapbook-btn" class="point-card point-tilt-right">
              <span class="point-ribbon">Point 03 · Photo Collage</span>
              <strong class="point-title">Polaroid Memory Scrapbook</strong>
              <span class="point-desc">Playful Taped Polaroid Wall of All ${photos.length} Photos</span>
            </button>

            <button type="button" id="point-wish-btn" class="point-card point-tilt-left point-cake-highlight">
              <span class="point-ribbon">Point 04 · Birthday Cake</span>
              <strong class="point-title">Make Your Birthday Wish</strong>
              <span class="point-desc">Realistic Layered Cake · Blow Candles for a Surprise</span>
            </button>
          </div>
        </section>
      </div>
    </section>
  </main>

  <!-- Rich Scrollable Surprise Dialog (Letter+Photo, Synced Lyrics+Photo, Polaroid Wall, Realistic Cake+Wish) -->
  <div id="card-modal" class="card-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="card-modal-title" hidden>
    <div class="card-modal-box">
      <div class="card-modal-head">
        <h2 id="card-modal-title">Surprise</h2>
        <button type="button" id="card-modal-close" class="modal-x" aria-label="Close surprise">&times;</button>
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
<body class="card-body">
  <main class="card-viewport">
    <div class="rgb-box-frame">
      <div class="rgb-box-inner">
        <h1 class="display-title">Card Not Found</h1>
        <p class="box-subtitle">This birthday card link is invalid or unavailable. Please check the link from your friend.</p>
      </div>
    </div>
  </main>
</body>
</html>`;
}

module.exports = {
  renderCardHtml,
  renderNotFoundHtml
};
