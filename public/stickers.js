(function () {
  const STICKER_SVGS = {
    cake: '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><rect x="10" y="24" width="28" height="16" rx="4" fill="#fbcfe8" stroke="#ec4899" stroke-width="2"/><path d="M10 28c4 3 7-3 11 0s7-3 11 0 4-1 6-1v-3H10z" fill="#38bdf8"/><rect x="22" y="13" width="4" height="11" rx="1.5" fill="#fbbf24"/><path d="M24 6c3 3 3 6 0 7-3-1-3-4 0-7z" fill="#f97316"/></svg>',
    sparkles: '<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><path d="M24 6l3.5 11.5L39 21l-11.5 3.5L24 36l-3.5-11.5L9 21l11.5-3.5z" fill="#38bdf8"/><path d="M38 8l1.6 4.4L44 14l-4.4 1.6L38 20l-1.6-4.4L32 14l4.4-1.6z" fill="#fbbf24"/></svg>',
    heart: '<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><path d="M24 40s-14-8.8-14-19a8.5 8.5 0 0 1 14-6.4A8.5 8.5 0 0 1 38 21c0 10.2-14 19-14 19z" fill="#ff4fa3"/></svg>',
    party: '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><path d="M10 38l8-20 12 12z" fill="#fb923c" stroke="#ea580c" stroke-width="2"/><circle cx="30" cy="14" r="3" fill="#38bdf8"/><circle cx="38" cy="20" r="2.5" fill="#ec4899"/><circle cx="24" cy="10" r="2.5" fill="#fbbf24"/></svg>',
    balloon: '<svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true"><ellipse cx="24" cy="19" rx="11" ry="13" fill="#38bdf8"/><path d="M24 32c-2 5 2 8 0 12" stroke="#64748b" stroke-width="2" fill="none"/></svg>',
    bear: '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><circle cx="14" cy="15" r="5" fill="#f59e0b"/><circle cx="34" cy="15" r="5" fill="#f59e0b"/><circle cx="24" cy="26" r="13" fill="#fbbf24"/><circle cx="19" cy="24" r="2" fill="#0f172a"/><circle cx="29" cy="24" r="2" fill="#0f172a"/><ellipse cx="24" cy="29" rx="4" ry="3" fill="#fef3c7"/><circle cx="24" cy="28" r="1.5" fill="#0f172a"/></svg>'
  };

  /**
   * Renders selected celebration stickers and optional custom GIF into a container.
   */
  function renderStickers(container, stickerIds, customGifUrl) {
    if (!container) return;
    container.textContent = '';

    (stickerIds || ['cake', 'sparkles']).forEach((id, index) => {
      if (!Object.prototype.hasOwnProperty.call(STICKER_SVGS, id)) return;
      const badge = document.createElement('span');
      badge.className = 'cute-sticker';
      badge.style.animationDelay = `${index * 0.25}s`;
      badge.innerHTML = STICKER_SVGS[id];
      container.appendChild(badge);
    });

    if (customGifUrl) {
      const img = document.createElement('img');
      img.className = 'custom-gif-sticker';
      img.src = customGifUrl;
      img.alt = 'Celebration animation';
      container.appendChild(img);
    }
  }

  /**
   * Adds subtle floating balloons and hearts along screen edges so center content stays clean.
   */
  function renderEdgeFloats(container) {
    if (!container) return;
    container.textContent = '';
    const items = [
      { kind: 'balloon', side: 'left: 3%;', delay: '0s', duration: '9s' },
      { kind: 'heart', side: 'left: 7%;', delay: '2.2s', duration: '11s' },
      { kind: 'balloon', side: 'right: 4%;', delay: '1.1s', duration: '10s' },
      { kind: 'heart', side: 'right: 8%;', delay: '3.4s', duration: '12s' }
    ];

    items.forEach((item) => {
      const el = document.createElement('span');
      el.className = 'float-edge-item';
      el.setAttribute('style', `${item.side} animation-delay: ${item.delay}; animation-duration: ${item.duration};`);
      el.innerHTML = STICKER_SVGS[item.kind];
      container.appendChild(el);
    });
  }

  window.CardStickers = { renderStickers, renderEdgeFloats };
})();
