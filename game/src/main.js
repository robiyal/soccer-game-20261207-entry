// main.js — the game loop: fixed-timestep match steps, keyboard + mouse
// input, synthesized audio, and the ?shot= staging used for screenshots.
// A staged shot freezes time (the same frame every capture), live play
// runs the real match. window.__game is the debug handle playtests use.
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';
import { autopilotInput, choosePassTarget } from './ai.js';
import { createAudio } from './audio.js';
import { createInput, emptyIntent } from './input.js';
import { createMatchState, isMatchOver, stepMatch } from './match.js';
import { drawScene } from './render.js';
import { makeSeededRandom, seedFromUrl, shotFromUrl } from './random.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / CANVAS_WIDTH, window.innerHeight / CANVAS_HEIGHT);
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  canvas.style.width = `${CANVAS_WIDTH * scale}px`;
  canvas.style.height = `${CANVAS_HEIGHT * scale}px`;
}

fitCanvas();
window.addEventListener('resize', fitCanvas);

const seed = seedFromUrl();
const shotName = shotFromUrl();
const staged = new URLSearchParams(window.location.search).has('shot');
const rng = makeSeededRandom(seed);
const audio = createAudio();
const input = createInput(canvas);
const state = staged ? stageShot(shotName, seed) : createMatchState();

let autopilotOn = false;
let penaltyCorner = 0;
let penaltyCornerPicked = false;

function describeState() {
  const score = `${state.score[0]}-${state.score[1]}`;
  if (state.phase === 'result') return `Full time: Merah ${score} Biru.`;
  if (state.phase === 'penalty') return `Penalty shootout: Merah ${score} Biru.`;
  return `Merah ${score} Biru, ${Math.ceil(state.clockSeconds)} seconds left.`;
}

function handleMouseClick(click) {
  if (!click || state.phase !== 'play') return;
  const ball = state.ball;
  if (ball.owner >= 0 && state.players[ball.owner].team === 0) {
    // Click while we have the ball: pass to the teammate nearest the click.
    let best = -1;
    let bestDistance = Infinity;
    for (let index = 0; index < 5; index += 1) {
      if (index === ball.owner) continue;
      const player = state.players[index];
      const distance = Math.hypot(player.x - click.x, player.y - click.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    if (best >= 0) {
      state.passTarget = best;
      const owner = state.players[ball.owner];
      const target = state.players[best];
      const dx = target.x - ball.x;
      const dy = target.y - ball.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      ball.vx = (dx / distance) * 430;
      ball.vy = (dy / distance) * 430;
      ball.owner = -1;
      owner.vx *= 0.4;
      owner.vy *= 0.4;
      audio.pass();
    }
    return;
  }
  // Click without the ball: take control of the nearest home outfield
  // player (never the keeper — he stays on his line).
  let best = -1;
  let bestDistance = Infinity;
  for (let index = 0; index < 5; index += 1) {
    const player = state.players[index];
    if (player.role === 'keeper') continue;
    const distance = Math.hypot(player.x - click.x, player.y - click.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  if (best >= 0) {
    for (const player of state.players) player.controlled = false;
    state.players[best].controlled = true;
  }
}

function penaltyAutopilotIntent() {
  const intent = emptyIntent();
  const penalty = state.penalty;
  if (!penalty || penalty.stage !== 'aim') return intent;
  if (!penaltyCornerPicked) {
    penaltyCorner = rng() < 0.5 ? -1 : 1;
    penaltyCornerPicked = true;
  }
  intent.aimX = penalty.aim < penaltyCorner ? 1 : penalty.aim > penaltyCorner ? -1 : 0;
  if (Math.abs(penalty.aim - penaltyCorner) < 0.25) {
    intent.shoot = true;
    penaltyCornerPicked = false;
  }
  return intent;
}

const STEP = 1 / 60;
let lastNow = performance.now();
let accumulator = 0;
let lastDescription = '';

function frame(now) {
  const delta = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;
  if (!staged) {
    accumulator += delta;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      const click = input.takeMouseClick();
      if (click) handleMouseClick(click);
      let intent = input.readIntent();
      if (intent.pass || intent.shoot || intent.restart) audio.unlock();
      if (autopilotOn) {
        intent = state.phase === 'penalty' ? penaltyAutopilotIntent() : autopilotInput(state, rng);
      }
      stepMatch(state, intent, STEP, rng, audio);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 5) accumulator = 0;
    const description = describeState();
    if (description !== lastDescription) {
      lastDescription = description;
      statusLine.textContent = description;
    }
  }
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug handle the playtest and screenshots use.
window.__game = {
  state: () => ({
    screen: state.screen,
    phase: state.phase,
    clockSeconds: state.clockSeconds,
    score: [...state.score],
    winner: state.winner,
    ballOwner: state.ball.owner,
    ballOwnerTeam: state.ball.owner >= 0 ? state.players[state.ball.owner].team : -1,
    controlledIndex: state.players.findIndex((player) => player.controlled),
    controlledTeam: (state.players.find((player) => player.controlled) || { team: -1 }).team,
    ballX: state.ball.x,
    ballY: state.ball.y,
    penalty: state.penalty ? { home: [...state.penalty.home], away: [...state.penalty.away], round: state.penalty.round } : null,
    goalLog: [...state.goalLog],
    shotLog: [...state.shotLog],
    finished: isMatchOver(state),
  }),
  setAutopilot(on) {
    autopilotOn = Boolean(on);
  },
  /**
   * Step the live match forward synchronously (autopilot driving) for up
   * to `seconds` of game time, or until the result screen. Headless
   * playtests use this to prove a full match — clock, goals, penalties,
   * result — without waiting two real minutes.
   */
  simulateMatch(seconds) {
    const steps = Math.floor(seconds / STEP);
    for (let index = 0; index < steps; index += 1) {
      if (isMatchOver(state)) break;
      const intent = state.phase === 'penalty' ? penaltyAutopilotIntent() : autopilotInput(state, rng);
      stepMatch(state, intent, STEP, rng, null);
    }
    return this.state();
  },
  /**
   * A full match driven by seeded random inputs (no skill): the
   * random-walk test for the anti-trivial-gameplay gate. Returns the
   * result state. A fresh match starts first.
   */
  simulateRandomMatch(seedValue) {
    const fresh = createMatchState();
    Object.assign(state, fresh);
    const random = makeSeededRandom(seedValue);
    const steps = Math.floor(400 / STEP);
    for (let index = 0; index < steps; index += 1) {
      if (isMatchOver(state)) break;
      const intent = emptyIntent();
      const angle = random() * Math.PI * 2;
      intent.moveX = Math.cos(angle);
      intent.moveY = Math.sin(angle);
      intent.sprint = random() < 0.3;
      intent.pass = random() < 0.02;
      intent.shoot = random() < 0.02;
      if (state.phase === 'penalty') {
        intent.aimX = random() < 0.5 ? -1 : 1;
        intent.shoot = random() < 0.1;
      }
      stepMatch(state, intent, STEP, random, null);
    }
    return this.state();
  },
  /** A full match with no input at all: the idle-camping test. */
  simulateIdleMatch() {
    const fresh = createMatchState();
    Object.assign(state, fresh);
    const steps = Math.floor(600 / STEP);
    for (let index = 0; index < steps; index += 1) {
      if (isMatchOver(state)) break;
      stepMatch(state, emptyIntent(), STEP, rng, null);
    }
    return this.state();
  },
  seed,
};
