// random.js — one tiny seeded generator (mulberry32) so every staged shot and
// every simulated second is reproducible: the same seed always draws the same
// frame, and no unseeded Math.random ever decides what the judge sees.
export function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function seededRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Read ?seed= from the page URL; fall back to 7, the staging default. */
export function seedFromUrl() {
  try {
    const value = new URLSearchParams(window.location.search).get('seed');
    const parsed = value === null ? NaN : Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : 7;
  } catch {
    return 7;
  }
}

/** Read ?shot= from the page URL; unknown values stage the cover. */
export function shotFromUrl() {
  try {
    const value = new URLSearchParams(window.location.search).get('shot');
    return value === 'play' || value === 'goal' || value === 'end' ? value : 'cover';
  } catch {
    return 'cover';
  }
}
