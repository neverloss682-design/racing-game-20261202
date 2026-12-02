// Screenshot staging — deterministic ?shot= setups. The screenshots must be
// real renders of the game's own code, so each shot runs the actual race
// simulation on a fixed timestep with an autopilot driving the player car,
// then freezes the frame. No randomness outside the seeded RNG, so the same
// shot always shows the same moment.
//   ?shot=start — the grid under three red lights, about to launch.
//   ?shot=play  — mid-race, lap 2, the pack bunched through a corner.
//   ?shot=overtake — side-by-side with a rival on a straight, mid-pass.
//   ?shot=end   — the results screen after a full 3-lap race.

import { curvatureAhead } from './track.js';
import { makeDriver, driveAI } from './opponents.js';
import { stepRaceFrame } from './sim.js';
import { COUNTDOWN_SECONDS } from './race.js';

const DT = 1 / 60;

function runAutopilot(game, stopWhen, maxSteps) {
  const auto = makeDriver(game.player, { skill: 1.02, offset: -25, wobble: 0, wobblePhase: 0 });
  for (let step = 0; step < maxSteps; step++) {
    const input = driveAI(auto, game.track, DT, game.race.time, 0);
    stepRaceFrame(game, DT, input);
    if (stopWhen(game, step)) return true;
  }
  return false;
}

function packSpread(game) {
  let worst = 0;
  for (const driver of game.drivers) {
    const dx = driver.car.x - game.player.x;
    const dy = driver.car.y - game.player.y;
    const d = Math.hypot(dx, dy);
    if (d > worst) worst = d;
  }
  return worst;
}

export function applyShot(game) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  game.shotMode = true;
  game.audio.setMuted(true);

  if (shot === 'start') {
    // Three red lights lit, a breath from green, all four cars on the grid.
    game.race.countdown = COUNTDOWN_SECONDS - 2.6;
    game.cameraOverride = { x: game.player.x + 120, y: game.player.y - 40, zoom: 0.72 };
  } else if (shot === 'play') {
    // Race to lap 2 and freeze mid-corner with the whole pack in frame.
    runAutopilot(
      game,
      (g) =>
        g.player.lap >= 1 &&
        curvatureAhead(g.track, g.player.trackIdx, 20) > 0.04 &&
        packSpread(g) < 520,
      60 * 40,
    );
    game.cameraOverride = { x: game.player.x, y: game.player.y, zoom: 0.6 };
  } else if (shot === 'overtake') {
    // Freeze side-by-side with a rival on a straight, mid-overtake.
    runAutopilot(
      game,
      (g) => {
        if (g.race.time < 5 || Math.abs(g.player.speed) < 320) return false;
        for (const d of g.drivers) {
          const dp = Math.abs(d.car.progress - g.player.progress);
          const dx = d.car.x - g.player.x;
          const dy = d.car.y - g.player.y;
          if (dp < 30 && Math.hypot(dx, dy) < 95) return true;
        }
        return false;
      },
      60 * 40,
    );
    game.cameraOverride = { x: game.player.x, y: game.player.y, zoom: 0.62 };
  } else if (shot === 'end') {
    // Race the full 3 laps, then freeze on the results screen.
    runAutopilot(game, (g) => g.race.phase === 'finished', 60 * 200);
    game.cameraOverride = { x: game.player.x, y: game.player.y, zoom: 0.8 };
  } else {
    game.shotMode = false;
    return null;
  }

  game.frozen = true;
  return shot;
}
