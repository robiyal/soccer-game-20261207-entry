# DERBY KAMPUNG — Final Senja

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/robiyal/soccer-game-20261207-entry/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/robiyal/soccer-game-20261207-entry/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Game: soccer](https://img.shields.io/badge/game-soccer-green)](game/index.html)

A complete, original 5v5 soccer game in plain 2D canvas — no libraries,
no network requests, no build step. One village derby at sunset: Merah
Kampung vs Biru Senja, two minutes on the clock, and a crowd that jumps
when the net ripples.

## How it plays

- **Move** with WASD or the arrow keys. **Pass** with Space (or click a
  teammate), **sprint** with Shift, **shoot** with J or K.
- Sprinting drains stamina; walking restores it. A tired shot is weaker,
  so build the attack instead of chasing the ball.
- The away team presses, covers passing lanes, and its keeper shadows
  the ball on the line. Your teammates spread into passing triangles.
- Score, and the crowd erupts: GOOOL! banner, jumping stands, a short
  freeze before the restart kickoff.
- The clock runs 2:00 down to 0:00. Full time blows the whistle three
  times and shows the result. A draw goes to a penalty shootout — five
  kicks each, then sudden death.

## Why this shape

Passing builds attacks instead of ball-chasing: a pass leads the
receiver's run, a sprint costs stamina, and a shot lifts off the grass
when the meter is full. Every decision has a cost, and the scoreboard,
clock, stamina bar and crowd reaction are all readable frozen in a
screenshot.

## Files

- `game/index.html` — the page, canvas 1280x720
- `game/src/config.js` — pitch, match length, speed, stamina, teams
- `game/src/input.js` — keyboard + mouse intents
- `game/src/audio.js` — synthesized whistle, kicks and crowd cheer
- `game/src/physics.js` — ball friction, posts, goals, passing, shooting
- `game/src/ai.js` — pressing, keepers, support runs, autopilot
- `game/src/stamina.js` — the sprint / recovery economy
- `game/src/match.js` — kickoff, goals, clock, penalties, result
- `game/src/crowd.js` — stand energy and goal celebrations
- `game/src/render.js` — pitch, kits, ball, scoreboard, banners
- `game/src/shots.js` — deterministic staged scenes (?shot=cover|play|goal|end)
- `game/src/main.js` — fixed-timestep loop and the debug handle

Play it locally with `node serve.ts`, then open http://localhost:8080.
