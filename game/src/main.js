// Emberwood GP — entry point. Builds the track, the four cars and the race,
// then runs a fixed-timestep loop: read input, step the simulation, render.
// Screenshot mode (?shot=start|play|end) runs the race on autopilot first
// and freezes the frame; see shots.js.

import { buildTrack } from './track.js';
import { makeCar, placeOnGrid } from './car.js';
import { makeDriver } from './opponents.js';
import { createRace, countdownLights } from './race.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { applyShot } from './shots.js';
import { stepRaceFrame } from './sim.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const track = buildTrack();
const audio = createAudio();
const input = createInput(canvas);
const renderer = createRenderer(track);

const game = {
  track,
  race: null,
  cars: [],
  drivers: [],
  player: null,
  input,
  audio,
  rng: mulberry32(20261203),
  frozen: false,
  shotMode: false,
  cameraOverride: null,
  paused: false,
};

const DRIVER_DEFS = [
  // name, number, colour, accent, length, skill, racing-line offset
  { name: 'TEAL FOX', number: 12, color: '#19b8a6', accent: '#d7fff6', length: 46, skill: 1.03, offset: -18, wobble: 6, wobblePhase: 0.0 },
  { name: 'GOLD COMET', number: 23, color: '#ffc21a', accent: '#fff3c4', length: 44, skill: 0.99, offset: 22, wobble: 8, wobblePhase: 2.1 },
  { name: 'VIOLET RAY', number: 31, color: '#7c5cff', accent: '#e3dcff', length: 47, skill: 0.96, offset: 30, wobble: 5, wobblePhase: 4.4 },
];

function setupRace() {
  const player = makeCar({
    name: 'EMBER 07', number: 7, color: '#ff5a1f', accent: '#ffd166',
    length: 48, width: 23, isPlayer: true,
  });
  const rivals = DRIVER_DEFS.map((d) => makeCar({ ...d, width: 22 }));
  const cars = [player, ...rivals];
  // Grid: two rows, player starts P3 so there is racing ahead and behind.
  placeOnGrid(rivals[0], track, 30, -28);
  placeOnGrid(rivals[1], track, 30, 28);
  placeOnGrid(player, track, 62, -28);
  placeOnGrid(rivals[2], track, 62, 28);
  game.player = player;
  game.cars = cars;
  game.drivers = DRIVER_DEFS.map((d, i) => makeDriver(rivals[i], d));
  game.race = createRace(cars, track);
  game.cameraOverride = null;
  game.paused = false;
}

setupRace();
const shot = applyShot(game);

let lastTime = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
let prevReds = -1;
let prevGreen = false;

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (!game.frozen && !game.paused) {
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= STEP && steps < 4) {
      stepRaceFrame(game, STEP, input.read());
      accumulator -= STEP;
      steps++;
    }
    if (steps === 4) accumulator = 0;
  }

  // Countdown beeps (live play only).
  if (!game.shotMode && game.race.phase === 'countdown') {
    const { reds, green } = countdownLights(game.race);
    if (reds !== prevReds && reds > 0) {
      audio.beep(false);
      prevReds = reds;
    }
    if (green && !prevGreen) audio.beep(true);
    prevGreen = green;
  }
  if (game.race.phase === 'racing') {
    prevReds = -1;
    prevGreen = false;
  }

  // One-shot keys.
  if (input.consume('restart')) setupRace();
  if (input.consume('mute')) audio.setMuted(!audio.isMuted());
  if (input.consume('pause')) game.paused = !game.paused;

  // Engine + skid sound follows the player car.
  if (!game.shotMode) {
    const kmh = Math.abs(game.player.speed) * 0.5;
    audio.update(kmh, input.read().throttle, Math.abs(game.player.slip) > 55);
  }

  renderer.render(ctx, game, STEP);

  if (game.paused) {
    ctx.fillStyle = 'rgba(6,8,12,0.6)';
    ctx.fillRect(0, 0, 1280, 800);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED — press P to resume', 640, 400);
  }
}

// Unlock audio on the first gesture.
const unlock = () => audio.unlock();
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });

// First paint now, so a screenshot always has a finished frame.
renderer.render(ctx, game, STEP);
window.__shotReady = true;
window.__game = game;
requestAnimationFrame(frame);
