(function () {
  const MELODY = [
    [392.0, 320, 0], [392.0, 220, 0], [440.0, 500, 0], [392.0, 500, 0], [523.25, 500, 0], [493.88, 900, 0],
    [392.0, 320, 1], [392.0, 220, 1], [440.0, 500, 1], [392.0, 500, 1], [587.33, 500, 1], [523.25, 900, 1],
    [392.0, 320, 2], [392.0, 220, 2], [783.99, 500, 2], [659.25, 500, 2], [523.25, 500, 2], [493.88, 500, 2], [440.0, 800, 2],
    [698.46, 320, 3], [698.46, 220, 3], [659.25, 500, 3], [523.25, 500, 3], [587.33, 500, 3], [523.25, 1000, 3]
  ];

  /**
   * Creates a Birthday Song player with idempotent auto-start() for envelope tap gestures.
   */
  function createBirthdayPlayer({ songMode, customAudioUrl, lineCount, onStateChange, onLineChange }) {
    let playing = false;
    let audioCtx = null;
    let noteTimer = null;
    let noteIdx = 0;
    let phraseCycle = 0;
    let customAudio = null;
    let customLineTimer = null;
    let customLine = 0;

    function notifyLine(idx) {
      if (typeof onLineChange === 'function' && lineCount > 0) {
        onLineChange(idx % lineCount);
      }
    }

    function setPlaying(next) {
      playing = next;
      if (typeof onStateChange === 'function') onStateChange(playing);
    }

    function playChime(freq, durMs) {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durMs / 1000);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + durMs / 1000 + 0.03);
    }

    function stepMelody() {
      if (!playing) return;
      const [freq, durMs, lineIdx] = MELODY[noteIdx];
      notifyLine(phraseCycle * 4 + lineIdx);
      playChime(freq, durMs);
      noteIdx = (noteIdx + 1) % MELODY.length;
      if (noteIdx === 0) phraseCycle += 1;
      noteTimer = setTimeout(stepMelody, durMs + 55);
    }

    function startBuiltin() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      setPlaying(true);
      stepMelody();
    }

    function stopBuiltin() {
      if (noteTimer) {
        clearTimeout(noteTimer);
        noteTimer = null;
      }
      setPlaying(false);
    }

    function startCustom() {
      if (!customAudio) {
        customAudio = new Audio(customAudioUrl);
        customAudio.loop = true;
      }
      customAudio.play().then(() => {
        setPlaying(true);
        notifyLine(customLine);
        if (customLineTimer) clearInterval(customLineTimer);
        customLineTimer = setInterval(() => {
          customLine += 1;
          notifyLine(customLine);
        }, 2800);
      }).catch(() => setPlaying(false));
    }

    function stopCustom() {
      if (customAudio) customAudio.pause();
      if (customLineTimer) {
        clearInterval(customLineTimer);
        customLineTimer = null;
      }
      setPlaying(false);
    }

    function start() {
      if (playing) return;
      if (songMode === 'custom' && customAudioUrl) startCustom();
      else startBuiltin();
    }

    function stop() {
      if (!playing) return;
      if (songMode === 'custom' && customAudioUrl) stopCustom();
      else stopBuiltin();
    }

    function toggle() {
      if (playing) stop();
      else start();
    }

    return {
      start,
      stop,
      toggle,
      isPlaying: () => playing
    };
  }

  window.CardAudio = { createBirthdayPlayer };
})();
