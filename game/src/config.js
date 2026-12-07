// config.js — every constant the soccer game is tuned from: pitch geometry,
// match length, player speed, stamina economy, ball physics and team identity.
// No logic lives here, only numbers and names, so tuning never touches rules.
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

// Scoreboard bar across the top of the frame.
export const SCOREBOARD_HEIGHT = 72;

// Crowd stands: a strip above the pitch and a strip along the bottom edge.
export const CROWD_TOP_HEIGHT = 44;
export const CROWD_BOTTOM_HEIGHT = 48;

// The pitch itself, between the two crowd strips.
export const PITCH = {
  x: 48,
  y: SCOREBOARD_HEIGHT + CROWD_TOP_HEIGHT,
  width: 1280 - 96,
  height: 720 - SCOREBOARD_HEIGHT - CROWD_TOP_HEIGHT - CROWD_BOTTOM_HEIGHT,
};

// Goal mouths sit on the pitch's left and right edges, centred vertically.
export const GOAL = {
  depth: 26,
  halfHeight: 78,
  postRadius: 7,
};

// A full match lasts two minutes of play; the clock counts down to the whistle.
export const MATCH_SECONDS = 120;
export const GOAL_FREEZE_SECONDS = 1.6;
export const KICKOFF_FREEZE_SECONDS = 0.8;

// Players run at 220 px/s and sprint at 340 px/s while stamina lasts.
export const PLAYER = {
  radius: 17,
  walkSpeed: 220,
  sprintSpeed: 340,
  acceleration: 2400,
  friction: 0.86,
  kickPower: 560,
  passPower: 430,
  shootPower: 760,
};

// Stamina is a 0..100 meter per player: sprint drains, walking restores.
export const STAMINA = {
  max: 100,
  sprintDrainPerSecond: 34,
  walkRegenPerSecond: 20,
  idleRegenPerSecond: 12,
  shootCost: 12,
  minToSprint: 12,
};

// The ball: friction per second, how high a shot can lift, goal-line rules.
// The ball: friction is the fraction of speed kept after one second, so a
// pass rolls on to its receiver instead of dying at the passer's feet.
export const BALL = {
  radius: 12,
  friction: 0.35,
  maxSpeed: 980,
  liftOnShot: 46,
  trapDistance: 28,
  goalCheckMargin: 4,
};

// AI thinks every 150 ms; keepers stay glued to their goal line.
export const AI = {
  thinkIntervalSeconds: 0.15,
  pressDistance: 210,
  keeperLineOffset: 34,
  supportSpread: 150,
};

// Penalty shootout: five kicks each, then sudden death.
export const PENALTY = {
  kicksPerTeam: 5,
  shootDistance: 300,
};

// Two fictional village teams — never a real club, real kit or real name.
export const TEAM_HOME = {
  id: 0,
  name: 'MERAH',
  fullName: 'MERAH KAMPUNG',
  shirt: '#e5322d',
  shirtDark: '#a81e1a',
  shorts: '#ffffff',
  attackDirection: 1, // attacks the right-hand goal
};

export const TEAM_AWAY = {
  id: 1,
  name: 'BIRU',
  fullName: 'BIRU SENJA',
  shirt: '#2456e8',
  shirtDark: '#173a9e',
  shorts: '#ffe45c',
  attackDirection: -1, // attacks the left-hand goal
};

export const TEAMS = [TEAM_HOME, TEAM_AWAY];

// Kickoff formation for each team, as fractions of the pitch (x, y).
// Home attacks right, away attacks left; the shape is a 1-2-1 diamond.
export const FORMATION_HOME = [
  { x: 0.16, y: 0.5 },  // keeper
  { x: 0.34, y: 0.24 }, // defender
  { x: 0.34, y: 0.76 }, // defender
  { x: 0.48, y: 0.5 },  // midfielder, takes the kickoff
  { x: 0.62, y: 0.5 },  // striker
];

export const FORMATION_AWAY = [
  { x: 0.84, y: 0.5 },  // keeper
  { x: 0.66, y: 0.24 }, // defender
  { x: 0.66, y: 0.76 }, // defender
  { x: 0.52, y: 0.5 },  // midfielder
  { x: 0.38, y: 0.5 },  // striker
];

// Shot staging: which scene each ?shot= value asks for.
export const SHOTS = {
  cover: 'cover',
  play: 'play',
  goal: 'goal',
  end: 'end',
};
