(function () {
  function glossyBalloonSvg(mainColor, darkColor, width) {
    const h = Math.round(width * 1.42);
    return `<svg viewBox="0 0 56 80" width="${width}" height="${h}" aria-hidden="true">
      <ellipse cx="28" cy="26" rx="20" ry="24" fill="${mainColor}" />
      <ellipse cx="32" cy="30" rx="16" ry="20" fill="${darkColor}" fill-opacity="0.28" />
      <ellipse cx="20" cy="17" rx="5.5" ry="9" transform="rotate(-22 20 17)" fill="#ffffff" fill-opacity="0.55" />
      <polygon points="25,49 31,49 33,54 23,54" fill="${darkColor}" />
      <path d="M28 54 C22 62, 34 68, 26 78" stroke="rgba(15,23,42,0.45)" stroke-width="1.8" fill="none" stroke-linecap="round" />
    </svg>`;
  }

  const RGB_BALLOONS = [
    { main: '#ff3b7f', dark: '#be185d' },
    { main: '#38bdf8', dark: '#1d4ed8' },
    { main: '#fb923c', dark: '#c2410c' },
    { main: '#a855f7', dark: '#6d28d9' },
    { main: '#f43f5e', dark: '#9f1239' },
    { main: '#22d3ee', dark: '#0369a1' }
  ];

  const STICKER_SVGS = {
    balloon: glossyBalloonSvg('#ff3b7f', '#be185d', 36),
    cake: '<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><rect x="10" y="24" width="28" height="16" rx="4" fill="#fbcfe8" stroke="#ec4899" stroke-width="2"/><path d="M10 28c4 3 7-3 11 0s7-3 11 0 4-1 6-1v-3H10z" fill="#38bdf8"/><rect x="22" y="13" width="4" height="11" rx="1.5" fill="#fbbf24"/><path d="M24 6c3 3 3 6 0 7-3-1-3-4 0-7z" fill="#f97316"/></svg>',
    sparkles: '<svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true"><path d="M24 6l3.5 11.5L39 21l-11.5 3.5L24 36l-3.5-11.5L9 21l11.5-3.5z" fill="#38bdf8"/><path d="M38 8l1.6 4.4L44 14l-4.4 1.6L38 20l-1.6-4.4L32 14l4.4-1.6z" fill="#f43f5e"/></svg>',
    heart: '<svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true"><path d="M24 40s-14-8.8-14-19a8.5 8.5 0 0 1 14-6.4A8.5 8.5 0 0 1 38 21c0 10.2-14 19-14 19z" fill="#f43f5e"/></svg>',
    party: '<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><path d="M10 38l8-20 12 12z" fill="#fb923c" stroke="#ea580c" stroke-width="2"/><circle cx="30" cy="14" r="3" fill="#38bdf8"/><circle cx="38" cy="20" r="2.5" fill="#ec4899"/><circle cx="24" cy="10" r="2.5" fill="#fbbf24"/></svg>',
    bear: '<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><circle cx="14" cy="15" r="5" fill="#f59e0b"/><circle cx="34" cy="15" r="5" fill="#f59e0b"/><circle cx="24" cy="26" r="13" fill="#fbbf24"/><circle cx="19" cy="24" r="2" fill="#0f172a"/><circle cx="29" cy="24" r="2" fill="#0f172a"/><ellipse cx="24" cy="29" rx="4" ry="3" fill="#fef3c7"/><circle cx="24" cy="28" r="1.5" fill="#0f172a"/></svg>'
  };

  const LOTTIE_CDN_URL = 'https://cdnjs.cloudflare.com/ajax/libs/bodymovin/5.12.2/lottie_light.min.js';
  let lottieLoadPromise = null;

  function ensureLottiePlayer() {
    if (window.lottie && typeof window.lottie.loadAnimation === 'function') {
      return Promise.resolve(window.lottie);
    }
    if (lottieLoadPromise) return lottieLoadPromise;
    if (!document || typeof document.createElement !== 'function' || !document.head) {
      return Promise.resolve(null);
    }
    lottieLoadPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = LOTTIE_CDN_URL;
      script.async = true;
      script.onload = () => resolve(window.lottie || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
    return lottieLoadPromise;
  }

  function mountLottieSticker(container, url) {
    if (!container || !url || typeof fetch !== 'function') return;
    Promise.all([
      ensureLottiePlayer(),
      fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    ]).then(([lottieLib, animationData]) => {
      if (lottieLib && animationData) {
        container.textContent = '';
        lottieLib.loadAnimation({
          container,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData
        });
      } else {
        container.innerHTML = STICKER_SVGS.sparkles;
      }
    });
  }

  function normalizeCustomStickers(customStickers) {
    if (!customStickers) return [];
    const list = Array.isArray(customStickers) ? customStickers : [customStickers];
    return list
      .map((entry) => {
        if (typeof entry === 'string' && entry) {
          return { url: entry, type: 'image' };
        }
        if (entry && typeof entry === 'object' && entry.url) {
          return { url: entry.url, type: entry.type || 'image' };
        }
        return null;
      })
      .filter(Boolean);
  }

  function createCustomStickerNode(item, className) {
    if (item.type === 'video') {
      const vid = document.createElement('video');
      vid.className = className;
      vid.src = item.url;
      vid.autoplay = true;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      vid.setAttribute('autoplay', '');
      vid.setAttribute('loop', '');
      vid.setAttribute('muted', '');
      vid.setAttribute('playsinline', '');
      if (typeof vid.play === 'function') {
        Promise.resolve(vid.play()).catch(() => {});
      }
      return vid;
    }
    if (item.type === 'lottie') {
      const box = document.createElement('span');
      box.className = `${className} lottie-sticker-box`;
      mountLottieSticker(box, item.url);
      return box;
    }
    const img = document.createElement('img');
    img.className = className;
    img.decoding = 'async';
    img.src = item.url;
    img.alt = 'Birthday sticker';
    return img;
  }

  function renderStickers(container, stickerIds, customStickers) {
    if (!container) return;
    container.textContent = '';

    (stickerIds || ['balloon', 'sparkles', 'cake']).forEach((id, index) => {
      if (!Object.prototype.hasOwnProperty.call(STICKER_SVGS, id)) return;
      const badge = document.createElement('span');
      badge.className = 'cute-sticker';
      badge.style.setProperty('animation-delay', `${index * 0.22}s`);
      badge.innerHTML = STICKER_SVGS[id];
      container.appendChild(badge);
    });

    normalizeCustomStickers(customStickers).forEach((item) => {
      container.appendChild(createCustomStickerNode(item, 'custom-gif-sticker'));
    });
  }

  /**
   * Floats 10 vivid glossy 3D RGB balloons up both edges of the viewport continuously.
   */
  function renderEdgeFloats(container) {
    if (!container) return;
    container.textContent = '';
    const placements = [
      { pos: 'left: 2%;', idx: 0, size: 48, delay: '0s', dur: '11s' },
      { pos: 'left: 6%;', idx: 1, size: 42, delay: '2.5s', dur: '13s' },
      { pos: 'left: 10%;', idx: 2, size: 46, delay: '5.2s', dur: '12s' },
      { pos: 'left: 4%;', idx: 3, size: 40, delay: '7.8s', dur: '14s' },
      { pos: 'left: 8%;', idx: 5, size: 44, delay: '9.6s', dur: '12.5s' },
      { pos: 'right: 2%;', idx: 4, size: 48, delay: '1.1s', dur: '11.5s' },
      { pos: 'right: 6%;', idx: 2, size: 42, delay: '3.6s', dur: '13.5s' },
      { pos: 'right: 10%;', idx: 1, size: 46, delay: '6.2s', dur: '12s' },
      { pos: 'right: 4%;', idx: 0, size: 40, delay: '8.4s', dur: '14s' },
      { pos: 'right: 8%;', idx: 3, size: 44, delay: '10.2s', dur: '12.5s' }
    ];

    const isMobile = typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth <= 720;
    const activePlacements = isMobile
      ? [placements[0], placements[2], placements[5], placements[7]]
      : placements.slice(0, 8);

    activePlacements.forEach((p) => {
      const color = RGB_BALLOONS[p.idx % RGB_BALLOONS.length];
      const el = document.createElement('span');
      el.className = 'float-edge-item balloon-float';
      el.setAttribute('style', `${p.pos} animation-delay: ${p.delay}; animation-duration: ${p.dur};`);
      el.innerHTML = glossyBalloonSvg(color.main, color.dark, p.size);
      container.appendChild(el);
    });
  }

  /**
   * Renders visible swaying 3D RGB balloon bouquets on the card corners & scroll photo items.
   */
  function renderBalloonCluster(container, scrollTags) {
    if (container) {
      container.textContent = '';
      const leftGroup = document.createElement('div');
      leftGroup.className = 'bouquet-group bouquet-left';
      [0, 1, 2].forEach((i) => {
        const b = document.createElement('span');
        b.className = `bouquet-balloon b-tilt-${i}`;
        b.innerHTML = glossyBalloonSvg(RGB_BALLOONS[i].main, RGB_BALLOONS[i].dark, 44 - i * 3);
        leftGroup.appendChild(b);
      });

      const rightGroup = document.createElement('div');
      rightGroup.className = 'bouquet-group bouquet-right';
      [3, 4, 5].forEach((i, k) => {
        const b = document.createElement('span');
        b.className = `bouquet-balloon b-tilt-${k}`;
        b.innerHTML = glossyBalloonSvg(RGB_BALLOONS[i].main, RGB_BALLOONS[i].dark, 44 - k * 3);
        rightGroup.appendChild(b);
      });

      container.appendChild(leftGroup);
      container.appendChild(rightGroup);
    }

    (scrollTags || []).forEach((tagEl, idx) => {
      const c = RGB_BALLOONS[idx % RGB_BALLOONS.length];
      tagEl.innerHTML = glossyBalloonSvg(c.main, c.dark, 38);
    });
  }

  function makeWingToken(labelText, svgHtml, accentClass) {
    const card = document.createElement('div');
    card.className = `wing-glass-card ${accentClass || ''}`.trim();
    if (svgHtml) {
      const icon = document.createElement('span');
      icon.className = 'wing-icon';
      icon.innerHTML = svgHtml;
      card.appendChild(icon);
    }
    if (labelText) {
      const txt = document.createElement('span');
      txt.className = 'wing-label';
      txt.textContent = labelText;
      card.appendChild(txt);
    }
    return card;
  }

  function renderSideWings(leftEl, rightEl, cardData) {
    const rawDate = String((cardData && cardData.date) || '2026-12-16');
    const parts = rawDate.split('-');
    const yearStr = parts[0] || '2026';
    const monthDay = parts.length >= 3 ? `${parts[1]} · ${parts[2]}` : '12 · 16';
    const customItems = normalizeCustomStickers(
      (cardData && (cardData.customStickers || cardData.customStickerUrls)) || []
    );

    if (leftEl) {
      leftEl.textContent = '';
      leftEl.appendChild(makeWingToken(monthDay, glossyBalloonSvg('#ff3b7f', '#be185d', 42), 'wing-pink'));
      if (customItems[0]) {
        const wrap = document.createElement('div');
        wrap.className = 'wing-glass-card wing-sticker-frame wing-blue';
        wrap.appendChild(createCustomStickerNode(customItems[0], 'wing-media-node'));
        leftEl.appendChild(wrap);
      } else {
        leftEl.appendChild(makeWingToken('HBD', glossyBalloonSvg('#38bdf8', '#1d4ed8', 40), 'wing-blue'));
      }
    }

    if (rightEl) {
      rightEl.textContent = '';
      rightEl.appendChild(makeWingToken(yearStr, glossyBalloonSvg('#fb923c', '#c2410c', 42), 'wing-orange'));
      const rightCustom = customItems[1] || customItems[0];
      if (rightCustom) {
        const wrap = document.createElement('div');
        wrap.className = 'wing-glass-card wing-sticker-frame wing-violet';
        wrap.appendChild(createCustomStickerNode(rightCustom, 'wing-media-node'));
        rightEl.appendChild(wrap);
      } else {
        rightEl.appendChild(makeWingToken('PARTY', glossyBalloonSvg('#a855f7', '#6d28d9', 40), 'wing-violet'));
      }
    }
  }

  window.CardStickers = { renderStickers, renderEdgeFloats, renderBalloonCluster, renderSideWings };
})();
