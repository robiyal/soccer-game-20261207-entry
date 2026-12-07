// crowd.js — the stands: a base murmur, a wave that rolls with the clock,
// and a full jump when a goal goes in. Energy is a 0..1 number the
// renderer turns into bouncing fans; it decays back to the base level.
const BASE_ENERGY = 0.25;
const GOAL_ENERGY = 1;
const DECAY_PER_SECOND = 0.22;

/** Raise the stands to full voice: call on every goal. */
export function exciteCrowd(state) {
  state.crowdEnergy = GOAL_ENERGY;
}

/** Let the noise settle back toward the base murmur. */
export function updateCrowd(state, deltaSeconds) {
  state.crowdEnergy = Math.max(BASE_ENERGY, state.crowdEnergy - DECAY_PER_SECOND * deltaSeconds);
  if (state.screen === 'result' && state.winner >= 0) {
    state.crowdEnergy = Math.max(state.crowdEnergy, 0.7);
  }
}
