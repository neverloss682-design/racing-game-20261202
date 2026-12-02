# Emberwood GP — Sunset Circuit Racing

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/neverloss682-design/racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/neverloss682-design/racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A complete 2D top-down racing game: 3 laps around the original Emberwood
Circuit — a long main straight, a tight right-hand hairpin, an S-curve across
the top and a left-hand sweeper back to the start/finish line. You drive the
orange Ember 07 against three AI rivals (Teal Fox, Gold Comet, Violet Ray)
who brake early for corners, hold their own racing lines and stay close for
the whole race thanks to light rubber-banding.

## How to play

- **Arrow keys / WASD** — throttle, brake, steer
- **SPACE** — drift (handbrake; the tail steps out, tyre marks and smoke show it)
- **R** — restart the race · **P** — pause · **M** — mute
- Mouse / touch: on-screen ◀ ▶ BRK GAS pedals work too.

The HUD shows lap (1–3), position (P1–P4), race time, best lap and speed in
km/h; the minimap shows the whole circuit and every car. Off the asphalt the
car drags on the grass, so braking early for the hairpin is what wins races.
Engine hum and skid sounds are synthesised with WebAudio oscillators — no
audio files.

## How to run

Serve `game/` with any static HTTP server and open `index.html` in desktop
Chrome:

```sh
cd game && python3 -m http.server 8080
# open http://localhost:8080/
```

No build step, no network requests, no external assets — everything is a
file under `game/`.

Deterministic screenshots: `?shot=start` (grid under red lights),
`?shot=play` (lap 2, pack bunched through a corner),
`?shot=overtake` (side-by-side mid-pass), `?shot=end` (results screen).
Each runs the real race simulation on autopilot and freezes the frame.

## Layout

- `game/index.html` — canvas page, loads the game
- `game/src/track.js` — Emberwood Circuit: spline centreline + geometry
- `game/src/car.js` — arcade car physics (grip, drift, grass, collisions)
- `game/src/opponents.js` — AI drivers: racing line, corner speed, rubber-band
- `game/src/race.js` — countdown, laps, positions, timing, finish
- `game/src/render.js` — track layer, cars, HUD, minimap, results screen
- `game/src/input.js` — keyboard + on-screen pedals
- `game/src/audio.js` — WebAudio engine/skid/countdown sounds
- `game/src/sim.js` — one fixed simulation tick, shared by live play and shots
- `game/src/shots.js` — deterministic `?shot=` staging
- `game/src/main.js` — entry point: fixed-timestep loop
- `screenshots/` — 4 real renders of the game's own code (cover first)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output`
  and writes `/output/dossier.json` with `buildDossier`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
