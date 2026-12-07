// audio.js — all sound is synthesized with WebAudio: no audio files, no
// network, no assets. Whistle, kick thump, pass tap and crowd cheer are
// built from oscillators and filtered noise. Every call is guarded, so a
// browser without audio (or a headless playtest) simply stays silent.
export function createAudio() {
  let context = null;
  let cheerGain = null;

  function ensureContext() {
    if (context) return context;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      context = new AudioContextClass();
    } catch {
      context = null;
    }
    return context;
  }

  /** Call from the first user gesture so the browser unlocks sound. */
  function unlock() {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(frequency, durationSeconds, type, gainValue, slideTo) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
      if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + durationSeconds);
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSeconds);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + durationSeconds);
    } catch {
      // Silence is always an acceptable fallback.
    }
  }

  function noiseBurst(durationSeconds, gainValue, filterFrequency) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const length = Math.floor(ctx.sampleRate * durationSeconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFrequency;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSeconds);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
    } catch {
      // Silence is always an acceptable fallback.
    }
  }

  return {
    unlock,
    /** Short low thump when a foot meets the ball. */
    kick(power = 1) {
      tone(150, 0.12, 'sine', 0.25 * power, 55);
    },
    /** Soft tap for a pass. */
    pass() {
      tone(320, 0.07, 'triangle', 0.12, 240);
    },
    /** Two-tone referee whistle: one blast, or three for full time. */
    whistle(blasts = 1) {
      for (let index = 0; index < blasts; index += 1) {
        window.setTimeout(() => tone(2350, 0.32, 'square', 0.06), index * 420);
      }
    },
    /** The crowd roars for 1.8 seconds after a goal. */
    cheer() {
      noiseBurst(1.8, 0.28, 900);
      tone(520, 0.5, 'sawtooth', 0.03, 780);
    },
    /** A soft click for menu and restart actions. */
    click() {
      tone(660, 0.05, 'triangle', 0.08);
    },
  };
}
