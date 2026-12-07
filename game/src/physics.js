// physics.js — the ball and the bodies: friction, wall bounces, goal-post
// bounces, goal-line detection, trapping, passing and shooting. Arcade
// rules on purpose: the ball bounces off the pitch edges except inside a
// goal mouth, so play never stops for a throw-in in a two-minute match.
import { BALL, GOAL, PITCH, PLAYER } from './config.js';

/** Centre of the goal a team attacks: team 0 attacks right, team 1 left. */
export function attackedGoalCentre(team) {
  const centreY = PITCH.y + PITCH.height / 2;
  return team === 0
    ? { x: PITCH.x + PITCH.width, y: centreY }
    : { x: PITCH.x, y: centreY };
}

/** Is the ball inside the goal mouth vertically? */
function insideGoalMouth(y) {
  const centreY = PITCH.y + PITCH.height / 2;
  return Math.abs(y - centreY) < GOAL.halfHeight - BALL.goalCheckMargin;
}

/**
 * Move the ball one frame. Returns the scoring team (0 or 1) when the ball
 * crosses a goal line inside the mouth, otherwise -1. Posts bounce the
 * ball; the top and bottom touchlines bounce it back into play.
 */
export function updateBall(ball, deltaSeconds) {
  ball.x += ball.vx * deltaSeconds;
  ball.y += ball.vy * deltaSeconds;
  ball.z += ball.vz * deltaSeconds;
  if (ball.z > 0) {
    ball.vz -= 260 * deltaSeconds;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  // Rolling friction: BALL.friction is the speed fraction kept per second.
  const friction = Math.pow(BALL.friction, deltaSeconds);
  ball.vx *= friction;
  ball.vy *= friction;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }

  // Top and bottom touchlines: always a bounce.
  if (ball.y < PITCH.y + BALL.radius) {
    ball.y = PITCH.y + BALL.radius;
    ball.vy = Math.abs(ball.vy) * 0.72;
  }
  if (ball.y > PITCH.y + PITCH.height - BALL.radius) {
    ball.y = PITCH.y + PITCH.height - BALL.radius;
    ball.vy = -Math.abs(ball.vy) * 0.72;
  }

  const centreY = PITCH.y + PITCH.height / 2;
  // Goal posts: the two hard points on each goal line bounce the ball.
  for (const goalX of [PITCH.x, PITCH.x + PITCH.width]) {
    for (const postY of [centreY - GOAL.halfHeight, centreY + GOAL.halfHeight]) {
      const dx = ball.x - goalX;
      const dy = ball.y - postY;
      const distance = Math.hypot(dx, dy);
      const minDistance = BALL.radius + GOAL.postRadius;
      if (distance > 0 && distance < minDistance) {
        const pushX = (dx / distance) * (minDistance - distance);
        const pushY = (dy / distance) * (minDistance - distance);
        ball.x += pushX;
        ball.y += pushY;
        const dot = (ball.vx * dx + ball.vy * dy) / distance;
        if (dot < 0) {
          ball.vx -= 2 * dot * (dx / distance);
          ball.vy -= 2 * dot * (dy / distance);
          ball.vx *= 0.8;
          ball.vy *= 0.8;
        }
      }
    }
  }

  // Goal lines: inside the mouth is a goal, outside it a bounce.
  // Team 1 attacks the left goal, team 0 the right one.
  if (ball.x < PITCH.x - BALL.radius) {
    if (insideGoalMouth(ball.y)) return 1;
    ball.x = PITCH.x - BALL.radius;
    ball.vx = Math.abs(ball.vx) * 0.72;
  }
  if (ball.x > PITCH.x + PITCH.width + BALL.radius) {
    if (insideGoalMouth(ball.y)) return 0;
    ball.x = PITCH.x + PITCH.width + BALL.radius;
    ball.vx = -Math.abs(ball.vx) * 0.72;
  }
  return -1;
}

/** Accelerate a player toward `direction` (unit vector) at `speed`. */
export function movePlayer(player, directionX, directionY, speed, deltaSeconds) {
  player.vx += directionX * PLAYER.acceleration * deltaSeconds;
  player.vy += directionY * PLAYER.acceleration * deltaSeconds;
  const currentSpeed = Math.hypot(player.vx, player.vy);
  const cap = Math.max(speed, currentSpeed * 0.98);
  if (currentSpeed > cap) {
    player.vx = (player.vx / currentSpeed) * cap;
    player.vy = (player.vy / currentSpeed) * cap;
  }
  player.x += player.vx * deltaSeconds;
  player.y += player.vy * deltaSeconds;
  player.vx *= Math.pow(PLAYER.friction, deltaSeconds * 60);
  player.vy *= Math.pow(PLAYER.friction, deltaSeconds * 60);
  player.x = Math.max(PITCH.x + 14, Math.min(PITCH.x + PITCH.width - 14, player.x));
  player.y = Math.max(PITCH.y + 14, Math.min(PITCH.y + PITCH.height - 14, player.y));
}

/** Keep the ball glued slightly ahead of its owner while dribbling. */
export function dribbleBall(ball, owner) {
  const speed = Math.hypot(owner.vx, owner.vy);
  const facingX = speed > 30 ? owner.vx / speed : (owner.team === 0 ? 1 : -1);
  const facingY = speed > 30 ? owner.vy / speed : 0;
  ball.x = owner.x + facingX * (BALL.trapDistance - 4);
  ball.y = owner.y + facingY * (BALL.trapDistance - 4);
  // A dribbled ball never crosses the goal line on its own: the line is
  // crossed by a shot, not by walking the ball over it.
  ball.x = Math.max(PITCH.x + 2, Math.min(PITCH.x + PITCH.width - 2, ball.x));
  ball.y = Math.max(PITCH.y + 2, Math.min(PITCH.y + PITCH.height - 2, ball.y));
  ball.vx = owner.vx * 0.9;
  ball.vy = owner.vy * 0.9;
  ball.z = 0;
  ball.vz = 0;
}

/** A pass: the ball leaves the owner toward a teammate, leading the run. */
export function passBall(ball, fromPlayer, targetPlayer) {
  const leadX = targetPlayer.x + targetPlayer.vx * 0.25;
  const leadY = targetPlayer.y + targetPlayer.vy * 0.25;
  const dx = leadX - ball.x;
  const dy = leadY - ball.y;
  const distance = Math.max(1, Math.hypot(dx, dy));
  const power = Math.min(PLAYER.passPower, 240 + distance * 0.9);
  ball.vx = (dx / distance) * power;
  ball.vy = (dy / distance) * power;
  ball.vz = 0;
  ball.owner = -1;
  fromPlayer.vx *= 0.4;
  fromPlayer.vy *= 0.4;
}

/** A shot: hard, toward the attacked goal, lifting off the grass.
 * `aimY` places the shot inside (or just outside) the mouth: callers aim
 * at the corner farthest from the keeper, with a spread that grows with
 * distance, so a long shot can miss the mouth entirely. Without an aim,
 * the shot follows the shooter's position and motion across the goal. */
export function shootBall(ball, shooter, powerFactor, aimY = null) {
  const goal = attackedGoalCentre(shooter.team);
  if (aimY === null) {
    const mouthHalf = GOAL.halfHeight - 26;
    const aimOffset = (shooter.y - goal.y) * 0.45 + shooter.vy * 0.1;
    aimY = goal.y + Math.max(-mouthHalf, Math.min(mouthHalf, aimOffset));
  }
  const dx = goal.x - ball.x;
  const dy = aimY - ball.y;
  const distance = Math.max(1, Math.hypot(dx, dy));
  const power = Math.min(BALL.maxSpeed, PLAYER.shootPower * powerFactor);
  ball.vx = (dx / distance) * power;
  ball.vy = (dy / distance) * power;
  ball.vz = BALL.liftOnShot * powerFactor;
  ball.owner = -1;
}

/**
 * A free ball within trap distance is trapped by the nearest player.
 * The kicker cannot re-trap their own pass or shot until `excludeUntil`
 * passes — but every other player, keeper included, may trap at once.
 * Keepers reach further (64 px) than outfield players (50 px), so a
 * well-covered shot is saved instead of sailing through the keeper.
 * Returns the trapping player index, or -1 when nobody is close enough.
 */
export function tryTrapBall(ball, players, excludeIndex, excludeUntil, nowSeconds) {
  let best = -1;
  let bestDistance = Infinity;
  for (let index = 0; index < players.length; index += 1) {
    if (index === excludeIndex && nowSeconds < excludeUntil) continue;
    const player = players[index];
    // A keeper catches a slow ball easily, but a 700 px/s shot has to be
    // nearly at his body: his reach shrinks against fast balls.
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const reach = player.role === 'keeper'
      ? (ballSpeed > 420 ? BALL.trapDistance + 18 : BALL.trapDistance + 36)
      : BALL.trapDistance + 22;
    const distance = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (distance < reach && distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  if (best >= 0) {
    ball.owner = best;
    ball.vx = 0;
    ball.vy = 0;
  }
  return best;
}
