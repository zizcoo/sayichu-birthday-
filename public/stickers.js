(function () {
  const STICKER_SVGS = {
    cake: '<svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true"><rect x="10" y="24" width="28" height="16" rx="4" fill="#fbcfe8" stroke="#ec4899" stroke-width="2"/><path d="M10 28c4 3 7-3 11 0s7-3 11 0 4-1 6-1v-3H10z" fill="#38bdf8"/><rect x="22" y="13" width="4" height="11" rx="1.5" fill="#fbbf24"/><path d="M24 6c3 3 3 6 0 7-3-1-3-4 0-7z" fill="#f97316"/></svg>',
    sparkles: '<svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true"><path d="M24 6l3.5 11.5L39 21l-11.5 3.5L24 36l-3.5-11.5L9 21l11.5-3.5z" fill="#38bdf8"/><path d="M38 8l1.6 4.4L44 14l-4.4 1.6L38 20l-1.6-4.4L32 14l4.4-1.6z" fill="#f472b6"/></svg>',
    heart: '<svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true"><path d="M24 40s-14-8.8-14-19a8.5 8.5 0 0 1 14-6.4A8.5 8.5 0 0 1 38 21c0 10.2-14 19-14 19z" fill="#f43f5e"/></svg>',
    party: '<svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true"><path d="M10 38l8-20 12 12z" fill="#fb923c" stroke="#ea580c" stroke-width="2"/><circle cx="30" cy="14" r="3" fill="#38bdf8"/><circle cx="38" cy="20" r="2.5" fill="#ec4899"/><circle cx="24" cy="10" r="2.5" fill="#fbbf24"/></svg>',
    balloon: '<svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true"><ellipse cx="24" cy="19" rx="11" ry="13" fill="#38bdf8"/><path d="M24 32c-2 5 2 8 0 12" stroke="#64748b" stroke-width="2" fill="none"/></svg>',
    bear: '<svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true"><circle cx="14" cy="15" r="5" fill="#f59e0b"/><circle cx="34" cy="15" r="5" fill="#f59e0b"/><circle cx="24" cy="26" r="13" fill="#fbbf24"/><circle cx="19" cy="24" r="2" fill="#0f172a"/><circle cx="29" cy="24" r="2" fill="#0f172a"/><ellipse cx="24" cy="29" rx="4" ry="3" fill="#fef3c7"/><circle cx="24" cy="28" r="1.5" fill="#0f172a"/></svg>'
  };

  function normalizeCustomUrls(customStickers) {
    if (Array.isArray(customStickers)) return customStickers.filter(Boolean);
    if (typeof customStickers === 'string' && customStickers) return [customStickers];
    return [];
  }

  /**
   * Renders selected built-in stickers and custom uploaded stickers into a container.
   */
  function renderStickers(container, stickerIds, customStickers) {
    if (!container) return;
    container.textContent = '';

    (stickerIds || ['sparkles', 'cake']).forEach((id, index) => {
      if (!Object.prototype.hasOwnProperty.call(STICKER_SVGS, id)) return;
      const badge = document.createElement('span');
      badge.className = 'cute-sticker';
      badge.style.setProperty('animation-delay', `${index * 0.25}s`);
      badge.innerHTML = STICKER_SVGS[id];
      container.appendChild(badge);
    });

    normalizeCustomUrls(customStickers).forEach((url) => {
      const img = document.createElement('img');
      img.className = 'custom-gif-sticker';
      img.src = url;
      img.alt = 'Birthday sticker';
      container.appendChild(img);
    });
  }

  /**
   * Adds subtle floating sparkles/balloons along outer screen edges.
   */
  function renderEdgeFloats(container) {
    if (!container) return;
    container.textContent = '';
    const items = [
      { kind: 'sparkles', side: 'left: 3%;', delay: '0s', duration: '11s' },
      { kind: 'balloon', side: 'left: 7%;', delay: '2.8s', duration: '13s' },
      { kind: 'sparkles', side: 'right: 4%;', delay: '1.4s', duration: '12s' },
      { kind: 'heart', side: 'right: 8%;', delay: '4.1s', duration: '14s' }
    ];

    items.forEach((item) => {
      const el = document.createElement('span');
      el.className = 'float-edge-item';
      el.setAttribute('style', `${item.side} animation-delay: ${item.delay}; animation-duration: ${item.duration};`);
      el.innerHTML = STICKER_SVGS[item.kind];
      container.appendChild(el);
    });
  }

  function makeWingToken(labelText, svgHtml) {
    const card = document.createElement('div');
    card.className = 'wing-glass-card';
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

  /**
   * Populates left and right desktop side margins with modern glassmorphic tokens & custom stickers.
   */
  function renderSideWings(leftEl, rightEl, cardData) {
    const rawDate = String((cardData && cardData.date) || '2026-12-16');
    const parts = rawDate.split('-');
    const yearStr = parts[0] || '2026';
    const monthDay = parts.length >= 3 ? `${parts[1]} · ${parts[2]}` : '12 · 16';
    const chosen = Array.isArray(cardData && cardData.stickerIds) && cardData.stickerIds.length > 0
      ? cardData.stickerIds
      : ['sparkles', 'cake', 'heart'];
    const customUrls = normalizeCustomUrls(cardData && cardData.customStickerUrls);

    if (leftEl) {
      leftEl.textContent = '';
      leftEl.appendChild(makeWingToken(monthDay, STICKER_SVGS[chosen[0]] || STICKER_SVGS.sparkles));
      if (customUrls[0]) {
        const wrap = document.createElement('div');
        wrap.className = 'wing-glass-card wing-sticker-frame';
        const img = document.createElement('img');
        img.src = customUrls[0];
        img.alt = '';
        wrap.appendChild(img);
        leftEl.appendChild(wrap);
      } else {
        leftEl.appendChild(makeWingToken('HBD', STICKER_SVGS[chosen[1 % chosen.length]] || STICKER_SVGS.cake));
      }
    }

    if (rightEl) {
      rightEl.textContent = '';
      rightEl.appendChild(makeWingToken(yearStr, STICKER_SVGS[chosen[2 % chosen.length]] || STICKER_SVGS.heart));
      const rightCustom = customUrls[1] || customUrls[0];
      if (rightCustom) {
        const wrap = document.createElement('div');
        wrap.className = 'wing-glass-card wing-sticker-frame';
        const img = document.createElement('img');
        img.src = rightCustom;
        img.alt = '';
        wrap.appendChild(img);
        rightEl.appendChild(wrap);
      } else {
        rightEl.appendChild(makeWingToken('35MM', STICKER_SVGS.sparkles));
      }
    }
  }

  window.CardStickers = { renderStickers, renderEdgeFloats, renderSideWings };
})();
