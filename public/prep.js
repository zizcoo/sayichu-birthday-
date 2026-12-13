(function () {
  const MAX_PHOTOS = 20;
  const MAX_FILE_BYTES = 3 * 1024 * 1024;
  const MAX_IMAGE_DIM = 1200;

  const uploadedPhotos = [];
  let customGifId = null;
  let customAudioId = null;

  const dropZone = document.getElementById('drop-zone');
  const dropZoneTitle = document.getElementById('drop-zone-title');
  const photoInput = document.getElementById('photo-file-input');
  const photoError = document.getElementById('photo-error');
  const photoGrid = document.getElementById('photo-grid');
  const photoEmptyHint = document.getElementById('photo-empty-hint');
  const selectedCountPill = document.getElementById('selected-count-pill');

  const customGifInput = document.getElementById('custom-gif-input');
  const customGifStatus = document.getElementById('custom-gif-status');
  const songModeSelect = document.getElementById('song-mode');
  const customAudioWrap = document.getElementById('custom-audio-wrap');
  const customAudioInput = document.getElementById('custom-audio-input');
  const customAudioStatus = document.getElementById('custom-audio-status');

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

  /**
   * Scales down large camera photos client-side while preserving animated GIFs untouched.
   */
  async function resizeImageIfNeeded(file) {
    if (file.type === 'image/gif') {
      return { blob: file, mimeType: 'image/gif' };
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
      if (scale === 1 && file.size <= 1.2 * 1024 * 1024) {
        return { blob: file, mimeType: file.type || 'image/jpeg' };
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, outType, 0.86));
      return { blob: blob || file, mimeType: outType };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async function uploadAsset(kind, file, preparedBlob, preparedMime) {
    const blob = preparedBlob || file;
    const mimeType = preparedMime || file.type;
    if (blob.size > MAX_FILE_BYTES) {
      throw new Error(`"${file.name}" exceeds the 3 MB upload limit.`);
    }
    const dataBase64 = await fileToBase64(blob);
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, filename: file.name, mimeType, dataBase64 })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Upload failed.');
    }
    return data.fileId;
  }

  function updatePhotoSummary() {
    const selectedCount = uploadedPhotos.filter((p) => p.selected).length;
    if (selectedCountPill) selectedCountPill.textContent = `${selectedCount} selected`;
    if (photoEmptyHint) photoEmptyHint.hidden = uploadedPhotos.length > 0;
  }

  function togglePhotoSelection(fileId, isSelected) {
    const item = uploadedPhotos.find((p) => p.fileId === fileId);
    if (!item) return;
    item.selected = isSelected;
    renderPhotoGrid();
  }

  function removePhoto(fileId) {
    const idx = uploadedPhotos.findIndex((p) => p.fileId === fileId);
    if (idx < 0) return;
    URL.revokeObjectURL(uploadedPhotos[idx].previewUrl);
    uploadedPhotos.splice(idx, 1);
    renderPhotoGrid();
  }

  function renderPhotoGrid() {
    if (!photoGrid) return;
    Array.from(photoGrid.querySelectorAll('.photo-tile')).forEach((n) => n.remove());

    uploadedPhotos.forEach((item) => {
      const tile = document.createElement('div');
      tile.className = `photo-tile${item.selected ? ' is-selected' : ''}`;

      const img = document.createElement('img');
      img.src = item.previewUrl;
      img.alt = item.name;

      const bar = document.createElement('div');
      bar.className = 'photo-tile-bar';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'photo-toggle';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = item.selected;
      checkbox.addEventListener('change', () => togglePhotoSelection(item.fileId, checkbox.checked));
      const labelText = document.createElement('span');
      labelText.textContent = item.selected ? 'Included' : 'Skipped';
      toggleLabel.appendChild(checkbox);
      toggleLabel.appendChild(labelText);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-remove';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => removePhoto(item.fileId));

      bar.appendChild(toggleLabel);
      bar.appendChild(removeBtn);
      tile.appendChild(img);
      tile.appendChild(bar);
      photoGrid.appendChild(tile);
    });
    updatePhotoSummary();
  }

  async function handlePhotoFiles(fileList) {
    showError(photoError, '');
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    if (dropZoneTitle) dropZoneTitle.textContent = 'Uploading your photos...';

    try {
      for (const file of files) {
        if (uploadedPhotos.length >= MAX_PHOTOS) {
          showError(photoError, `Maximum ${MAX_PHOTOS} photos per card.`);
          break;
        }
        if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
          showError(photoError, `"${file.name}" is not a PNG, JPG, WebP, or GIF image.`);
          continue;
        }
        const prepared = await resizeImageIfNeeded(file);
        const fileId = await uploadAsset('photo', file, prepared.blob, prepared.mimeType);
        uploadedPhotos.push({
          fileId,
          name: file.name,
          previewUrl: URL.createObjectURL(prepared.blob),
          selected: true
        });
        renderPhotoGrid();
      }
    } catch (err) {
      showError(photoError, err.message);
    } finally {
      if (dropZoneTitle) dropZoneTitle.textContent = 'Tap to pick photos or drag & drop here';
    }
  }

  if (photoInput) {
    photoInput.addEventListener('change', () => {
      handlePhotoFiles(photoInput.files);
      photoInput.value = '';
    });
  }

  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('is-dragover');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-dragover');
      handlePhotoFiles(e.dataTransfer.files);
    });
  }

  if (customGifInput) {
    customGifInput.addEventListener('change', async () => {
      const file = customGifInput.files && customGifInput.files[0];
      if (!file) return;
      customGifStatus.textContent = 'Uploading sticker...';
      try {
        customGifId = await uploadAsset('sticker', file);
        customGifStatus.textContent = `Sticker added: ${file.name}`;
      } catch (err) {
        customGifId = null;
        customGifStatus.textContent = err.message;
      }
    });
  }

  if (songModeSelect && customAudioWrap) {
    songModeSelect.addEventListener('change', () => {
      customAudioWrap.hidden = songModeSelect.value !== 'custom';
    });
  }

  if (customAudioInput) {
    customAudioInput.addEventListener('change', async () => {
      const file = customAudioInput.files && customAudioInput.files[0];
      if (!file) return;
      customAudioStatus.textContent = 'Uploading song...';
      try {
        customAudioId = await uploadAsset('audio', file);
        customAudioStatus.textContent = `Uploaded: ${file.name}`;
      } catch (err) {
        customAudioId = null;
        customAudioStatus.textContent = err.message;
      }
    });
  }

  if (cardForm) {
    cardForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      showError(formError, '');
      const selectedPhotoIds = uploadedPhotos.filter((p) => p.selected).map((p) => p.fileId);
      if (selectedPhotoIds.length === 0) {
        showError(formError, 'Please upload and keep at least 1 photo checked before generating the link.');
        return;
      }
      const songMode = songModeSelect.value;
      if (songMode === 'custom' && !customAudioId) {
        showError(formError, 'Please upload a custom audio song or switch back to the built-in melody.');
        return;
      }

      const stickerIds = Array.from(document.querySelectorAll('#sticker-choices input:checked')).map((el) => el.value);
      generateBtn.disabled = true;
      generateBtn.textContent = 'Creating Her Link...';

      try {
        const res = await fetch('/api/cards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientName: document.getElementById('recipient-name').value,
            date: document.getElementById('birthday-date').value,
            message: document.getElementById('birthday-message').value,
            wishMessage: document.getElementById('wish-message').value,
            lyrics: document.getElementById('birthday-lyrics').value,
            stickerIds,
            customGifId,
            songMode,
            customAudioId: songMode === 'custom' ? customAudioId : null,
            selectedPhotoIds
          })
        });
        const data = await res.json();
        if (!res.ok) {
          showError(formError, data.error || 'Could not generate birthday card.');
          return;
        }

        const fullUrl = `${window.location.origin}${data.url}`;
        generatedLinkInput.value = fullUrl;
        openCardLink.href = data.url;
        resultPanel.hidden = false;
        const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        resultPanel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      } catch {
        showError(formError, 'Network error while generating birthday card.');
      } finally {
        generateBtn.disabled = false;
        generateBtn.textContent = 'Generate Her Birthday Card Link';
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
