(function () {
  'use strict';

  const DB_NAME = 'bday_upload_draft_v1';
  const STORE_NAME = 'drafts';
  const DRAFT_KEY = 'active_card_draft';
  let saveTimer = null;

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
    });
  }

  async function saveDraftRecord(record) {
    try {
      const db = await openDb();
      if (!db) return false;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record, DRAFT_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return true;
    } catch (err) {
      console.warn('[draftStore] save skipped:', err && err.message);
      return false;
    }
  }

  async function loadDraftRecord() {
    try {
      const db = await openDb();
      if (!db) return null;
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const getReq = tx.objectStore(STORE_NAME).get(DRAFT_KEY);
        getReq.onsuccess = () => resolve(getReq.result || null);
        getReq.onerror = () => reject(getReq.error);
      });
      db.close();
      return result;
    } catch (err) {
      console.warn('[draftStore] load skipped:', err && err.message);
      return null;
    }
  }

  async function clearDraftRecord() {
    try {
      const db = await openDb();
      if (!db) return;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(DRAFT_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (err) {
      console.warn('[draftStore] clear skipped:', err && err.message);
    }
  }

  function readFormFields() {
    const val = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const checkedTheme = document.querySelector('input[name="card-theme"]:checked');
    const stickerIds = Array.from(document.querySelectorAll('#sticker-choices input:checked')).map((el) => el.value);
    return {
      recipientName: val('recipient-name'),
      date: val('birthday-date'),
      theme: checkedTheme ? checkedTheme.value : 'neon-rgb',
      labelLetter: val('label-letter'),
      labelLyrics: val('label-lyrics'),
      labelScrapbook: val('label-scrapbook'),
      labelWish: val('label-wish'),
      letterCaption: val('letter-photo-caption'),
      wishCaption: val('wish-photo-caption'),
      message: val('birthday-message'),
      lyrics: val('birthday-lyrics'),
      wishMessage: val('wish-message'),
      songBgMode: val('song-bg-mode'),
      songLetterMode: val('song-letter-wrap') !== null ? val('song-letter-mode') : 'builtin',
      songLyricsMode: val('song-lyrics-mode'),
      stickerIds
    };
  }

  function applyFormFields(fields) {
    if (!fields || typeof fields !== 'object') return;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el && typeof v === 'string') el.value = v;
    };
    setVal('recipient-name', fields.recipientName);
    setVal('birthday-date', fields.date);
    setVal('label-letter', fields.labelLetter);
    setVal('label-lyrics', fields.labelLyrics);
    setVal('label-scrapbook', fields.labelScrapbook);
    setVal('label-wish', fields.labelWish);
    setVal('letter-photo-caption', fields.letterCaption);
    setVal('wish-photo-caption', fields.wishCaption);
    setVal('birthday-message', fields.message);
    setVal('birthday-lyrics', fields.lyrics);
    setVal('wish-message', fields.wishMessage);

    if (fields.theme) {
      const radio = document.querySelector(`input[name="card-theme"][value="${fields.theme}"]`);
      if (radio) radio.checked = true;
    }
    if (Array.isArray(fields.stickerIds)) {
      document.querySelectorAll('#sticker-choices input[type="checkbox"]').forEach((cb) => {
        cb.checked = fields.stickerIds.includes(cb.value);
      });
    }
    [
      ['song-bg-mode', 'song-bg-wrap', fields.songBgMode],
      ['song-letter-mode', 'song-letter-wrap', fields.songLetterMode],
      ['song-lyrics-mode', 'song-lyrics-wrap', fields.songLyricsMode]
    ].forEach(([modeId, wrapId, modeVal]) => {
      if (typeof modeVal === 'string') {
        setVal(modeId, modeVal);
        const wrap = document.getElementById(wrapId);
        if (wrap) wrap.hidden = modeVal !== 'custom';
      }
    });
  }

  function serializeList(list) {
    return (list || []).map((item) => ({
      fileId: item.fileId || '',
      name: item.name || 'photo',
      caption: item.caption || '',
      mimeType: item.mimeType || (item.blob && item.blob.type) || 'image/webp',
      previewKind: item.previewKind || 'image',
      blob: item.blob || null
    }));
  }

  function serializeSingle(entry) {
    if (!entry) return null;
    return {
      fileId: entry.fileId || '',
      name: entry.name || 'photo',
      mimeType: entry.mimeType || (entry.blob && entry.blob.type) || 'image/webp',
      blob: entry.blob || null
    };
  }

  function hydrateList(savedList, targetList) {
    targetList.length = 0;
    (savedList || []).forEach((item) => {
      if (!item || !item.blob) return;
      targetList.push({
        fileId: item.fileId || '',
        name: item.name || 'photo',
        caption: item.caption || '',
        mimeType: item.mimeType || item.blob.type || 'image/webp',
        previewKind: item.previewKind || 'image',
        blob: item.blob,
        previewUrl: item.previewKind === 'lottie' ? '' : URL.createObjectURL(item.blob)
      });
    });
  }

  function scheduleStudioSave(ctx) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveDraftRecord({
        updatedAt: Date.now(),
        fields: readFormFields(),
        cubePhotos: serializeList(ctx.cubePhotos),
        scrapbookPhotos: serializeList(ctx.scrapbookPhotos),
        memoryPhotos: serializeList(ctx.memoryPhotos),
        letterPhoto: serializeSingle(ctx.singleSlots.letter),
        wishPhoto: serializeSingle(ctx.singleSlots.wish),
        customStickers: serializeList(ctx.customStickers),
        songs: {
          bg: { fileId: ctx.songSlots.bg, name: ctx.songNames.bg, blob: ctx.songFiles.bg },
          letter: { fileId: ctx.songSlots.letter, name: ctx.songNames.letter, blob: ctx.songFiles.letter },
          lyrics: { fileId: ctx.songSlots.lyrics, name: ctx.songNames.lyrics, blob: ctx.songFiles.lyrics }
        }
      });
    }, 350);
  }

  async function attachStudio(ctx) {
    const form = document.getElementById('card-form');
    const bar = document.getElementById('draft-restored-bar');
    const clearBtn = document.getElementById('clear-draft-btn');

    if (form) {
      form.addEventListener('input', () => scheduleStudioSave(ctx));
      form.addEventListener('change', () => scheduleStudioSave(ctx));
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        if (!window.confirm('Clear all saved draft photos and text on this device?')) return;
        await clearDraftRecord();
        window.location.reload();
      });
    }

    const saved = await loadDraftRecord();
    if (!saved) return;

    const hasMedia =
      (saved.cubePhotos && saved.cubePhotos.length > 0) ||
      (saved.scrapbookPhotos && saved.scrapbookPhotos.length > 0) ||
      (saved.memoryPhotos && saved.memoryPhotos.length > 0) ||
      Boolean(saved.letterPhoto && saved.letterPhoto.blob) ||
      Boolean(saved.wishPhoto && saved.wishPhoto.blob) ||
      (saved.customStickers && saved.customStickers.length > 0);

    applyFormFields(saved.fields);
    hydrateList(saved.cubePhotos, ctx.cubePhotos);
    hydrateList(saved.scrapbookPhotos, ctx.scrapbookPhotos);
    hydrateList(saved.memoryPhotos, ctx.memoryPhotos);
    hydrateList(saved.customStickers, ctx.customStickers);

    ['letter', 'wish'].forEach((slotKey) => {
      const s = slotKey === 'letter' ? saved.letterPhoto : saved.wishPhoto;
      if (s && s.blob) {
        ctx.singleSlots[slotKey] = {
          fileId: s.fileId || '',
          name: s.name || 'photo',
          mimeType: s.mimeType || s.blob.type || 'image/webp',
          blob: s.blob,
          previewUrl: URL.createObjectURL(s.blob)
        };
      }
    });

    if (saved.songs) {
      ['bg', 'letter', 'lyrics'].forEach((k) => {
        const sg = saved.songs[k];
        if (sg && sg.blob) {
          ctx.songSlots[k] = sg.fileId || null;
          ctx.songFiles[k] = sg.blob;
          ctx.songNames[k] = sg.name || `${k}.mp3`;
          const st = document.getElementById(`song-${k}-status`);
          if (st) {
            st.style.color = '#15803d';
            st.textContent = `Song ready: ${ctx.songNames[k]}`;
          }
        }
      });
    }

    ctx.renderAll();
    if (bar && hasMedia) bar.hidden = false;
  }

  window.BdayDraft = {
    saveDraftRecord,
    loadDraftRecord,
    clearDraftRecord,
    readFormFields,
    applyFormFields,
    scheduleStudioSave,
    attachStudio
  };
})();
