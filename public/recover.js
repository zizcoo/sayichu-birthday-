(async function recoverOpenTabWithoutRefresh() {
  const CHUNK_BYTES = 2 * 1024 * 1024;
  const formError = document.getElementById('form-error');
  const generateBtn = document.getElementById('generate-btn');
  const resultPanel = document.getElementById('result-panel');
  const generatedLinkInput = document.getElementById('generated-link-input');
  const openCardLink = document.getElementById('open-card-link');

  function setBanner(msg, isError) {
    if (formError) {
      formError.hidden = !msg;
      formError.textContent = msg || '';
      formError.style.color = isError ? '#b91c1c' : '#1d4ed8';
      formError.style.background = isError ? '#fef2f2' : '#eff6ff';
      formError.style.borderColor = isError ? '#fecaca' : '#bfdbfe';
    }
    if (generateBtn && msg && !isError) {
      generateBtn.textContent = msg;
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Could not read in-memory file.'));
      reader.readAsDataURL(blob);
    });
  }

  async function extractMediaBlob(el) {
    if (!el || !el.src) return null;
    try {
      const resp = await fetch(el.src);
      if (resp.ok) {
        const b = await resp.blob();
        if (b && b.size > 0) return b;
      }
    } catch (err) {
      console.warn('[recover] fetch blob fallback to canvas:', err && err.message);
    }
    if (el.tagName === 'IMG') {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, el.naturalWidth || el.width || 512);
      canvas.height = Math.max(1, el.naturalHeight || el.height || 512);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    }
    return null;
  }

  async function uploadSingleOrChunked(kind, blob, filename) {
    const mimeType = blob.type || (kind === 'audio' ? 'audio/mpeg' : 'image/png');
    if (blob.size <= CHUNK_BYTES) {
      const dataBase64 = await blobToBase64(blob);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, filename, mimeType, dataBase64 })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
      return data.fileId;
    }

    const totalChunks = Math.ceil(blob.size / CHUNK_BYTES);
    let uploadId = null;
    for (let i = 0; i < totalChunks; i += 1) {
      const slice = blob.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
      const dataBase64 = await blobToBase64(slice);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, filename, mimeType, uploadId, chunkIndex: i, totalChunks, dataBase64 })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Chunk upload failed (${res.status})`);
      uploadId = data.uploadId || uploadId;
      if (i === totalChunks - 1) return data.fileId;
    }
    throw new Error('Incomplete chunked upload.');
  }

  async function recoverGrid(gridId, stepLabel) {
    const tiles = Array.from(document.querySelectorAll(`#${gridId} .photo-tile`));
    const items = [];
    for (let i = 0; i < tiles.length; i += 1) {
      setBanner(`Restoring ${stepLabel} (${i + 1}/${tiles.length})...`, false);
      const img = tiles[i].querySelector('img');
      const capInput = tiles[i].querySelector('input');
      const blob = await extractMediaBlob(img);
      if (!blob) continue;
      const fileId = await uploadSingleOrChunked('photo', blob, `${gridId}-${i + 1}.webp`);
      items.push({ fileId, caption: capInput ? capInput.value : '', blob, name: `${gridId}-${i + 1}.webp`, mimeType: blob.type || 'image/webp' });
    }
    return items;
  }

  async function recoverSinglePhoto(previewId, captionId, fallbackFileId, label) {
    const img = document.querySelector(`#${previewId} img`);
    const capEl = document.getElementById(captionId);
    const caption = capEl ? capEl.value.trim() : '';
    if (img) {
      setBanner(`Restoring ${label}...`, false);
      const blob = await extractMediaBlob(img);
      if (blob) {
        const fileId = await uploadSingleOrChunked('photo', blob, `${previewId}.webp`);
        return { fileId, caption, blob, name: `${previewId}.webp`, mimeType: blob.type || 'image/webp' };
      }
    }
    if (caption && fallbackFileId) return { fileId: fallbackFileId, caption };
    return null;
  }

  try {
    if (generateBtn) generateBtn.disabled = true;
    setBanner('Restoring your uploaded photos & stickers without refreshing...', false);

    const cubePhotos = await recoverGrid('cube-photo-grid', '3D Cube photos');
    if (cubePhotos.length === 0) {
      setBanner('Please make sure at least 1 photo is in Step 2 (3D Cube Photos).', true);
      return;
    }

    const scrapbookPhotos = await recoverGrid('scrapbook-photo-grid', 'Memories photos');
    const memoryPhotos = await recoverGrid('memory-photo-grid', 'Memory & Photo story');
    const firstCubeId = cubePhotos[0].fileId;
    const letterPhoto = await recoverSinglePhoto('letter-photo-preview', 'letter-photo-caption', firstCubeId, 'Letter photo');
    const wishPhoto = await recoverSinglePhoto('wish-photo-preview', 'wish-photo-caption', firstCubeId, 'Cake Wish photo');

    const stickerChips = Array.from(document.querySelectorAll('#custom-sticker-list .sticker-chip-thumb'));
    const customStickerIds = [];
    const recoveredStickers = [];
    for (let i = 0; i < stickerChips.length; i += 1) {
      const mediaEl = stickerChips[i].querySelector('img, video');
      if (!mediaEl) continue;
      setBanner(`Restoring custom stickers (${i + 1}/${stickerChips.length})...`, false);
      const blob = await extractMediaBlob(mediaEl);
      if (!blob) continue;
      const ext = (blob.type || '').includes('webm') ? 'webm' : (blob.type || '').includes('mp4') ? 'mp4' : 'png';
      const fileId = await uploadSingleOrChunked('sticker', blob, `sticker-${i + 1}.${ext}`);
      customStickerIds.push(fileId);
      recoveredStickers.push({
        fileId,
        name: `sticker-${i + 1}.${ext}`,
        mimeType: blob.type || 'image/png',
        previewKind: mediaEl.tagName === 'VIDEO' ? 'video' : 'image',
        blob
      });
    }

    const songs = {};
    for (const key of ['bg', 'letter', 'lyrics']) {
      const modeEl = document.getElementById(`song-${key}-mode`);
      const inputEl = document.getElementById(`song-${key}-input`);
      const mode = modeEl ? modeEl.value : 'builtin';
      if (mode === 'custom') {
        const file = inputEl && inputEl.files && inputEl.files[0];
        if (!file) {
          setBanner(`Please re-select your custom song file in Step 5 (${key}), then run again.`, true);
          return;
        }
        setBanner(`Restoring custom song (${key})...`, false);
        const fileId = await uploadSingleOrChunked('audio', file, file.name || `${key}.mp3`);
        songs[key] = { mode: 'custom', fileId };
      } else {
        songs[key] = { mode: 'builtin', fileId: null };
      }
    }

    async function submitRecoveredCard() {
      setBanner('Generating your Birthday Card Link...', false);
      const checkedTheme = document.querySelector('input[name="card-theme"]:checked');
      const payload = {
        recipientName: document.getElementById('recipient-name').value,
        date: document.getElementById('birthday-date').value,
        theme: checkedTheme ? checkedTheme.value : 'neon-rgb',
        buttonLabels: {
          letter: document.getElementById('label-letter').value,
          lyrics: document.getElementById('label-lyrics').value,
          scrapbook: document.getElementById('label-scrapbook').value,
          wish: document.getElementById('label-wish').value
        },
        cubePhotos: cubePhotos.map((p) => ({ fileId: p.fileId, caption: p.caption })),
        scrapbookPhotos: scrapbookPhotos.map((p) => ({ fileId: p.fileId, caption: p.caption })),
        memoryPhotos: memoryPhotos.map((p) => ({ fileId: p.fileId, caption: p.caption })),
        letterPhoto: letterPhoto ? { fileId: letterPhoto.fileId, caption: letterPhoto.caption } : null,
        wishPhoto: wishPhoto ? { fileId: wishPhoto.fileId, caption: wishPhoto.caption } : null,
        message: document.getElementById('birthday-message').value,
        lyrics: document.getElementById('birthday-lyrics').value,
        wishMessage: document.getElementById('wish-message').value,
        songs,
        stickerIds: Array.from(document.querySelectorAll('#sticker-choices input:checked')).map((el) => el.value),
        customStickerIds
      };

      const res = await fetch('/api/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner(data.error || 'Could not generate birthday card.', true);
        return;
      }

      setBanner('', false);
      const fullUrl = `${window.location.origin}${data.url}`;
      if (generatedLinkInput) generatedLinkInput.value = fullUrl;
      if (openCardLink) openCardLink.href = data.url;
      const expiryNote = document.getElementById('link-expiry-note');
      if (expiryNote && data.expiresAt) {
        expiryNote.textContent = `Valid for 1 month (expires automatically on ${new Date(data.expiresAt).toLocaleDateString()}).`;
      }
      if (resultPanel) {
        resultPanel.hidden = false;
        resultPanel.scrollIntoView({ behavior: 'smooth' });
      }
    }

    // Also save recovered draft into IndexedDB so future refreshes keep every photo & sticker!
    try {
      await import('/draftStore.js');
      if (window.BdayDraft) {
        await window.BdayDraft.saveDraftRecord({
          updatedAt: Date.now(),
          fields: window.BdayDraft.readFormFields(),
          cubePhotos,
          scrapbookPhotos,
          memoryPhotos,
          letterPhoto: letterPhoto && letterPhoto.blob ? letterPhoto : null,
          wishPhoto: wishPhoto && wishPhoto.blob ? wishPhoto : null,
          customStickers: recoveredStickers,
          songs: {}
        });
      }
    } catch (e) {
      console.warn('[recover] draft backup skipped:', e && e.message);
    }

    await submitRecoveredCard();

    const cardForm = document.getElementById('card-form');
    if (cardForm && !cardForm.dataset.recoveredBound) {
      cardForm.dataset.recoveredBound = '1';
      cardForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (generateBtn) generateBtn.disabled = true;
        try {
          // Also save recovered draft into IndexedDB so future refreshes keep every photo & sticker!
    try {
      await import('/draftStore.js');
      if (window.BdayDraft) {
        await window.BdayDraft.saveDraftRecord({
          updatedAt: Date.now(),
          fields: window.BdayDraft.readFormFields(),
          cubePhotos,
          scrapbookPhotos,
          memoryPhotos,
          letterPhoto: letterPhoto && letterPhoto.blob ? letterPhoto : null,
          wishPhoto: wishPhoto && wishPhoto.blob ? wishPhoto : null,
          customStickers: recoveredStickers,
          songs: {}
        });
      }
    } catch (e) {
      console.warn('[recover] draft backup skipped:', e && e.message);
    }

    await submitRecoveredCard();
        } finally {
          if (generateBtn) {
            generateBtn.disabled = false;
            generateBtn.textContent = 'Generate Birthday Card Link';
          }
        }
      }, true);
    }
  } catch (err) {
    setBanner(err && err.message ? err.message : 'Recovery error.', true);
  } finally {
    if (generateBtn) {
      generateBtn.disabled = false;
      generateBtn.textContent = 'Generate Birthday Card Link';
    }
  }
})();
