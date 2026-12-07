// match.js — the state machine: kickoff, play, goal freeze, full time,
// penalty shootout, result. It owns the clock, the score, possession
// switching and the penalty sequence; physics moves bodies, AI steers
// players, render draws — this file decides what phase the match is in.
//
// Player order is team-major: home 0..4 (keeper, defender, defender,
// midfielder, striker), away 5..9 in the same roles. The human always
// controls a home player.
import {
  FORMATION_AWAY,
  FORMATION_HOME,
  GOAL,
  GOAL_FREEZE_SECONDS,
  KICKOFF_FREEZE_SECONDS,
  MATCH_SECONDS,
  PENALTY,
  PITCH,
  PLAYER,
  TEAMS,
} from './config.js';
import { aiSteering, choosePassTarget, thinkAi } from './ai.js';
import { exciteCrowd, updateCrowd } from './crowd.js';
import {
  attackedGoalCentre,
  dribbleBall,
  movePlayer,
  passBall,
  shootBall,
  tryTrapBall,
  updateBall,
} from './physics.js';
import { canSprint, shotPowerFactor, spendShotStamina, updateStamina } from './stamina.js';

const HOME_MIDFIELDER = 3;
const AWAY_MIDFIELDER = 8;
const HOME_STRIKER = 4;

function makePlayer(team, num, formationSpot, role) {
  return {
    team,
    num,
    x: PITCH.x + formationSpot.x * PITCH.width,
    y: PITCH.y + formationSpot.y * PITCH.height,
    vx: 0,
    vy: 0,
    stamina: 100,
    controlled: false,
    role,
    aiTargetX: 0,
    aiTargetY: 0,
    aiAction: null,
  };
}

function buildPlayers() {
  const roles = ['keeper', 'defender', 'defender', 'midfielder', 'striker'];
  const players = [];
  for (let index = 0; index < 5; index += 1) {
    players.push(makePlayer(0, index + 1, FORMATION_HOME[index], roles[index]));
  }
  for (let index = 0; index < 5; index += 1) {
    players.push(makePlayer(1, index + 1, FORMATION_AWAY[index], roles[index]));
  }
  return players;
}

/** A fresh match: kickoff, 0-0, two minutes on the clock. */
export function createMatchState() {
  const state = {
    screen: 'play',
    phase: 'kickoff',
    clockSeconds: MATCH_SECONDS,
    score: [0, 0],
    players: buildPlayers(),
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, owner: HOME_MIDFIELDER },
    passTarget: -1,
    goalBannerSeconds: 0,
    goalTeam: -1,
    crowdEnergy: 0.25,
    timeSeconds: 0,
    hint: 'WASD GERAK  ·  SPASI PASSING  ·  SHIFT SPRINT  ·  J TEMBAK',
    penalty: null,
    winner: -1,
    kickoffTimer: KICKOFF_FREEZE_SECONDS,
    goalTimer: 0,
    aiTimer: 0,
    lastKickerIndex: -1,
    lastKickUntil: 0,
    lastKickTeam: -1,
    prevOwnerIndex: HOME_MIDFIELDER,
    ownerSinceSeconds: 0,
    goalLog: [],
    shotLog: [],
  };
  resetForKickoff(state, 0);
  return state;
}

/** Place both teams for a kickoff; `team` takes the ball at the centre. */
export function resetForKickoff(state, team) {
  const spots = [FORMATION_HOME, FORMATION_AWAY];
  for (let index = 0; index < 10; index += 1) {
    const player = state.players[index];
    const spot = spots[player.team][player.team === 0 ? index : index - 5];
    player.x = PITCH.x + spot.x * PITCH.width;
    player.y = PITCH.y + spot.y * PITCH.height;
    player.vx = 0;
    player.vy = 0;
    player.aiAction = null;
  }
  state.ball.x = PITCH.x + PITCH.width / 2;
  state.ball.y = PITCH.y + PITCH.height / 2;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.z = 0;
  state.ball.vz = 0;
  state.ball.owner = team === 0 ? HOME_MIDFIELDER : AWAY_MIDFIELDER;
  state.phase = 'kickoff';
  state.kickoffTimer = KICKOFF_FREEZE_SECONDS;
  state.goalBannerSeconds = 0;
  state.passTarget = -1;
  state.lastKickerIndex = -1;
  state.lastKickUntil = 0;
  setControlled(state, state.ball.owner);
}

function setControlled(state, index) {
  for (const player of state.players) player.controlled = false;
  state.players[index].controlled = true;
}

/** The nearest home player to the ball takes control when it is loose.
 * Keepers are never auto-selected: a keeper who chases the ball leaves
 * his goal empty, and he distributes on his own after a save anyway. */
function autoSwitchControl(state) {
  const ball = state.ball;
  if (ball.owner >= 0 && state.players[ball.owner].team === 0 && state.players[ball.owner].role !== 'keeper') {
    setControlled(state, ball.owner);
    return;
  }
  let best = -1;
  let bestDistance = Infinity;
  for (let index = 0; index < 5; index += 1) {
    const player = state.players[index];
    if (player.role === 'keeper') continue;
    const distance = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  if (best >= 0) setControlled(state, best);
}

function updateHint(state) {
  if (state.phase === 'goal') {
    state.hint = `GOOOL!  ·  ${TEAMS[state.goalTeam].fullName} MEMIMPIN ${state.score[0]} – ${state.score[1]}`;
  } else if (state.phase === 'penalty') {
    state.hint = 'ADU PENALTI — PANAH KIRI/KANAN MEMILIH SUDUT, J MENEMBAK';
  } else if (state.phase === 'result') {
    state.hint = state.winner >= 0
      ? `PELUIT AKHIR  ·  ${TEAMS[state.winner].fullName} MENANG ${state.score[0]} – ${state.score[1]}`
      : 'PELUIT AKHIR — SERI';
  } else {
    state.hint = 'WASD GERAK  ·  SPASI PASSING  ·  SHIFT SPRINT  ·  J TEMBAK';
  }
}

/**
 * Where a shot is placed: the corner farthest from the opposing keeper,
 * with a spread that grows with distance — a long shot can miss the
 * mouth entirely, a close one is placed. The keeper's own position is
 * what opens the corner, so shooting across a pulled-out keeper scores.
 */
function shotAimY(state, shooter, rng) {
  const goal = attackedGoalCentre(shooter.team);
  const keeper = state.players.find((player) => player.team !== shooter.team && player.role === 'keeper');
  const centreY = goal.y;
  const mouthHalf = GOAL.halfHeight - 26;
  const farCorner = keeper && keeper.y < centreY ? centreY + mouthHalf : centreY - mouthHalf;
  const distance = Math.hypot(shooter.x - goal.x, shooter.y - goal.y);
  const spread = distance * 0.12 * (rng() * 2 - 1);
  const aim = farCorner + spread;
  return Math.max(centreY - GOAL.halfHeight - 30, Math.min(centreY + GOAL.halfHeight + 30, aim));
}

function onGoal(state, scoringTeam, audio) {
  state.score[scoringTeam] += 1;
  state.goalTeam = scoringTeam;
  state.goalBannerSeconds = GOAL_FREEZE_SECONDS;
  state.goalTimer = GOAL_FREEZE_SECONDS;
  state.phase = 'goal';
  state.ball.owner = -1;
  state.passTarget = -1;
  if (state.goalLog.length < 60) {
    state.goalLog.push({ team: scoringTeam, clock: Math.round(state.clockSeconds), x: Math.round(state.ball.x), y: Math.round(state.ball.y) });
  }
  exciteCrowd(state);
  if (audio) {
    audio.cheer();
    audio.whistle(1);
  }
  updateHint(state);
}

function fullTime(state, audio) {
  state.clockSeconds = 0;
  if (audio) audio.whistle(3);
  if (state.score[0] === state.score[1]) {
    state.screen = 'penalty';
    state.phase = 'penalty';
    state.penalty = {
      home: [],
      away: [],
      round: 1,
      shooterTeam: 0,
      stage: 'aim',
      aim: 0,
      aimTimer: 8,
      stageTimer: 0,
      lastResult: '',
    };
  } else {
    state.winner = state.score[0] > state.score[1] ? 0 : 1;
    state.screen = 'result';
    state.phase = 'result';
  }
  updateHint(state);
}

function stepPenalty(state, intent, deltaSeconds, rng, audio) {
  const penalty = state.penalty;
  if (!penalty) return;
  if (penalty.stage === 'aim') {
    if (penalty.shooterTeam === 1) {
      // Away kicks are taken by the AI: pick a corner once, aim, shoot.
      // The human never has to — and can never stall — an away kick.
      if (penalty.aiCorner === undefined) penalty.aiCorner = rng() < 0.5 ? -1 : 1;
      const step = deltaSeconds * 2.2;
      penalty.aim += Math.max(-step, Math.min(step, penalty.aiCorner - penalty.aim));
      if (Math.abs(penalty.aim - penalty.aiCorner) < 0.25) intent.shoot = true;
    } else {
      penalty.aim = Math.max(-1, Math.min(1, penalty.aim + intent.aimX * deltaSeconds * 2.2));
      // The keeper reads a jittery aim: every change of aim direction
      // makes the save likelier. Steady aim keeps the normal odds.
      if (intent.aimX !== 0 && penalty.lastAimSign !== undefined && intent.aimX !== penalty.lastAimSign) {
        penalty.aimFlips = (penalty.aimFlips ?? 0) + 1;
      }
      if (intent.aimX !== 0) penalty.lastAimSign = intent.aimX;
      // No shot in 8 seconds forfeits the kick: idling can never win.
      penalty.aimTimer = (penalty.aimTimer ?? 8) - deltaSeconds;
      if (penalty.aimTimer <= 0) {
        if (penalty.shooterTeam === 0) penalty.home.push(false);
        else penalty.away.push(false);
        penalty.lastResult = 'WAKTU HABIS — GAGAL!';
        penalty.stage = 'kick';
        penalty.stageTimer = 1.1;
        state.ball.owner = -1;
        return;
      }
    }
    // Place shooter and keeper for the kick.
    const shooterIndex = penalty.shooterTeam === 0 ? HOME_STRIKER : 9;
    const shooter = state.players[shooterIndex];
    const goal = attackedGoalCentre(penalty.shooterTeam);
    const spotX = goal.x + (penalty.shooterTeam === 0 ? -PENALTY.shootDistance : PENALTY.shootDistance);
    shooter.x = spotX;
    shooter.y = PITCH.y + PITCH.height / 2;
    shooter.vx = 0;
    shooter.vy = 0;
    state.ball.x = spotX + (penalty.shooterTeam === 0 ? 22 : -22);
    state.ball.y = PITCH.y + PITCH.height / 2;
    state.ball.z = 0;
    state.ball.owner = shooterIndex;
    const keeperIndex = penalty.shooterTeam === 0 ? 5 : 0;
    const keeper = state.players[keeperIndex];
    keeper.x = goal.x + (penalty.shooterTeam === 0 ? -34 : 34);
    keeper.y = PITCH.y + PITCH.height / 2;
    if (intent.shoot) {
      const aimSide = penalty.aim < -0.33 ? -1 : penalty.aim > 0.33 ? 1 : 0;
      const keeperDive = rng() < 0.5 ? -1 : 1;
      // The keeper already covers the middle, guesses a corner half the
      // time, and reads a jittery aim: down the middle is the easy save,
      // a committed corner is the way to beat him.
      let saveChance;
      if (aimSide === 0) saveChance = 0.75;
      else if (keeperDive === aimSide) saveChance = Math.min(0.9, 0.65 + 0.08 * (penalty.aimFlips ?? 0));
      else saveChance = 0.05;
      const saved = rng() < saveChance;
      const missed = !saved && rng() < 0.08;
      const scored = !saved && !missed;
      if (penalty.shooterTeam === 0) penalty.home.push(scored);
      else penalty.away.push(scored);
      penalty.lastResult = saved ? 'DITANGKAP KIPER!' : missed ? 'MELESET!' : 'GOL!';
      penalty.stage = 'kick';
      penalty.stageTimer = 1.1;
      state.ball.owner = -1;
      state.ball.vx = (goal.x - state.ball.x) * 2.4;
      state.ball.vy = aimSide * 160 + (rng() - 0.5) * 60;
      if (audio) audio.kick(1);
      if (scored && audio) audio.cheer();
    }
    return;
  }
  // 'kick' stage: show the result, then the next kicker.
  penalty.stageTimer -= deltaSeconds;
  updateBall(state.ball, deltaSeconds);
  const goalLineX = penalty.shooterTeam === 0 ? PITCH.x + PITCH.width : PITCH.x;
  const pastNet = penalty.shooterTeam === 0
    ? state.ball.x > goalLineX + 24
    : state.ball.x < goalLineX - 24;
  if (pastNet) {
    state.ball.x = goalLineX + (penalty.shooterTeam === 0 ? 24 : -24);
    state.ball.vx = 0;
  }
  if (penalty.stageTimer > 0) return;
  const homeKicks = penalty.home.length;
  const awayKicks = penalty.away.length;
  const homeGoals = penalty.home.filter(Boolean).length;
  const awayGoals = penalty.away.filter(Boolean).length;
  const decided =
    (homeKicks === PENALTY.kicksPerTeam && awayKicks === PENALTY.kicksPerTeam && homeGoals !== awayGoals) ||
    (homeKicks === PENALTY.kicksPerTeam && awayKicks < PENALTY.kicksPerTeam && homeGoals > awayGoals + (PENALTY.kicksPerTeam - awayKicks)) ||
    (awayKicks === PENALTY.kicksPerTeam && homeKicks < PENALTY.kicksPerTeam && awayGoals > homeGoals + (PENALTY.kicksPerTeam - homeKicks)) ||
    (homeKicks >= PENALTY.kicksPerTeam && awayKicks >= PENALTY.kicksPerTeam && homeKicks === awayKicks && homeGoals !== awayGoals);
  if (decided) {
    state.winner = homeGoals > awayGoals ? 0 : 1;
    state.score = [homeGoals, awayGoals];
    state.screen = 'result';
    state.phase = 'result';
    updateHint(state);
    return;
  }
  penalty.shooterTeam = 1 - penalty.shooterTeam;
  if (penalty.shooterTeam === 0) penalty.round += 1;
  penalty.stage = 'aim';
  penalty.aim = 0;
  penalty.aimTimer = 8;
  penalty.aiCorner = undefined;
  penalty.aimFlips = 0;
  penalty.lastAimSign = undefined;
  resetForKickoff(state, 0);
  state.screen = 'penalty';
  state.phase = 'penalty';
}

/** One fixed step of the match. `intent` is the human (or autopilot) input. */
export function stepMatch(state, intent, deltaSeconds, rng, audio) {
  state.timeSeconds += deltaSeconds;
  updateCrowd(state, deltaSeconds);

  if (state.phase === 'result') {
    if (intent.restart) {
      const fresh = createMatchState();
      Object.assign(state, fresh);
    }
    return;
  }
  if (state.phase === 'penalty') {
    stepPenalty(state, intent, deltaSeconds, rng, audio);
    updateHint(state);
    return;
  }

  if (state.phase === 'kickoff') {
    state.kickoffTimer -= deltaSeconds;
    if (state.kickoffTimer <= 0) state.phase = 'play';
    return;
  }

  if (state.phase === 'goal') {
    state.goalBannerSeconds = Math.max(0, state.goalBannerSeconds - deltaSeconds);
    state.goalTimer -= deltaSeconds;
    updateBall(state.ball, deltaSeconds);
    // The net is shallow: keep the scored ball from flying into the stands.
    const goalX = state.goalTeam === 0 ? PITCH.x + PITCH.width : PITCH.x;
    const pastLine = state.goalTeam === 0
      ? state.ball.x > goalX + 24
      : state.ball.x < goalX - 24;
    if (pastLine) {
      state.ball.x = goalX + (state.goalTeam === 0 ? 24 : -24);
      state.ball.vx = 0;
      state.ball.vy *= 0.5;
    }
    if (state.goalTimer <= 0) resetForKickoff(state, 1 - state.goalTeam);
    return;
  }

  // Phase 'play': the clock runs, bodies move, the ball decides.
  state.clockSeconds -= deltaSeconds;
  if (state.clockSeconds <= 0) {
    fullTime(state, audio);
    return;
  }

  thinkAi(state, deltaSeconds, rng);
  const ball = state.ball;

  // Track how long the current owner has held the ball (keepers must
  // distribute quickly; see below).
  if (ball.owner !== state.prevOwnerIndex) {
    state.prevOwnerIndex = ball.owner;
    state.ownerSinceSeconds = state.timeSeconds;
  }

  // Move every player: the controlled one by intent, the rest by AI.
  for (let index = 0; index < state.players.length; index += 1) {
    const player = state.players[index];
    let moveX = 0;
    let moveY = 0;
    let sprinting = false;
    if (player.controlled) {
      moveX = intent.moveX;
      moveY = intent.moveY;
      sprinting = intent.sprint && canSprint(player);
    } else {
      const steering = aiSteering(player);
      moveX = steering.moveX;
      moveY = steering.moveY;
      sprinting = steering.sprint && canSprint(player);
    }
    const speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const moving = moveX !== 0 || moveY !== 0;
    movePlayer(player, moveX, moveY, speed, deltaSeconds);
    updateStamina(player, sprinting, moving, deltaSeconds);
  }

  // The ball carrier's actions: pass, shoot, or AI decisions. A keeper
  // who has held the ball for 0.6 s distributes to a teammate (or clears
  // upfield) instead of dribbling out and leaving his goal empty.
  const ownerIndex = ball.owner;
  if (ownerIndex >= 0) {
    const owner = state.players[ownerIndex];
    dribbleBall(ball, owner);
    let acted = false;
    if (owner.role === 'keeper' && state.timeSeconds - state.ownerSinceSeconds > 0.6) {
      const target = choosePassTarget(state, ownerIndex);
      let open = false;
      if (target >= 0) {
        const mate = state.players[target];
        let nearestOpponent = Infinity;
        for (const opponent of state.players) {
          if (opponent.team !== owner.team) nearestOpponent = Math.min(nearestOpponent, Math.hypot(mate.x - opponent.x, mate.y - opponent.y));
        }
        open = nearestOpponent > 120;
      }
      if (open) {
        passBall(ball, owner, state.players[target]);
        state.passTarget = target;
      } else {
        // No one open: clear it long upfield instead of feeding the press.
        shootBall(ball, owner, 0.55, PITCH.y + PITCH.height / 2);
      }
      state.lastKickerIndex = ownerIndex;
      state.lastKickUntil = state.timeSeconds + 0.25;
      acted = true;
    }
    if (!acted && owner.controlled) {
      if (intent.pass) {
        const target = choosePassTarget(state, ownerIndex);
        if (target >= 0) {
          passBall(ball, owner, state.players[target]);
          state.passTarget = target;
          state.lastKickerIndex = ownerIndex;
          state.lastKickUntil = state.timeSeconds + 0.25;
          if (audio) audio.pass();
          acted = true;
        }
      } else if (intent.shoot) {
        spendShotStamina(owner);
        shootBall(ball, owner, shotPowerFactor(owner), shotAimY(state, owner, rng));
        state.lastKickerIndex = ownerIndex;
        state.lastKickUntil = state.timeSeconds + 0.3;
        if (state.shotLog.length < 60) {
          const goal = attackedGoalCentre(owner.team);
          state.shotLog.push({ team: owner.team, clock: Math.round(state.clockSeconds), x: Math.round(ball.x), y: Math.round(ball.y), dist: Math.round(Math.hypot(ball.x - goal.x, ball.y - goal.y)) });
        }
        if (audio) audio.kick(1);
        acted = true;
      }
    } else if (owner.aiAction === 'pass') {
      const target = choosePassTarget(state, ownerIndex);
      if (target >= 0) passBall(ball, owner, state.players[target]);
      state.lastKickerIndex = ownerIndex;
      state.lastKickUntil = state.timeSeconds + 0.25;
      acted = true;
    } else if (owner.aiAction === 'shoot') {
      shootBall(ball, owner, 0.9, shotAimY(state, owner, rng));
      state.lastKickerIndex = ownerIndex;
      state.lastKickUntil = state.timeSeconds + 0.3;
      if (state.shotLog.length < 60) {
        const goal = attackedGoalCentre(owner.team);
        state.shotLog.push({ team: owner.team, clock: Math.round(state.clockSeconds), x: Math.round(ball.x), y: Math.round(ball.y), dist: Math.round(Math.hypot(ball.x - goal.x, ball.y - goal.y)) });
      }
      if (audio) audio.kick(0.8);
      acted = true;
    }
    if (!acted && owner.controlled) {
      state.passTarget = choosePassTarget(state, ownerIndex);
    }
  } else {
    // Loose ball: fly, bounce, maybe get trapped.
    const scoringTeam = updateBall(ball, deltaSeconds);
    if (scoringTeam >= 0) {
      onGoal(state, scoringTeam, audio);
      return;
    }
    tryTrapBall(ball, state.players, state.lastKickerIndex, state.lastKickUntil, state.timeSeconds);
  }

  autoSwitchControl(state);
  updateHint(state);
}

/** True once the result screen is up. */
export function isMatchOver(state) {
  return state.phase === 'result';
}
