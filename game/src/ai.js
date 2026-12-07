// ai.js — the brains of the nine players you do not control: pressing,
// zonal cover, keepers glued to their line, and teammates finding space
// for the passing triangle. Decisions are steering targets recomputed from
// the state every frame, so the same state always plays the same way.
// The autopilot at the bottom drives the home player for staged shots and
// headless playtests, using the same intent shape as the keyboard.
import { AI, FORMATION_AWAY, FORMATION_HOME, PITCH } from './config.js';
import { attackedGoalCentre } from './physics.js';
import { emptyIntent } from './input.js';

function formationAnchor(player, indexInTeam) {
  const formation = player.team === 0 ? FORMATION_HOME : FORMATION_AWAY;
  const spot = formation[indexInTeam];
  return {
    x: PITCH.x + spot.x * PITCH.width,
    y: PITCH.y + spot.y * PITCH.height,
  };
}

function ownGoalX(team) {
  return team === 0 ? PITCH.x : PITCH.x + PITCH.width;
}

function distanceToBall(player, ball) {
  return Math.hypot(player.x - ball.x, player.y - ball.y);
}

function teamPlayers(state, team) {
  const list = [];
  for (let index = 0; index < state.players.length; index += 1) {
    if (state.players[index].team === team) list.push({ player: state.players[index], index });
  }
  return list;
}

/** The keeper shadows the ball along his own goal line. */
function keeperTarget(keeper, ball) {
  const centreY = PITCH.y + PITCH.height / 2;
  const lineX = ownGoalX(keeper.team) + (keeper.team === 0 ? AI.keeperLineOffset : -AI.keeperLineOffset);
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  if (ballSpeed > 420) {
    // A shot is already flying: the keeper is committed where he stands
    // and cannot teleport across the mouth. Corner shots beat him;
    // straight shots at his chest do not.
    return { x: lineX, y: keeper.y };
  }
  const ballComing = keeper.team === 0 ? ball.vx > 260 : ball.vx < -260;
  const rush = ballComing && Math.abs(ball.x - ownGoalX(keeper.team)) < 320 ? 26 : 0;
  const targetY = centreY + (ball.y - centreY) * 0.45;
  return {
    x: lineX + (keeper.team === 0 ? rush : -rush),
    y: Math.max(centreY - 92, Math.min(centreY + 92, targetY)),
  };
}

/** The best pass: the most open teammate, weighted toward the attack. */
export function choosePassTarget(state, passerIndex) {
  const passer = state.players[passerIndex];
  const goal = attackedGoalCentre(passer.team);
  let best = -1;
  let bestScore = -Infinity;
  const mates = teamPlayers(state, passer.team);
  for (const { player, index } of mates) {
    if (index === passerIndex) continue;
    let nearestOpponent = Infinity;
    for (const { player: opponent } of teamPlayers(state, 1 - passer.team)) {
      nearestOpponent = Math.min(nearestOpponent, Math.hypot(player.x - opponent.x, player.y - opponent.y));
    }
    const forward = passer.team === 0 ? player.x - passer.x : passer.x - player.x;
    const towardGoal = Math.hypot(player.x - goal.x, player.y - goal.y);
    const score = nearestOpponent * 1.4 + forward * 0.5 - towardGoal * 0.12;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best;
}

/**
 * One AI step: steer every non-controlled player toward a target and set
 * `player.aiAction` to 'pass' | 'shoot' | null for the ball carrier.
 * Keepers, pressers, cover players and support runners each get a target.
 */
export function thinkAi(state, deltaSeconds, rng) {
  const ball = state.ball;
  const owner = ball.owner >= 0 ? state.players[ball.owner] : null;
  state.aiTimer = (state.aiTimer ?? 0) - deltaSeconds;
  const rethink = state.aiTimer <= 0;
  if (rethink) state.aiTimer = AI.thinkIntervalSeconds;

  for (let index = 0; index < state.players.length; index += 1) {
    const player = state.players[index];
    if (player.controlled) continue;
    const indexInTeam = teamPlayers(state, player.team).findIndex((entry) => entry.index === index);
    let target;
    player.aiAction = null;

    if (owner === player) {
      // Carrying the ball: drive at the goal you attack, converging on
      // its centre line so a shot, when it comes, is on target. A keeper
      // with the ball stays home — he distributes, he never dribbles out.
      if (player.role === 'keeper') {
        target = keeperTarget(player, ball);
      } else {
        const goal = attackedGoalCentre(player.team);
        // Keep the approach angle: a carrier arriving wide shoots at the
        // far corner, a carrier arriving central shoots at the keeper.
        target = { x: goal.x, y: goal.y + (player.y - goal.y) * 0.55 };
      }
    } else if (player.role === 'keeper') {
      target = keeperTarget(player, ball);
    } else if (owner && owner.team !== player.team) {
      // Defending: the nearest outfield player presses the carrier, the
      // next cuts the lane to goal, the rest drop to their anchors.
      const defenders = teamPlayers(state, player.team).filter((entry) => entry.player.role !== 'keeper');
      const sorted = [...defenders].sort((a, b) => distanceToBall(a.player, ball) - distanceToBall(b.player, ball));
      const rank = sorted.findIndex((entry) => entry.index === index);
      if (rank === 0) {
        target = { x: ball.x, y: ball.y };
      } else if (rank === 1) {
        target = {
          x: (ball.x + ownGoalX(player.team)) / 2,
          y: (ball.y + (PITCH.y + PITCH.height / 2)) / 2,
        };
      } else {
        const anchor = formationAnchor(player, indexInTeam);
        target = {
          x: anchor.x + (ball.x - anchor.x) * 0.18,
          y: anchor.y + (ball.y - anchor.y) * 0.18,
        };
      }
    } else if (owner && owner.team === player.team) {
      // Supporting: spread into a triangle ahead of the ball.
      const anchor = formationAnchor(player, indexInTeam);
      const forward = player.team === 0 ? 1 : -1;
      const push = owner === player ? 0 : AI.supportSpread;
      target = {
        x: Math.max(PITCH.x + 30, Math.min(PITCH.x + PITCH.width - 30, anchor.x + forward * push * 0.45 + (ball.x - anchor.x) * 0.22)),
        y: Math.max(PITCH.y + 30, Math.min(PITCH.y + PITCH.height - 30, anchor.y + (ball.y - anchor.y) * 0.28)),
      };
      // The striker runs the channel when the ball is up the pitch —
      // but never into the six-yard box: crowding the line only feeds
      // point-blank shots the keeper swallows.
      if (player.role === 'striker') {
        const attackingHalf = player.team === 0 ? ball.x > PITCH.x + PITCH.width * 0.55 : ball.x < PITCH.x + PITCH.width * 0.45;
        if (attackingHalf) {
          const runX = ball.x + forward * 120;
          target = {
            x: Math.max(PITCH.x + 140, Math.min(PITCH.x + PITCH.width - 140, runX)),
            y: ball.y + (player.y < ball.y ? -90 : 90),
          };
        }
      }
    } else {
      // Loose ball: the nearest player on each team chases it — and so
      // does the intended receiver of a pass, so passes get met, not watched.
      const chasers = teamPlayers(state, player.team).filter((entry) => entry.player.role !== 'keeper');
      const sorted = [...chasers].sort((a, b) => distanceToBall(a.player, ball) - distanceToBall(b.player, ball));
      const rank = sorted.findIndex((entry) => entry.index === index);
      const isReceiver = state.passTarget === index;
      target = rank === 0 || isReceiver ? { x: ball.x, y: ball.y } : formationAnchor(player, indexInTeam);
    }

    player.aiTargetX = target.x;
    player.aiTargetY = target.y;

    // The away carrier decides: shoot in range, pass when pressed — and
    // punish a team that does not press: a clean look from distance is a shot.
    // Too close to the line he cuts back instead: a point-blank shot starts
    // inside the keeper's reach and can never beat him.
    if (owner === player && player.team === 1 && rethink) {
      const goal = attackedGoalCentre(1);
      const goalDistance = Math.hypot(ball.x - goal.x, ball.y - goal.y);
      const nearestDefender = Math.min(...teamPlayers(state, 0).map((entry) => distanceToBall(entry.player, ball)));
      if (goalDistance <= 110) player.aiAction = 'pass';
      else if (goalDistance < 300 && Math.abs(ball.y - goal.y) < 150) player.aiAction = 'shoot';
      else if (nearestDefender > 90 && goalDistance < 420 && Math.abs(ball.y - goal.y) < 200) player.aiAction = 'shoot';
      else if (nearestDefender < 46 && rng() < 0.75) player.aiAction = 'pass';
    }
  }
}

/** Steering for one AI player: direction toward its target, sprint or not. */
export function aiSteering(player) {
  const dx = (player.aiTargetX ?? player.x) - player.x;
  const dy = (player.aiTargetY ?? player.y) - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 6) return { moveX: 0, moveY: 0, sprint: false };
  const chasing = player.role !== 'keeper' && distance > 120;
  return { moveX: dx / distance, moveY: dy / distance, sprint: chasing };
}

/**
 * Autopilot for the home player: chase the ball, carry it upfield, pass
 * when pressed, shoot in range. Used by staged shots and headless tests.
 */
export function autopilotInput(state, rng) {
  const intent = emptyIntent();
  const controlled = state.players.find((player) => player.controlled);
  if (!controlled) return intent;
  const ball = state.ball;
  const owner = ball.owner >= 0 ? state.players[ball.owner] : null;
  const goal = attackedGoalCentre(0);

  if (owner === controlled) {
    const goalDistance = Math.hypot(ball.x - goal.x, ball.y - goal.y);
    const nearestOpponent = Math.min(...teamPlayers(state, 1).map((entry) => Math.hypot(entry.player.x - ball.x, entry.player.y - ball.y)));
    if (goalDistance < 110) {
      // Too close to shoot past the keeper: cut back to a teammate.
      intent.pass = true;
      return intent;
    }
    if (goalDistance < 300 && Math.abs(ball.y - goal.y) < 170) {
      intent.shoot = true;
      return intent;
    }
    if (nearestOpponent < 55 && rng() < 0.6) {
      intent.pass = true;
      return intent;
    }
    const dx = goal.x - ball.x;
    // Attack at an angle: keep half the lateral offset so the shot comes
    // from wide and aims at the far corner, not straight at the keeper.
    const dy = (goal.y + (ball.y - goal.y) * 0.5) - ball.y;
    const length = Math.hypot(dx, dy) || 1;
    intent.moveX = dx / length;
    intent.moveY = dy / length;
    intent.sprint = controlled.stamina > 45;
    return intent;
  }

  const dx = ball.x - controlled.x;
  const dy = ball.y - controlled.y;
  const length = Math.hypot(dx, dy) || 1;
  intent.moveX = dx / length;
  intent.moveY = dy / length;
  intent.sprint = length > 160 && controlled.stamina > 40;
  return intent;
}
