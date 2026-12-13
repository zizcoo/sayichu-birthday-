(function () {
  const PRESET_MELODIES = {
    musicbox: {
      wave: 'triangle',
      peak: 0.15,
      notes: [
        [392.0, 320, 0], [392.0, 220, 0], [440.0, 500, 0], [392.0, 500, 0], [523.25, 500, 0], [493.88, 900, 0],
        [392.0, 320, 1], [392.0, 220, 1], [440.0, 500, 1], [392.0, 500, 1], [587.33, 500, 1], [523.25, 900, 1],
        [392.0, 320, 2], [392.0, 220, 2], [783.99, 500, 2], [659.25, 500, 2], [523.25, 500, 2], [493.88, 500, 2], [440.0, 800, 2],
        [698.46, 320, 3], [698.46, 220, 3], [659.25, 500, 3], [523.25, 500, 3], [587.33, 500, 3], [523.25, 1000, 3]
      ]
    },
    tender: {
      wave: 'sine',
      peak: 0.13,
      notes: [
        [261.63, 460, 0], [329.63, 460, 0], [392.0, 460, 0], [493.88, 720, 0],
        [220.0, 460, 1], [261.63, 460, 1], [329.63, 460, 1], [440.0, 720, 1],
        [174.61, 460, 2], [261.63, 460, 2], [349.23, 460, 2], [440.0, 720, 2],
        [196.0, 460, 3], [293.66, 460, 3], [392.0, 520, 3], [493.88, 860, 3]
      ]
    }
  };

  /**
   * Multi-track audio switcher supporting 'bg', 'letter', and 'lyrics' tracks.
   * Opening 'letter' or 'lyrics' pauses 'bg' and plays that section's track; closing resumes 'bg'.
   */
  function createMultiTrackController({ songs, lineCount, onStateChange, onLineChange }) {
    const slotConfigs = Object.assign(
      {
        bg: { mode: 'builtin', preset: 'musicbox', url: null },
        letter: { mode: 'builtin', preset: 'tender', url: null },
        lyrics: { mode: 'builtin', preset: 'musicbox', url: null }
      },
      songs || {}
    );

    let currentTrack = 'bg';
    let playing = false;
    let muted = false;
    let wantActive = false;
    let resumeOnReturn = false;
    let audioCtx = null;
    let noteTimer = null;
    let noteIdx = 0;
    let phraseCycle = 0;
    let customLineTimer = null;
    let customLine = 0;
    const audioElements = {};

    function notifyLine(idx) {
      if (typeof onLineChange === 'function' && lineCount > 0) {
        onLineChange(idx % lineCount);
      }
    }

    function notifyState(nextPlaying) {
      playing = nextPlaying;
      if (typeof onStateChange === 'function') {
        onStateChange(playing, currentTrack);
      }
    }

    function pauseCurrentOutput() {
      if (noteTimer) {
        clearTimeout(noteTimer);
        noteTimer = null;
      }
      if (customLineTimer) {
        clearInterval(customLineTimer);
        customLineTimer = null;
      }
      Object.keys(audioElements).forEach((key) => {
        if (audioElements[key]) audioElements[key].pause();
      });
      if (audioCtx && audioCtx.state === 'running' && typeof audioCtx.suspend === 'function') {
        audioCtx.suspend();
      }
    }

    function playChime(freq, durMs, wave, peak) {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durMs / 1000);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + durMs / 1000 + 0.04);
    }

    function startBuiltinPreset(presetName, trackName) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const preset = PRESET_MELODIES[presetName] || PRESET_MELODIES.musicbox;
      noteIdx = 0;
      notifyState(true);

      function step() {
        if (!playing || muted || currentTrack !== trackName) return;
        const [freq, durMs, lineIdx] = preset.notes[noteIdx];
        if (trackName === 'lyrics' || trackName === 'bg') {
          notifyLine(phraseCycle * 4 + lineIdx);
        }
        playChime(freq, durMs, preset.wave, preset.peak);
        noteIdx = (noteIdx + 1) % preset.notes.length;
        if (noteIdx === 0) phraseCycle += 1;
        noteTimer = setTimeout(step, durMs + 60);
      }
      step();
    }

    function startCustomTrack(trackName, url) {
      if (!audioElements[trackName]) {
        const el = new Audio(url);
        el.loop = true;
        audioElements[trackName] = el;
      }
      const el = audioElements[trackName];
      if (trackName !== 'bg') {
        try { el.currentTime = 0; } catch { /* ignore seek before metadata */ }
      }
      el.play().then(() => {
        const docHidden = typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden');
        if (muted || !wantActive || docHidden || currentTrack !== trackName) {
          el.pause();
          return;
        }
        notifyState(true);
        notifyLine(customLine);
        customLineTimer = setInterval(() => {
          customLine += 1;
          notifyLine(customLine);
        }, 2600);
      }).catch(() => notifyState(false));
    }

    function activateTrack(trackName) {
      const next = slotConfigs[trackName] ? trackName : 'bg';
      if (playing && !muted && currentTrack === next) return;

      pauseCurrentOutput();
      currentTrack = next;
      wantActive = !muted;
      if (muted) {
        notifyState(false);
        return;
      }

      const cfg = slotConfigs[next];
      if (cfg && cfg.mode === 'custom' && cfg.url) {
        startCustomTrack(next, cfg.url);
      } else {
        startBuiltinPreset((cfg && cfg.preset) || (next === 'letter' ? 'tender' : 'musicbox'), next);
      }
    }

    function toggleMute() {
      muted = !muted;
      if (muted) {
        wantActive = false;
        resumeOnReturn = false;
        pauseCurrentOutput();
        notifyState(false);
      } else {
        activateTrack(currentTrack || 'bg');
      }
    }

    function stopAll() {
      wantActive = false;
      pauseCurrentOutput();
      notifyState(false);
    }

    function handleHideOrBlur() {
      if ((playing || wantActive) && !muted) {
        resumeOnReturn = true;
      }
      stopAll();
    }

    function handleShowOrFocus() {
      const isHidden = typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden');
      if (!isHidden && resumeOnReturn && !muted) {
        resumeOnReturn = false;
        activateTrack(currentTrack || 'bg');
      }
    }

    function handlePageExit() {
      resumeOnReturn = false;
      stopAll();
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden || document.visibilityState === 'hidden') handleHideOrBlur();
        else handleShowOrFocus();
      });
      document.addEventListener('freeze', handlePageExit);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', handlePageExit);
      window.addEventListener('beforeunload', handlePageExit);
      window.addEventListener('blur', handleHideOrBlur);
      window.addEventListener('focus', handleShowOrFocus);
    }

    return {
      activateTrack,
      toggleMute,
      stopAll,
      isPlaying: () => playing && !muted,
      isMuted: () => muted,
      getActiveTrack: () => (playing && !muted ? currentTrack : null)
    };
  }

  window.CardAudio = { createMultiTrackController };
})();
