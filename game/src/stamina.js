// stamina.js — the stamina economy: sprinting drains the meter, walking
// restores it, standing still restores it slower, shooting costs a chunk.
// A tired player cannot sprint, so attack building is a choice, not a hold.
import { STAMINA } from './config.js';

/** Apply one frame of stamina change to `player`. */
export function updateStamina(player, isSprinting, isMoving, deltaSeconds) {
  if (isSprinting && isMoving && player.stamina > 0) {
    player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrainPerSecond * deltaSeconds);
  } else if (isMoving) {
    player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.walkRegenPerSecond * deltaSeconds);
  } else {
    player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.idleRegenPerSecond * deltaSeconds);
  }
}

/** A player may sprint only while the meter is above the floor. */
export function canSprint(player) {
  return player.stamina > STAMINA.minToSprint;
}

/** Shooting spends stamina: a tired shot is still possible, just weaker. */
export function spendShotStamina(player) {
  player.stamina = Math.max(0, player.stamina - STAMINA.shootCost);
}

/** Shot power scales with the meter: full stamina hits harder. */
export function shotPowerFactor(player) {
  return 0.75 + 0.25 * (player.stamina / STAMINA.max);
}
