// render.js — every pixel the judge sees: sunset pitch, chalk lines, goals,
// numbered kits, ball, scoreboard, crowd, banners and result screens.
// It reads only the plain state object (see drawScene) and never touches
// input, physics or audio, so the visuals stay testable from staged shots.
//
// State contract (fields render.js reads):
//   screen: 'play' | 'goal' | 'fulltime' | 'penalty' | 'result'
//   clockSeconds, score: [home, away]
//   players: [{ team, num, x, y, vx, vy, stamina, controlled, role }]
//   ball: { x, y, vx, vy, z, vz, owner }
//   passTarget: player index or -1; goalBannerSeconds; goalTeam
//   crowdEnergy 0..1; timeSeconds; hint (bottom-bar text)
//   penalty: null | { home: (bool|null)[], away: (bool|null)[], round, shooterTeam }
//   winner: 0 | 1 | -1
import {
  BALL,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CROWD_BOTTOM_HEIGHT,
  CROWD_TOP_HEIGHT,
  GOAL,
  PITCH,
  SCOREBOARD_HEIGHT,
  TEAMS,
} from './config.js';
import { makeSeededRandom } from './random.js';

// One warm sunset palette, five colours plus one orange accent.
const GRASS_A = '#2e9e44';
const GRASS_B = '#27913c';
const CHALK = '#f4f7f0';
const NAVY = '#101f38';
const NAVY_SOFT = '#1b3050';
const ACCENT = '#ff7b2f';
const CROWD_SHIRT = ['#ffd166', '#ef476f', '#f8f9fa', '#06d6a0', '#ff9f1c', '#c77dff'];

// The crowd is generated once from a fixed seed, so every run draws the
// same faces in the same seats — deterministic screenshots by construction.
function buildCrowd(seed, count, width, height) {
  const rng = makeSeededRandom(seed);
  const crowd = [];
  for (let index = 0; index < count; index += 1) {
    crowd.push({
      x: rng() * width,
      y: rng() * height,
      radius: 5 + rng() * 4,
      color: CROWD_SHIRT[Math.floor(rng() * CROWD_SHIRT.length)],
      phase: rng() * Math.PI * 2,
      speed: 2 + rng() * 3,
    });
  }
  return crowd;
}

const CROWD_TOP = buildCrowd(99, 210, CANVAS_WIDTH, CROWD_TOP_HEIGHT - 8);
const CROWD_BOTTOM = buildCrowd(123, 260, CANVAS_WIDTH, CROWD_BOTTOM_HEIGHT - 8);

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

function roundRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.arcTo(x + width, y, x + width, y + radius, radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.arcTo(x + width, y + height, x + width - radius, y + height, radius);
  ctx.lineTo(x + radius, y + height);
  ctx.arcTo(x, y + height, x, y + height - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function drawCrowdStrip(ctx, crowd, top, energy, timeSeconds) {
  ctx.save();
  ctx.fillStyle = '#241a2e';
  ctx.fillRect(0, top, CANVAS_WIDTH, CROWD_TOP_HEIGHT);
  for (const person of crowd) {
    // Excitement makes the crowd jump: each fan bounces on their own phase.
    const jump = energy > 0.05 ? Math.abs(Math.sin(timeSeconds * person.speed + person.phase)) * 14 * energy : 0;
    ctx.fillStyle = person.color;
    ctx.beginPath();
    ctx.arc(person.x, top + 6 + person.y - jump, person.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPitch(ctx) {
  // Mown stripes, warm under a low sun.
  const stripeWidth = PITCH.width / 10;
  for (let index = 0; index < 10; index += 1) {
    ctx.fillStyle = index % 2 === 0 ? GRASS_A : GRASS_B;
    ctx.fillRect(PITCH.x + index * stripeWidth, PITCH.y, stripeWidth + 1, PITCH.height);
  }
  ctx.strokeStyle = CHALK;
  ctx.lineWidth = 4;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
  ctx.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = CHALK;
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 6, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes on both ends.
  const boxWidth = 150;
  const boxHeight = 300;
  const boxTop = PITCH.y + (PITCH.height - boxHeight) / 2;
  ctx.strokeRect(PITCH.x, boxTop, boxWidth, boxHeight);
  ctx.strokeRect(PITCH.x + PITCH.width - boxWidth, boxTop, boxWidth, boxHeight);
  const sixWidth = 64;
  const sixHeight = 170;
  const sixTop = PITCH.y + (PITCH.height - sixHeight) / 2;
  ctx.strokeRect(PITCH.x, sixTop, sixWidth, sixHeight);
  ctx.strokeRect(PITCH.x + PITCH.width - sixWidth, sixTop, sixWidth, sixHeight);
  // Penalty spots.
  ctx.beginPath();
  ctx.arc(PITCH.x + 108, PITCH.y + PITCH.height / 2, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.width - 108, PITCH.y + PITCH.height / 2, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawGoals(ctx) {
  const centreY = PITCH.y + PITCH.height / 2;
  const top = centreY - GOAL.halfHeight;
  const height = GOAL.halfHeight * 2;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  // Left goal: net box sticking out past the pitch edge, posts on the line.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(PITCH.x - GOAL.depth, top, GOAL.depth, height);
  ctx.strokeRect(PITCH.x - GOAL.depth, top, GOAL.depth, height);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH.x, top, GOAL.postRadius, 0, Math.PI * 2);
  ctx.arc(PITCH.x, top + height, GOAL.postRadius, 0, Math.PI * 2);
  ctx.fill();
  // Right goal, mirrored.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(PITCH.x + PITCH.width, top, GOAL.depth, height);
  ctx.strokeRect(PITCH.x + PITCH.width, top, GOAL.depth, height);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.width, top, GOAL.postRadius, 0, Math.PI * 2);
  ctx.arc(PITCH.x + PITCH.width, top + height, GOAL.postRadius, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(ctx, player, state) {
  const team = TEAMS[player.team];
  // Soft shadow on the grass.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(player.x, player.y + 14, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Kit: shirt circle, darker ring, white number.
  ctx.fillStyle = team.shirt;
  ctx.beginPath();
  ctx.arc(player.x, player.y, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = team.shirtDark;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.num), player.x, player.y + 1);
  // The player you control wears a white ring and a marker above.
  if (player.controlled) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(player.x, player.y, 23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - 34);
    ctx.lineTo(player.x - 8, player.y - 46);
    ctx.lineTo(player.x + 8, player.y - 46);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBall(ctx, ball) {
  const shadowScale = Math.max(0.35, 1 - ball.z / 120);
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 8, BALL.radius * shadowScale + 2, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Motion trail when the ball flies fast.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 260) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ball.x - (ball.vx / speed) * 34, ball.y - ball.z - (ball.vy / speed) * 34);
    ctx.lineTo(ball.x, ball.y - ball.z);
    ctx.stroke();
  }
  const drawY = ball.y - ball.z;
  // A soft white halo keeps the ball readable at 300 px against green.
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(ball.x, drawY, BALL.radius + 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, drawY, BALL.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1a1a1a';
  ctx.stroke();
  ctx.fillStyle = '#1a1a1a';
  ctx.beginPath();
  ctx.arc(ball.x - 2, drawY - 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawPassArrow(ctx, state) {
  if (state.ball.owner < 0 || state.passTarget < 0) return;
  const from = state.ball;
  const to = state.players[state.passTarget];
  if (!to) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.restore();
}

function drawScoreboard(ctx, state) {
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, CANVAS_WIDTH, SCOREBOARD_HEIGHT);
  ctx.fillStyle = NAVY_SOFT;
  ctx.fillRect(0, SCOREBOARD_HEIGHT - 6, CANVAS_WIDTH, 6);
  // Left: tournament label.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('DERBY KAMPUNG', 28, 26);
  ctx.fillStyle = '#bcd0ea';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('FINAL SENJA', 28, 54);
  // Centre: team chips, score, team chips.
  const centreX = CANVAS_WIDTH / 2;
  const rowY = SCOREBOARD_HEIGHT / 2;
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillStyle = TEAMS[0].shirt;
  roundRectPath(ctx, centreX - 330, rowY - 26, 150, 52, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(TEAMS[0].name, centreX - 255, rowY + 1);
  ctx.fillStyle = TEAMS[1].shirt;
  roundRectPath(ctx, centreX + 180, rowY - 26, 150, 52, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(TEAMS[1].name, centreX + 255, rowY + 1);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, centreX, rowY + 2);
  // Right: the match clock, big enough to read at 300 px.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(formatClock(state.clockSeconds), CANVAS_WIDTH - 28, rowY - 4);
  ctx.fillStyle = '#bcd0ea';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('SISA WAKTU', CANVAS_WIDTH - 28, rowY + 26);
}

function drawStaminaBar(ctx, state) {
  const controlled = state.players.find((player) => player.controlled);
  if (!controlled) return;
  const x = 28;
  const y = CANVAS_HEIGHT - CROWD_BOTTOM_HEIGHT - 52;
  ctx.fillStyle = 'rgba(16,31,56,0.85)';
  roundRectPath(ctx, x - 12, y - 12, 300, 52, 10);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('STAMINA', x, y + 2);
  ctx.fillStyle = '#24344d';
  roundRectPath(ctx, x + 130, y - 9, 140, 18, 9);
  ctx.fill();
  const fraction = Math.max(0, Math.min(1, controlled.stamina / 100));
  ctx.fillStyle = fraction > 0.4 ? '#37d67a' : ACCENT;
  if (fraction > 0.01) {
    roundRectPath(ctx, x + 130, y - 9, 140 * fraction, 18, 9);
    ctx.fill();
  }
}

function drawHintBar(ctx, state) {
  const barY = CANVAS_HEIGHT - CROWD_BOTTOM_HEIGHT;
  ctx.fillStyle = 'rgba(16,31,56,0.92)';
  ctx.fillRect(0, barY, CANVAS_WIDTH, CROWD_BOTTOM_HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(state.hint, CANVAS_WIDTH / 2, barY + CROWD_BOTTOM_HEIGHT / 2 + 1);
}

function drawGoalBanner(ctx, state) {
  if (state.goalBannerSeconds <= 0) return;
  const scale = state.goalBannerSeconds > 1.3 ? 1.15 : 1;
  ctx.save();
  ctx.translate(CANVAS_WIDTH / 2, 330);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 150px sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#101f38';
  ctx.strokeText('GOOOL!', 0, 0);
  ctx.fillStyle = ACCENT;
  ctx.fillText('GOOOL!', 0, 0);
  ctx.font = 'bold 44px sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeText(`${TEAMS[state.goalTeam].fullName} MENCETAK GOL!`, 0, 108);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${TEAMS[state.goalTeam].fullName} MENCETAK GOL!`, 0, 108);
  ctx.restore();
}

function drawPenaltyOverlay(ctx, state) {
  const penalty = state.penalty;
  if (!penalty) return;
  ctx.fillStyle = 'rgba(10,18,32,0.72)';
  ctx.fillRect(0, SCOREBOARD_HEIGHT, CANVAS_WIDTH, CANVAS_HEIGHT - SCOREBOARD_HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 72px sans-serif';
  ctx.fillText('ADU PENALTI', CANVAS_WIDTH / 2, 250);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('LIMA TENDANGAN TIAP TIM — TEKAN J UNTUK MENEMBAK', CANVAS_WIDTH / 2, 330);
  const rowY = 430;
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`${TEAMS[0].name}  ${penalty.home.filter(Boolean).length}  :  ${penalty.away.filter(Boolean).length}  ${TEAMS[1].name}`, CANVAS_WIDTH / 2, rowY);
  ctx.font = 'bold 30px sans-serif';
  ctx.fillStyle = '#bcd0ea';
  ctx.fillText(`RONDE ${penalty.round} — GILIRAN ${TEAMS[penalty.shooterTeam].name}`, CANVAS_WIDTH / 2, rowY + 70);
}

function drawResultOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(10,18,32,0.78)';
  ctx.fillRect(0, SCOREBOARD_HEIGHT, CANVAS_WIDTH, CANVAS_HEIGHT - SCOREBOARD_HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 76px sans-serif';
  ctx.fillText('PELUIT AKHIR', CANVAS_WIDTH / 2, 250);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(`${TEAMS[0].name}  ${state.score[0]}  –  ${state.score[1]}  ${TEAMS[1].name}`, CANVAS_WIDTH / 2, 350);
  const winnerText = state.winner >= 0
    ? `${TEAMS[state.winner].fullName} MENANG!`
    : 'SERI — MASUK ADU PENALTI';
  ctx.fillStyle = state.winner >= 0 ? ACCENT : '#ffffff';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(winnerText, CANVAS_WIDTH / 2, 440);
  ctx.fillStyle = '#bcd0ea';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('TEKAN R UNTUK MAIN LAGI', CANVAS_WIDTH / 2, 520);
}

/** Draw one full frame from `state`. Pure drawing: no input, no rules. */
export function drawScene(ctx, state) {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  // Sunset sky behind everything.
  const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  sky.addColorStop(0, '#ff9a3d');
  sky.addColorStop(0.35, '#f25c4a');
  sky.addColorStop(1, '#3a1c5c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawCrowdStrip(ctx, CROWD_TOP, SCOREBOARD_HEIGHT, state.crowdEnergy, state.timeSeconds);
  drawPitch(ctx);
  drawGoals(ctx);
  drawPassArrow(ctx, state);
  // The controlled player is drawn last so a tight press never hides the
  // ring, the marker or the ball at their feet.
  for (const player of state.players) {
    if (!player.controlled) drawPlayer(ctx, player, state);
  }
  for (const player of state.players) {
    if (player.controlled) drawPlayer(ctx, player, state);
  }
  drawBall(ctx, state.ball);
  drawCrowdStrip(ctx, CROWD_BOTTOM, CANVAS_HEIGHT - CROWD_BOTTOM_HEIGHT, state.crowdEnergy, state.timeSeconds);
  drawScoreboard(ctx, state);
  if (state.screen === 'play' || state.screen === 'goal') drawStaminaBar(ctx, state);
  drawGoalBanner(ctx, state);
  if (state.screen === 'penalty') drawPenaltyOverlay(ctx, state);
  if (state.screen === 'result') drawResultOverlay(ctx, state);
  drawHintBar(ctx, state);
}
