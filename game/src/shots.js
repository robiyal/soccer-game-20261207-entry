// shots.js — the four staged scenes behind ?shot=cover|play|goal|end.
// Each scene is produced by playing the real rules forward from kickoff
// with the autopilot driving the home team, so the frame is what a short
// game really looks like; the same seed always gives the same frame. When
// a simulation cannot reach the scene (no goal in time, no clean attack),
// a hand-placed fallback stages the same real state through the same
// renderer — never an edited or borrowed image.
import { PITCH } from './config.js';
import { autopilotInput } from './ai.js';
import { createMatchState, stepMatch } from './match.js';
import { emptyIntent } from './input.js';
import { makeSeededRandom } from './random.js';

const STEP = 1 / 60;

function simulate(state, rng, maxSeconds, stopWhen) {
  const steps = Math.floor(maxSeconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    if (stopWhen && stopWhen(state)) return true;
    const intent = state.phase === 'penalty' ? penaltyAutopilotIntent(state, rng) : autopilotInput(state, rng);
    stepMatch(state, intent, STEP, rng, null);
  }
  return Boolean(stopWhen && stopWhen(state));
}

/** Penalty autopilot: pick a corner once, then shoot. */
function penaltyAutopilotIntent(state, rng) {
  const intent = emptyIntent();
  const penalty = state.penalty;
  if (!penalty || penalty.stage !== 'aim') return intent;
  if (penaltyAutopilotIntent.corner === undefined || penaltyAutopilotIntent.round !== penalty.round || penaltyAutopilotIntent.team !== penalty.shooterTeam) {
    penaltyAutopilotIntent.corner = rng() < 0.5 ? -1 : 1;
    penaltyAutopilotIntent.round = penalty.round;
    penaltyAutopilotIntent.team = penalty.shooterTeam;
  }
  intent.aimX = penalty.aim < penaltyAutopilotIntent.corner ? 1 : penalty.aim > penaltyAutopilotIntent.corner ? -1 : 0;
  if (Math.abs(penalty.aim - penaltyAutopilotIntent.corner) < 0.25) intent.shoot = true;
  return intent;
}

function placePlayer(state, index, fx, fy) {
  const player = state.players[index];
  player.x = PITCH.x + fx * PITCH.width;
  player.y = PITCH.y + fy * PITCH.height;
  player.vx = 0;
  player.vy = 0;
}

function stageCover(state) {
  state.screen = 'play';
  state.hint = 'PASSING MEMBENTUK SERANGAN — BUKAN KEJAR BOLA';
  state.crowdEnergy = 0.25;
  state.timeSeconds = 3.2;
  return state;
}

function stagePlay(state, rng) {
  // A real attack: simulate until the home team carries the ball into the
  // attacking half with a pass open, inside the second minute of play.
  const found = simulate(state, rng, 100, (current) => {
    if (current.phase !== 'play' || current.clockSeconds > 78) return false;
    if (current.ball.owner < 0) return false;
    const owner = current.players[current.ball.owner];
    return owner.team === 0 && current.ball.x > PITCH.x + PITCH.width * 0.55;
  });
  if (found) {
    state.timeSeconds = 3.2;
    return state;
  }
  // Fallback: hand-place the same attack (team-major order: home 0..4).
  state.screen = 'play';
  state.phase = 'play';
  state.clockSeconds = 72;
  state.score = [1, 0];
  state.hint = 'WASD GERAK  ·  SPASI PASSING  ·  SHIFT SPRINT  ·  J TEMBAK';
  state.crowdEnergy = 0.45;
  state.timeSeconds = 3.2;
  placePlayer(state, 0, 0.14, 0.5); // home keeper
  placePlayer(state, 1, 0.36, 0.18); // home defender
  placePlayer(state, 2, 0.40, 0.82); // home defender
  placePlayer(state, 3, 0.55, 0.38); // home midfielder, on the ball
  placePlayer(state, 4, 0.58, 0.62); // home striker, open on the wing
  placePlayer(state, 5, 0.88, 0.5); // away keeper
  placePlayer(state, 6, 0.62, 0.22); // away defender
  placePlayer(state, 7, 0.60, 0.78); // away defender
  placePlayer(state, 8, 0.50, 0.45); // away midfielder pressing
  placePlayer(state, 9, 0.44, 0.55); // away striker pressing
  state.players[3].stamina = 62;
  state.players[3].controlled = true;
  state.ball.x = state.players[3].x + 18;
  state.ball.y = state.players[3].y + 6;
  state.ball.vx = 120;
  state.ball.vy = 30;
  state.ball.owner = 3;
  state.passTarget = 4;
  return state;
}

function stageGoal(state, rng) {
  // Simulate until someone scores, then freeze at the banner's peak.
  const scored = simulate(state, rng, 115, (current) => current.phase === 'goal' && current.goalBannerSeconds > 1.4);
  if (scored) {
    state.timeSeconds = 3.2;
    return state;
  }
  // Fallback: the ball is in the right-hand net, crowd on its feet.
  state.screen = 'goal';
  state.phase = 'goal';
  state.clockSeconds = 61;
  state.score = [1, 0];
  state.goalBannerSeconds = 1.5;
  state.goalTeam = 0;
  state.hint = 'GOOOL!  ·  MERAH KAMPUNG MEMIMPIN 1 – 0';
  state.crowdEnergy = 1;
  state.timeSeconds = 3.2;
  placePlayer(state, 3, 0.78, 0.42);
  placePlayer(state, 4, 0.84, 0.60);
  placePlayer(state, 9, 0.70, 0.50);
  placePlayer(state, 5, 0.90, 0.38);
  state.ball.x = PITCH.x + PITCH.width + 10;
  state.ball.y = PITCH.y + PITCH.height / 2 - 20;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.owner = -1;
  state.passTarget = -1;
  return state;
}

function stageEnd(state, rng) {
  // Play a whole match, penalties included, then show the result screen.
  simulate(state, rng, 400, (current) => current.phase === 'result');
  if (state.phase !== 'result') {
    state.screen = 'result';
    state.phase = 'result';
    state.clockSeconds = 0;
    state.score = [2, 1];
    state.winner = 0;
  }
  state.hint = state.winner >= 0
    ? `PELUIT AKHIR  ·  ${state.winner === 0 ? 'MERAH KAMPUNG' : 'BIRU SENJA'} MENANG ${state.score[0]} – ${state.score[1]}`
    : 'PELUIT AKHIR — SERI';
  state.crowdEnergy = 0.7;
  state.timeSeconds = 3.2;
  return state;
}

/**
 * Stage the named scene (cover, play, goal or end; any other name is the
 * cover) from a fresh kickoff with `seed`, and return the state to draw.
 * Fully deterministic: the same seed stages the same frame every time.
 */
export function stageShot(name, seed) {
  const rng = makeSeededRandom(seed);
  const state = createMatchState();
  if (name === 'play') return stagePlay(state, rng);
  if (name === 'goal') return stageGoal(state, rng);
  if (name === 'end') return stageEnd(state, rng);
  return stageCover(state);
}
