(function () {
  const MAX_CUBE = 12;
  const MAX_SCRAPBOOK = 20;
  const MAX_STICKERS = 6;
  const MAX_FILE_BYTES = 3 * 1024 * 1024;
  const MAX_STICKER_BYTES = 6 * 1024 * 1024;
  const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
  const CHUNK_BYTES = 2 * 1024 * 1024;
  const MAX_IMAGE_DIM = 1080;
  const MAX_STICKER_DIM = 560;

  const cubePhotos = [];
  const scrapbookPhotos = [];
  const memoryPhotos = [];
  const singleSlots = { letter: null, wish: null };
  const songSlots = { bg: null, letter: null, lyrics: null };
  const songFiles = { bg: null, letter: null, lyrics: null };
  const songNames = { bg: '', letter: '', lyrics: '' };
  const pendingSongUploads = { bg: null, letter: null, lyrics: null };
  const songErrors = { bg: '', letter: '', lyrics: '' };
  const customStickers = [];
  let pendingStickerUpload = null;
  const saveDraft = () => {
    if (window.BdayDraft) {
      window.BdayDraft.scheduleStudioSave({ cubePhotos, scrapbookPhotos, memoryPhotos, singleSlots, customStickers, songSlots, songFiles, songNames });
    }
  };

  const cardForm = document.getElementById('card-form');
  const formError = document.getElementById('form-error');
  const generateBtn = document.getElementById('generate-btn');
  const resultPanel = document.getElementById('result-panel');
  const generatedLinkInput = document.getElementById('generated-link-input');
  const copyLinkBtn = document.getElementById('copy-link-btn');
  const openCardLink = document.getElementById('open-card-link');
  const copyFeedback = document.getElementById('copy-feedback');

  function showError(el, msg) {
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function isSupportedImageFile(file) {
    if (!file) return false;
    if (/^image\/(png|apng|jpe?g|webp|gif|avif|bmp|x-ms-bmp|x-icon|vnd\.microsoft\.icon|svg\+xml|x-png|pjpeg)$/i.test(file.type || '')) return true;
    return /\.(png|apng|jpe?g|jfif|webp|gif|avif|bmp|ico|svg)$/i.test(file.name || '');
  }

  function isSupportedStickerFile(file) {
    if (!file) return false;
    if (isSupportedImageFile(file)) return true;
    if (/^(video\/(webm|mp4)|application\/(x-tgsticker|gzip|x-gzip|json|lottie\+json))$/i.test(file.type || '')) return true;
    return /\.(tgs|webm|mp4|json)$/i.test(file.name || '');
  }

  async function isAnimatedPng(file) {
    try {
      const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
      let text = '';
      for (let i = 0; i < head.length; i += 1) text += String.fromCharCode(head[i]);
      const actl = text.indexOf('acTL');
      const idat = text.indexOf('IDAT');
      return actl > 0 && (idat < 0 || actl < idat);
    } catch {
      return false;
    }
  }

  async function prepareStickerFile(file) {
    const lowerName = String(file.name || '').toLowerCase();
    if (/\.(tgs|json)$/.test(lowerName) || /^application\/(x-tgsticker|gzip|x-gzip|json)/i.test(file.type || '')) {
      return { blob: file, mimeType: 'application/x-tgsticker', previewKind: 'lottie' };
    }
    if (/\.(webm|mp4)$/.test(lowerName) || /^video\/(webm|mp4)/i.test(file.type || '')) {
      const vMime = lowerName.endsWith('.mp4') || file.type === 'video/mp4' ? 'video/mp4' : 'video/webm';
      return { blob: file, mimeType: vMime, previewKind: 'video' };
    }
    if (file.type === 'image/gif' || file.type === 'image/webp' || lowerName.endsWith('.gif') || lowerName.endsWith('.webp')) {
      return { blob: file, mimeType: file.type || (lowerName.endsWith('.gif') ? 'image/gif' : 'image/webp'), previewKind: 'image' };
    }
    if (lowerName.endsWith('.apng') || ((file.type === 'image/png' || lowerName.endsWith('.png')) && await isAnimatedPng(file))) {
      return { blob: file, mimeType: 'image/png', previewKind: 'image' };
    }
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Invalid sticker image.'));
        el.src = imgUrl;
      });
      const scale = Math.min(1, MAX_STICKER_DIM / Math.max(img.width || 1, img.height || 1));
      const needsCanvas = /\.(avif|bmp|ico|svg|jfif)$/.test(lowerName) || /^image\/(avif|bmp|x-icon|svg)/i.test(file.type || '');
      if (scale === 1 && !needsCanvas && file.size <= 900 * 1024) {
        return { blob: file, mimeType: file.type || 'image/png', previewKind: 'image' };
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.width || 256) * scale));
      canvas.height = Math.max(1, Math.round((img.height || 256) * scale));
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      return { blob: blob || file, mimeType: 'image/png', previewKind: 'image' };
    } catch {
      return { blob: file, mimeType: file.type || 'image/png', previewKind: 'image' };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }
  function fileToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(blob);
    });
  }

  async function resizeImageIfNeeded(file) {
    if (file.type === 'image/gif' || file.type === 'image/webp') {
      return { blob: file, mimeType: file.type };
    }
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Invalid image file.'));
        el.src = imgUrl;
      });
      const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width, img.height));
      if (scale === 1 && file.size <= 320 * 1024) {
        return { blob: file, mimeType: file.type || 'image/jpeg' };
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
      let outType = 'image/webp';
      if (!blob || blob.type !== 'image/webp') {
        outType = 'image/jpeg';
        blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
      }
      return { blob: blob || file, mimeType: outType };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async function parseUploadResponse(res) {
    const raw = await res.text();
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(res.status === 413 ? 'Audio chunk too large for server.' : `Upload failed (${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(data.error || `Upload failed (${res.status}).`);
    }
    return data;
  }

  async function uploadAsset(kind, file, preparedBlob, preparedMime, onProgress) {
    const blob = preparedBlob || file;
    const mimeType = preparedMime || file.type || (kind === 'audio' ? 'audio/mpeg' : 'image/png');
    const maxBytes =
      kind === 'audio'
        ? MAX_AUDIO_BYTES
        : kind === 'sticker' || kind === 'gif'
          ? MAX_STICKER_BYTES
          : MAX_FILE_BYTES;
    if (blob.size > maxBytes) {
      const limitLabel = kind === 'audio' ? '15 MB' : kind === 'sticker' || kind === 'gif' ? '6 MB' : '3 MB';
      throw new Error(`"${file.name}" exceeds the ${limitLabel} upload limit.`);
    }

    if (blob.size <= CHUNK_BYTES) {
      const dataBase64 = await fileToBase64(blob);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, filename: file.name, mimeType, dataBase64 })
      });
      const data = await parseUploadResponse(res);
      if (typeof onProgress === 'function') onProgress(100);
      return data.fileId;
    }

    const totalChunks = Math.ceil(blob.size / CHUNK_BYTES);
    let uploadId = null;
    for (let i = 0; i < totalChunks; i += 1) {
      const chunkBlob = blob.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
      const dataBase64 = await fileToBase64(chunkBlob);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          filename: file.name,
          mimeType,
          uploadId,
          chunkIndex: i,
          totalChunks,
          dataBase64
        })
      });
      const data = await parseUploadResponse(res);
      uploadId = data.uploadId || uploadId;
      if (typeof onProgress === 'function') {
        onProgress(Math.round(((i + 1) / totalChunks) * 100));
      }
      if (i === totalChunks - 1) {
        return data.fileId;
      }
    }
    throw new Error('Incomplete chunked upload.');
  }

  function renderMultiPhotoGrid(list, gridId, emptyId, pillId, captionPlaceholder) {
    const grid = document.getElementById(gridId);
    const emptyHint = document.getElementById(emptyId);
    const pill = document.getElementById(pillId);
    if (!grid) return;

    Array.from(grid.querySelectorAll('.photo-tile')).forEach((n) => n.remove());
    if (pill) pill.textContent = `${list.length} photo${list.length === 1 ? '' : 's'}`;
    if (emptyHint) emptyHint.hidden = list.length > 0;

    list.forEach((item, index) => {
      const tile = document.createElement('div');
      tile.className = 'photo-tile';

      const img = document.createElement('img');
      img.src = item.previewUrl;
      img.alt = item.name;

      const body = document.createElement('div');
      body.className = 'photo-tile-body';

      const captionInput = document.createElement('input');
      captionInput.type = 'text';
      captionInput.maxLength = 120;
      captionInput.placeholder = captionPlaceholder;
      captionInput.value = item.caption;
      captionInput.setAttribute('aria-label', `Manual caption for photo ${index + 1}`);
      captionInput.addEventListener('input', () => {
        item.caption = captionInput.value;
      });

      const bar = document.createElement('div');
      bar.className = 'photo-tile-bar';
      const num = document.createElement('span');
      num.textContent = `#${index + 1}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-remove';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        URL.revokeObjectURL(item.previewUrl);
        list.splice(index, 1);
        renderMultiPhotoGrid(list, gridId, emptyId, pillId, captionPlaceholder);
        saveDraft();
      });

      bar.appendChild(num);
      bar.appendChild(removeBtn);
      body.appendChild(captionInput);
      body.appendChild(bar);
      tile.appendChild(img);
      tile.appendChild(body);
      grid.appendChild(tile);
    });
  }

  function wireMultiPhotoSection({ inputId, zoneId, titleId, errorId, gridId, emptyId, pillId, list, maxItems, defaultTitle, captionPlaceholder }) {
    const input = document.getElementById(inputId);
    const zone = document.getElementById(zoneId);
    const titleEl = document.getElementById(titleId);
    const errEl = document.getElementById(errorId);

    async function handleFiles(fileList) {
      showError(errEl, '');
      const files = Array.from(fileList || []);
      if (files.length === 0) return;
      if (titleEl) titleEl.textContent = 'Uploading photos...';

      try {
        for (const file of files) {
          if (list.length >= maxItems) {
            showError(errEl, `Maximum ${maxItems} photos in this section.`);
            break;
          }
          if (!isSupportedImageFile(file)) {
            showError(errEl, `"${file.name}" must be PNG, JPG, WebP, GIF, or AVIF.`);
            continue;
          }
          const prepared = await resizeImageIfNeeded(file);
          const fileId = await uploadAsset('photo', file, prepared.blob, prepared.mimeType);
          list.push({
            fileId,
            name: file.name,
            caption: '',
            blob: prepared.blob,
            mimeType: prepared.mimeType,
            previewUrl: URL.createObjectURL(prepared.blob)
          });
          renderMultiPhotoGrid(list, gridId, emptyId, pillId, captionPlaceholder);
          saveDraft();
        }
      } catch (err) {
        showError(errEl, err.message);
      } finally {
        if (titleEl) titleEl.textContent = defaultTitle;
      }
    }

    if (input) {
      input.addEventListener('change', () => {
        handleFiles(input.files);
        input.value = '';
      });
    }
    if (zone) {
      zone.addEventListener('dragover', (e) => {
        e.preventDefault();
        zone.classList.add('is-dragover');
      });
      zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('is-dragover');
        handleFiles(e.dataTransfer.files);
      });
    }
  }

  function wireSinglePhotoSlot(slotKey, inputId, previewId) {
    const input = document.getElementById(inputId);
    const preview = document.getElementById(previewId);
    if (!input || !preview) return;

    function renderPreview(statusText) {
      preview.textContent = '';
      const entry = singleSlots[slotKey];
      if (!entry) {
        if (statusText) preview.textContent = statusText;
        return;
      }
      const img = document.createElement('img');
      img.src = entry.previewUrl;
      img.alt = entry.name;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'field-hint';
      nameSpan.textContent = entry.name;
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn-remove';
      clearBtn.textContent = 'Clear';
      clearBtn.addEventListener('click', () => {
        URL.revokeObjectURL(entry.previewUrl);
        singleSlots[slotKey] = null;
        renderPreview('');
        saveDraft();
      });
      preview.appendChild(img);
      preview.appendChild(nameSpan);
      preview.appendChild(clearBtn);
    }

    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      preview.textContent = 'Uploading photo...';
      try {
        const prepared = await resizeImageIfNeeded(file);
        const fileId = await uploadAsset('photo', file, prepared.blob, prepared.mimeType);
        if (singleSlots[slotKey]) URL.revokeObjectURL(singleSlots[slotKey].previewUrl);
        singleSlots[slotKey] = { fileId, name: file.name, blob: prepared.blob, mimeType: prepared.mimeType, previewUrl: URL.createObjectURL(prepared.blob) };
        renderPreview('');
        saveDraft();
      } catch (err) {
        renderPreview(err.message);
      }
    });
    return renderPreview;
  }

  function startSongFileUpload(slotKey, file, statusEl) {
    songSlots[slotKey] = null;
    songFiles[slotKey] = file;
    songNames[slotKey] = file.name || `${slotKey}.mp3`;
    songErrors[slotKey] = '';
    statusEl.style.color = '#1d4ed8';
    statusEl.textContent = `Uploading "${songNames[slotKey]}" (0%)...`;

    const job = uploadAsset('audio', file, null, null, (pct) => {
      statusEl.textContent = `Uploading "${songNames[slotKey]}" (${pct}%)...`;
    })
      .then((fileId) => {
        songSlots[slotKey] = fileId;
        songErrors[slotKey] = '';
        statusEl.style.color = '#15803d';
        statusEl.textContent = `Song ready: ${songNames[slotKey]}`;
        saveDraft();
        return fileId;
      })
      .catch((err) => {
        songSlots[slotKey] = null;
        songErrors[slotKey] = err.message || 'Could not upload audio file.';
        statusEl.style.color = '#b91c1c';
        statusEl.textContent = `Upload error: ${songErrors[slotKey]}`;
        return null;
      })
      .finally(() => {
        if (pendingSongUploads[slotKey] === job) {
          pendingSongUploads[slotKey] = null;
        }
      });

    pendingSongUploads[slotKey] = job;
    return job;
  }

  function wireSongSlot(slotKey, modeId, wrapId, inputId, statusId) {
    const modeEl = document.getElementById(modeId);
    const wrapEl = document.getElementById(wrapId);
    const inputEl = document.getElementById(inputId);
    const statusEl = document.getElementById(statusId);
    if (!modeEl || !wrapEl || !inputEl || !statusEl) return;

    modeEl.addEventListener('change', () => {
      wrapEl.hidden = modeEl.value !== 'custom';
      if (modeEl.value === 'custom' && !songSlots[slotKey] && !pendingSongUploads[slotKey] && inputEl.files && inputEl.files[0]) {
        startSongFileUpload(slotKey, inputEl.files[0], statusEl);
      }
    });

    inputEl.addEventListener('change', () => {
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      if (modeEl.value !== 'custom') modeEl.value = 'custom';
      wrapEl.hidden = false;
      startSongFileUpload(slotKey, file, statusEl);
    });
  }

  function wireCustomStickers() {
    const input = document.getElementById('custom-sticker-input');
    const status = document.getElementById('custom-sticker-status');
    const listEl = document.getElementById('custom-sticker-list');
    if (!input || !status || !listEl) return;

    function renderStickers() {
      listEl.textContent = '';
      customStickers.forEach((item, idx) => {
        const chip = document.createElement('span');
        chip.className = 'sticker-chip-thumb';

        if (item.previewKind === 'video') {
          const vid = document.createElement('video');
          vid.src = item.previewUrl;
          vid.autoplay = true;
          vid.loop = true;
          vid.muted = true;
          vid.playsInline = true;
          chip.appendChild(vid);
        } else if (item.previewKind === 'lottie') {
          const badge = document.createElement('span');
          badge.className = 'sticker-badge-pill';
          badge.textContent = 'TGS ✦';
          badge.title = item.name;
          chip.appendChild(badge);
        } else {
          const img = document.createElement('img');
          img.src = item.previewUrl;
          img.alt = item.name;
          chip.appendChild(img);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-remove';
        btn.textContent = 'x';
        btn.setAttribute('aria-label', `Remove sticker ${item.name}`);
        btn.addEventListener('click', () => {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
          customStickers.splice(idx, 1);
          renderStickers();
          saveDraft();
        });
        chip.appendChild(btn);
        listEl.appendChild(chip);
      });
    }

    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.value = '';
      if (files.length === 0) return;
      status.style.color = '#1d4ed8';
      status.textContent = 'Uploading sticker...';

      const job = (async () => {
        try {
          for (const file of files) {
            if (customStickers.length >= MAX_STICKERS) break;
            if (!isSupportedStickerFile(file)) {
              throw new Error(`"${file.name}" must be a TGS, WebM, MP4, PNG, APNG, WebP, GIF, JPG, AVIF, BMP, ICO, SVG, or JSON sticker.`);
            }
            const prepared = await prepareStickerFile(file);
            const fileId = await uploadAsset('sticker', file, prepared.blob, prepared.mimeType, (pct) => {
              status.textContent = `Uploading "${file.name}" (${pct}%)...`;
            });
            customStickers.push({
              fileId,
              name: file.name,
              blob: prepared.blob,
              mimeType: prepared.mimeType,
              previewKind: prepared.previewKind || 'image',
              previewUrl: prepared.previewKind === 'lottie' ? '' : URL.createObjectURL(prepared.blob)
            });
          }
          status.style.color = '#15803d';
          status.textContent = `${customStickers.length} custom sticker(s) ready`;
          renderStickers();
          saveDraft();
        } catch (err) {
          status.style.color = '#b91c1c';
          status.textContent = `Sticker error: ${err.message}`;
        } finally {
          if (pendingStickerUpload === job) pendingStickerUpload = null;
        }
      })();
      pendingStickerUpload = job;
    });
    return renderStickers;
  }

  wireMultiPhotoSection({
    inputId: 'cube-file-input', zoneId: 'cube-drop-zone', titleId: 'cube-drop-title', errorId: 'cube-error',
    gridId: 'cube-photo-grid', emptyId: 'cube-empty-hint', pillId: 'cube-count-pill', list: cubePhotos,
    maxItems: MAX_CUBE, defaultTitle: 'Tap to upload 3D Cube photos or drag & drop', captionPlaceholder: 'Optional camera frame caption...'
  });
  wireMultiPhotoSection({
    inputId: 'scrapbook-file-input', zoneId: 'scrapbook-drop-zone', titleId: 'scrapbook-drop-title', errorId: 'scrapbook-error',
    gridId: 'scrapbook-photo-grid', emptyId: 'scrapbook-empty-hint', pillId: 'scrapbook-count-pill', list: scrapbookPhotos,
    maxItems: MAX_SCRAPBOOK, defaultTitle: 'Tap to upload Memories Collage photos', captionPlaceholder: 'Manual caption (blank = no text)'
  });
  wireMultiPhotoSection({
    inputId: 'memory-photo-input', zoneId: 'memory-drop-zone', titleId: 'memory-drop-title', errorId: 'memory-error',
    gridId: 'memory-photo-grid', emptyId: 'memory-empty-hint', pillId: '', list: memoryPhotos,
    maxItems: MAX_CUBE, defaultTitle: 'Tap to upload Memory & Photo pictures (1–12 photos)', captionPlaceholder: 'Manual photo caption (optional)'
  });

  const renderLetterPreview = wireSinglePhotoSlot('letter', 'letter-photo-input', 'letter-photo-preview');
  const renderWishPreview = wireSinglePhotoSlot('wish', 'wish-photo-input', 'wish-photo-preview');

  wireSongSlot('bg', 'song-bg-mode', 'song-bg-wrap', 'song-bg-input', 'song-bg-status');
  wireSongSlot('letter', 'song-letter-mode', 'song-letter-wrap', 'song-letter-input', 'song-letter-status');
  wireSongSlot('lyrics', 'song-lyrics-mode', 'song-lyrics-wrap', 'song-lyrics-input', 'song-lyrics-status');
  const renderStickersUi = wireCustomStickers();

  if (window.BdayDraft) {
    window.BdayDraft.attachStudio({
      cubePhotos, scrapbookPhotos, memoryPhotos, singleSlots, customStickers, songSlots, songFiles, songNames,
      renderAll() {
        renderMultiPhotoGrid(cubePhotos, 'cube-photo-grid', 'cube-empty-hint', 'cube-count-pill', 'Optional camera frame caption...');
        renderMultiPhotoGrid(scrapbookPhotos, 'scrapbook-photo-grid', 'scrapbook-empty-hint', 'scrapbook-count-pill', 'Manual caption (blank = no text)');
        renderMultiPhotoGrid(memoryPhotos, 'memory-photo-grid', 'memory-empty-hint', '', 'Manual photo caption (optional)');
        if (renderLetterPreview) renderLetterPreview('');
        if (renderWishPreview) renderWishPreview('');
        if (renderStickersUi) renderStickersUi();
      }
    });
  }

  async function reuploadFromPreviewUrl(kind, entry) {
    if (!entry) return null;
    const blob = entry.blob || (entry.previewUrl ? await (await fetch(entry.previewUrl)).blob() : null);
    if (!blob) return null;
    const mime = entry.mimeType || blob.type || 'image/png';
    const newId = await uploadAsset(kind, { name: entry.name || `${kind}.bin`, type: mime }, blob, mime);
    entry.fileId = newId;
    return newId;
  }

  async function resyncMissingAssets(songConfig) {
    for (const item of cubePhotos) await reuploadFromPreviewUrl('photo', item);
    for (const item of scrapbookPhotos) await reuploadFromPreviewUrl('photo', item);
    for (const item of memoryPhotos) await reuploadFromPreviewUrl('photo', item);
    if (singleSlots.letter) await reuploadFromPreviewUrl('photo', singleSlots.letter);
    if (singleSlots.wish) await reuploadFromPreviewUrl('photo', singleSlots.wish);
    for (const stk of customStickers) await reuploadFromPreviewUrl('sticker', stk);
    for (const key of ['bg', 'letter', 'lyrics']) {
      if (songConfig[key] && songConfig[key].mode === 'custom') {
        const inputEl = document.getElementById(`song-${key}-input`);
        const statusEl = document.getElementById(`song-${key}-status`);
        const audioFile = (inputEl && inputEl.files && inputEl.files[0]) || songFiles[key];
        if (audioFile && statusEl) {
          const newSongId = await startSongFileUpload(key, audioFile, statusEl);
          if (newSongId) songConfig[key].fileId = newSongId;
        }
      }
    }
    saveDraft();
  }

  function buildSinglePhotoPayload(slotKey, captionInputId, fallbackFileId) {
    const captionEl = document.getElementById(captionInputId);
    const caption = captionEl ? captionEl.value.trim() : '';
    const uploaded = singleSlots[slotKey];
    if (uploaded) return { fileId: uploaded.fileId, caption };
    if (caption && fallbackFileId) return { fileId: fallbackFileId, caption };
    return null;
  }

  if (cardForm) {
    cardForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      showError(formError, '');

      if (cubePhotos.length === 0) {
        showError(formError, 'Please upload at least 1 photo in Step 2 (3D Rotating Cube Photos).');
        return;
      }

      if (pendingStickerUpload) {
        generateBtn.disabled = true;
        generateBtn.textContent = 'Finishing Sticker Upload...';
        await pendingStickerUpload;
        generateBtn.disabled = false;
        generateBtn.textContent = 'Generate Birthday Card Link';
      }

      const songConfig = {};
      const slotLabels = {
        bg: 'Main Card Background Song',
        letter: 'Letter Song',
        lyrics: 'Memory & Photo Music'
      };
      for (const key of ['bg', 'letter', 'lyrics']) {
        const mode = document.getElementById(`song-${key}-mode`).value;
        const inputEl = document.getElementById(`song-${key}-input`);
        const statusEl = document.getElementById(`song-${key}-status`);
        if (mode === 'custom') {
          if (pendingSongUploads[key]) {
            generateBtn.disabled = true;
            generateBtn.textContent = `Finishing ${slotLabels[key]} Upload...`;
            await pendingSongUploads[key];
          } else if (!songSlots[key] && statusEl && ((inputEl && inputEl.files && inputEl.files[0]) || songFiles[key])) {
            generateBtn.disabled = true;
            generateBtn.textContent = `Uploading ${slotLabels[key]}...`;
            await startSongFileUpload(key, (inputEl && inputEl.files && inputEl.files[0]) || songFiles[key], statusEl);
          }
          generateBtn.disabled = false;
          generateBtn.textContent = 'Generate Birthday Card Link';

          if (!songSlots[key]) {
            const detail = songErrors[key]
              ? `${slotLabels[key]} failed: ${songErrors[key]}`
              : `Please choose an MP3/audio file for ${slotLabels[key]} or switch it to Built-in Melody.`;
            showError(formError, detail);
            return;
          }
        }
        songConfig[key] = { mode, fileId: mode === 'custom' ? songSlots[key] : null };
      }

      const checkedTheme = document.querySelector('input[name="card-theme"]:checked');
      const theme = checkedTheme ? checkedTheme.value : 'neon-rgb';
      const stickerIds = Array.from(document.querySelectorAll('#sticker-choices input:checked')).map((el) => el.value);
      const firstCubeId = cubePhotos[0].fileId;

      generateBtn.disabled = true;
      generateBtn.textContent = 'Creating Link...';

      try {
        const payload = {
          recipientName: document.getElementById('recipient-name').value,
          date: document.getElementById('birthday-date').value,
          theme,
          buttonLabels: {
            letter: document.getElementById('label-letter').value,
            lyrics: document.getElementById('label-lyrics').value,
            scrapbook: document.getElementById('label-scrapbook').value,
            wish: document.getElementById('label-wish').value
          },
          cubePhotos: cubePhotos.map((p) => ({ fileId: p.fileId, caption: p.caption })),
          scrapbookPhotos: scrapbookPhotos.map((p) => ({ fileId: p.fileId, caption: p.caption })),
          memoryPhotos: memoryPhotos.map((p) => ({ fileId: p.fileId, caption: p.caption })),
          letterPhoto: buildSinglePhotoPayload('letter', 'letter-photo-caption', firstCubeId),
          wishPhoto: buildSinglePhotoPayload('wish', 'wish-photo-caption', firstCubeId),
          message: document.getElementById('birthday-message').value,
          lyrics: document.getElementById('birthday-lyrics').value,
          wishMessage: document.getElementById('wish-message').value,
          songs: songConfig,
          stickerIds,
          customStickerIds: customStickers.map((s) => s.fileId)
        };

        let res = await fetch('/api/cards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        let data = await res.json();
        if (!res.ok && data && typeof data.error === 'string' && data.error.startsWith('Referenced asset not found')) {
          generateBtn.textContent = 'Re-syncing uploaded files...';
          await resyncMissingAssets(songConfig);
          payload.cubePhotos = cubePhotos.map((p) => ({ fileId: p.fileId, caption: p.caption }));
          payload.scrapbookPhotos = scrapbookPhotos.map((p) => ({ fileId: p.fileId, caption: p.caption }));
          payload.memoryPhotos = memoryPhotos.map((p) => ({ fileId: p.fileId, caption: p.caption }));
          payload.letterPhoto = buildSinglePhotoPayload('letter', 'letter-photo-caption', cubePhotos[0].fileId);
          payload.wishPhoto = buildSinglePhotoPayload('wish', 'wish-photo-caption', cubePhotos[0].fileId);
          payload.songs = songConfig;
          payload.customStickerIds = customStickers.map((s) => s.fileId);
          generateBtn.textContent = 'Creating Link...';
          res = await fetch('/api/cards', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          data = await res.json();
        }
        if (!res.ok) {
          showError(formError, data.error || 'Could not generate birthday card.');
          return;
        }

        const fullUrl = `${window.location.origin}${data.url}`;
        generatedLinkInput.value = fullUrl;
        openCardLink.href = data.url;
        const expiryNote = document.getElementById('link-expiry-note');
        if (expiryNote && data.expiresAt) {
          expiryNote.textContent = `Valid for 1 month (expires automatically on ${new Date(data.expiresAt).toLocaleDateString()}).`;
        }
        resultPanel.hidden = false;
        const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        resultPanel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      } catch {
        showError(formError, 'Network error while generating birthday card.');
      } finally {
        generateBtn.disabled = false;
        generateBtn.textContent = 'Generate Birthday Card Link';
      }
    });
  }

  if (copyLinkBtn) {
    copyLinkBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(generatedLinkInput.value);
        copyFeedback.textContent = 'Link Copied!';
      } catch {
        generatedLinkInput.select();
        copyFeedback.textContent = 'Select and copy the URL above.';
      }
    });
  }
})();
