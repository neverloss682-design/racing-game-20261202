// Rendering — the track layer (pre-rendered once), cars, skid marks, smoke,
// the HUD (lap, position, speed, best lap), the minimap, countdown lights
// and the results screen. Everything is drawn on one canvas so a screenshot
// always shows the whole game: HUD included.

import { TRACK_HALF_WIDTH, WORLD_W, WORLD_H, pointAt, tangentAt } from './track.js';
import { TOTAL_LAPS, countdownLights, positionOf, bestLapOf, formatTime } from './race.js';
import { PEDALS } from './input.js';

const VIEW_W = 1280;
const VIEW_H = 800;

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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Paint the static world (grass, trees, asphalt, curbs, start line) once. */
export function buildTrackLayer(track) {
  const layer = document.createElement('canvas');
  layer.width = WORLD_W;
  layer.height = WORLD_H;
  const ctx = layer.getContext('2d');
  const rng = mulberry32(20261202);

  // Grass.
  ctx.fillStyle = '#2c5a31';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let i = 0; i < 5200; i++) {
    const x = rng() * WORLD_W;
    const y = rng() * WORLD_H;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.045)';
    ctx.beginPath();
    ctx.arc(x, y, 2 + rng() * 7, 0, Math.PI * 2);
    ctx.fill();
  }

  const path = () => {
    ctx.beginPath();
    ctx.moveTo(track.points[0][0], track.points[0][1]);
    for (let i = 1; i < track.count; i++) ctx.lineTo(track.points[i][0], track.points[i][1]);
    ctx.closePath();
  };

  // Gravel runoff, then asphalt, then a slightly lighter inner ribbon.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path();
  ctx.strokeStyle = '#6f6553';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 18;
  ctx.stroke();
  path();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 6;
  ctx.stroke();
  path();
  ctx.strokeStyle = '#3a3f47';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  path();
  ctx.strokeStyle = '#424852';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 - 14;
  ctx.stroke();

  // Centre dashed line.
  path();
  ctx.strokeStyle = '#e8c85a';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white curbs where the road bends hard (hairpin, S-curves).
  for (let i = 0; i < track.count; i += 2) {
    if (track.curvature[i] < 0.045) continue;
    const p = track.points[i];
    const t = track.tangents[i];
    const nx = -t[1];
    const ny = t[0];
    for (const side of [-1, 1]) {
      const cx = p[0] + nx * TRACK_HALF_WIDTH * side;
      const cy = p[1] + ny * TRACK_HALF_WIDTH * side;
      ctx.fillStyle = Math.floor(i / 2) % 2 === 0 ? '#d8442c' : '#f2ede2';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(t[1], t[0]));
      ctx.fillRect(-7, -5, 14, 10);
      ctx.restore();
    }
  }

  // Start/finish checker line across the road at sample 0.
  const p0 = pointAt(track, 0);
  const t0 = tangentAt(track, 0);
  const nx0 = -t0[1];
  const ny0 = t0[0];
  const ang0 = Math.atan2(t0[1], t0[0]);
  ctx.save();
  ctx.translate(p0[0], p0[1]);
  ctx.rotate(ang0);
  const cell = 14.5;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111214' : '#f5f2ea';
      ctx.fillRect(-cell + row * cell, -TRACK_HALF_WIDTH + col * cell, cell, cell);
    }
  }
  ctx.restore();

  // Trees well clear of the asphalt.
  for (let i = 0; i < 90; i++) {
    const x = 60 + rng() * (WORLD_W - 120);
    const y = 60 + rng() * (WORLD_H - 120);
    let clear = true;
    for (let s = 0; s < track.count; s += 6) {
      const dx = track.points[s][0] - x;
      const dy = track.points[s][1] - y;
      if (dx * dx + dy * dy < 150 * 150) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    const r = 16 + rng() * 16;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 6, y + 8, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d4522';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f6b35';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  return layer;
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -car.length / 2 + 3, -car.width / 2 + 4, car.length, car.width, 7);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#0c0d0f';
  const wx = car.length * 0.3;
  const wy = car.width * 0.52;
  for (const [x, y] of [[-wx, -wy], [wx, -wy], [-wx, wy], [wx, wy]]) {
    roundRect(ctx, x - 7, y - 4, 14, 8, 2);
    ctx.fill();
  }
  // Body.
  const grad = ctx.createLinearGradient(0, -car.width / 2, 0, car.width / 2);
  grad.addColorStop(0, car.color);
  grad.addColorStop(0.5, shade(car.color, -18));
  grad.addColorStop(1, car.color);
  ctx.fillStyle = grad;
  roundRect(ctx, -car.length / 2, -car.width / 2, car.length, car.width, 7);
  ctx.fill();
  // Nose stripe + racing stripe.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-car.length * 0.1, -3, car.length * 0.42, 6);
  // Cabin / glass.
  ctx.fillStyle = '#10161d';
  roundRect(ctx, -car.length * 0.12, -car.width * 0.34, car.length * 0.34, car.width * 0.68, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  roundRect(ctx, -car.length * 0.12, -car.width * 0.34, car.length * 0.12, car.width * 0.68, 5);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = '#14161a';
  roundRect(ctx, -car.length / 2 - 2, -car.width / 2 - 2, 6, car.width + 4, 2);
  ctx.fill();
  // Headlights and tail lights.
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(car.length / 2 - 2, -car.width / 2 + 3, 3, 5);
  ctx.fillRect(car.length / 2 - 2, car.width / 2 - 8, 3, 5);
  ctx.fillStyle = car.braking ? '#ff2d2d' : '#a31616';
  ctx.fillRect(-car.length / 2 - 1, -car.width / 2 + 3, 3, 5);
  ctx.fillRect(-car.length / 2 - 1, car.width / 2 - 8, 3, 5);
  // Number on the roof.
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), car.length * 0.05, 0);
  // Player marker.
  if (car.isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    roundRect(ctx, -car.length / 2 - 4, -car.width / 2 - 4, car.length + 8, car.width + 8, 9);
    ctx.stroke();
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(track) {
  const layer = buildTrackLayer(track);
  const camera = { x: 1300, y: 850, zoom: 0.8, shake: 0 };

  function updateCamera(game, dt) {
    const player = game.player;
    if (game.cameraOverride) {
      camera.x = game.cameraOverride.x;
      camera.y = game.cameraOverride.y;
      camera.zoom = game.cameraOverride.zoom;
      return;
    }
    const fx = Math.cos(player.angle);
    const fy = Math.sin(player.angle);
    const tx = player.x + fx * 150;
    const ty = player.y + fy * 150;
    const k = Math.min(1, 6 * dt);
    camera.x += (tx - camera.x) * k;
    camera.y += (ty - camera.y) * k;
    camera.zoom += (0.8 - camera.zoom) * k;
  }

  function drawWorld(ctx, game) {
    const shake = camera.shake;
    const sx = shake ? (Math.random() - 0.5) * shake : 0;
    const sy = shake ? (Math.random() - 0.5) * shake : 0;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x + sx, -camera.y + sy);
    ctx.drawImage(layer, 0, 0);
    // Skid marks.
    ctx.lineCap = 'round';
    for (const car of game.race.cars) {
      for (const m of car.skid) {
        ctx.strokeStyle = `rgba(12,12,14,${0.5 * m.life})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
      }
      for (const s of car.smoke) {
        ctx.fillStyle = `rgba(220,220,220,${0.35 * s.life})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Cars, slowest first so the leaders draw on top.
    const order = [...game.race.cars].sort((a, b) => a.progress - b.progress);
    for (const car of order) drawCar(ctx, car);
    ctx.restore();

    // Speed lines at high speed.
    const speed = Math.abs(game.player.speed);
    if (speed > 430 && game.race.phase === 'racing') {
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const y = Math.random() * VIEW_H;
        const len = 40 + Math.random() * 90;
        const x = Math.random() < 0.5 ? Math.random() * 130 : VIEW_W - Math.random() * 130;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len, y);
        ctx.stroke();
      }
    }
  }

  function drawMinimap(ctx, game) {
    const box = { x: VIEW_W - 268, y: VIEW_H - 178, w: 248, h: 158 };
    ctx.fillStyle = 'rgba(8,10,14,0.78)';
    roundRect(ctx, box.x, box.y, box.w, box.h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, box.x, box.y, box.w, box.h, 10);
    ctx.stroke();
    const s = Math.min((box.w - 24) / WORLD_W, (box.h - 24) / WORLD_H);
    const ox = box.x + (box.w - WORLD_W * s) / 2;
    const oy = box.y + (box.h - WORLD_H * s) / 2;
    ctx.strokeStyle = '#d7dde5';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const pts = game.track.points;
    ctx.moveTo(ox + pts[0][0] * s, oy + pts[0][1] * s);
    for (let i = 4; i < pts.length; i += 4) ctx.lineTo(ox + pts[i][0] * s, oy + pts[i][1] * s);
    ctx.closePath();
    ctx.stroke();
    for (const car of game.race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('EMBERWOOD CIRCUIT', box.x + 10, box.y + 16);
  }

  function drawHud(ctx, game) {
    const race = game.race;
    const player = game.player;
    const lap = Math.min(TOTAL_LAPS, player.lap + 1);
    const pos = positionOf(race, player);
    const kmh = Math.round(Math.abs(player.speed) * 0.5);

    // Top bar.
    ctx.fillStyle = 'rgba(8,10,14,0.82)';
    ctx.fillRect(0, 0, VIEW_W, 66);
    ctx.fillStyle = '#ff5a1f';
    ctx.fillRect(0, 66, VIEW_W, 4);

    ctx.textBaseline = 'alphabetic';
    // Lap.
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('LAP', 24, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 34px Arial, sans-serif';
    ctx.fillText(`${lap}/${TOTAL_LAPS}`, 24, 56);
    // Best lap.
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('BEST LAP', 150, 24);
    ctx.fillStyle = '#ffd166';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText(formatTime(bestLapOf(player)), 150, 52);
    // Position, centre.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('POSITION', VIEW_W / 2, 24);
    ctx.fillStyle = pos === 1 ? '#ffd166' : '#ffffff';
    ctx.font = '800 34px Arial, sans-serif';
    ctx.fillText(`P${pos}`, VIEW_W / 2 - 18, 56);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText('/ 4', VIEW_W / 2 + 34, 54);
    // Race time — frozen at the player's finish once they cross the line.
    const shownTime = player.finished ? player.finishTime : race.time;
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('TIME', VIEW_W / 2 + 130, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText(formatTime(shownTime), VIEW_W / 2 + 130, 52);
    // Speed, right.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 40px Arial, sans-serif';
    ctx.fillText(String(kmh), VIEW_W - 92, 52);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 15px Arial, sans-serif';
    ctx.fillText('km/h', VIEW_W - 24, 52);
    ctx.fillStyle = player.offTrack ? '#ff6b4a' : '#7ee787';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText(player.offTrack ? 'OFF TRACK — SLOW DOWN' : 'EMBERWOOD GP', VIEW_W - 24, 24);

    drawMinimap(ctx, game);

    // Controls hint.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillText('↑ / W throttle    ↓ / S brake    ← → steer    SPACE drift    R restart    M sound', 24, VIEW_H - 16);

    drawPedals(ctx, game);
  }

  function drawPedals(ctx, game) {
    if (game.shotMode) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const key of ['left', 'right', 'brake', 'gas']) {
      const p = PEDALS[key];
      const active = game.input.pedal[key];
      ctx.fillStyle = active ? 'rgba(255,90,31,0.55)' : 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 15px Arial, sans-serif';
      ctx.fillText(p.label, p.x, p.y);
    }
  }

  function drawCountdown(ctx, game) {
    const race = game.race;
    if (race.phase !== 'countdown') return;
    const { reds, green } = countdownLights(race);
    const cx = VIEW_W / 2;
    const cy = 250;
    ctx.fillStyle = 'rgba(8,10,14,0.85)';
    roundRect(ctx, cx - 190, cy - 70, 380, 140, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EMBERWOOD GP — 3 LAPS', cx, cy - 42);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx - 64 + i * 64, cy + 16, 24, 0, Math.PI * 2);
      ctx.fillStyle = i < reds ? '#ff2d2d' : '#3a2020';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (green) {
      ctx.fillStyle = '#37d67a';
      ctx.font = '800 30px Arial, sans-serif';
      ctx.fillText('GO!', cx, cy + 52);
    }
  }

  function drawMessage(ctx, game) {
    const race = game.race;
    if (race.phase === 'racing' && race.message) {
      ctx.fillStyle = '#ffd166';
      ctx.font = '800 44px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(race.message, VIEW_W / 2, 170);
    }
    if (race.phase === 'countdown') drawCountdown(ctx, game);
  }

  function drawResults(ctx, game) {
    const race = game.race;
    if (!race.playerFinished) return;
    ctx.fillStyle = 'rgba(6,8,12,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const bx = VIEW_W / 2 - 330;
    const by = 130;
    ctx.fillStyle = '#10131a';
    roundRect(ctx, bx, by, 660, 480, 18);
    ctx.fill();
    ctx.strokeStyle = '#ff5a1f';
    ctx.lineWidth = 3;
    roundRect(ctx, bx, by, 660, 480, 18);
    ctx.stroke();
    const player = game.player;
    const pos = positionOf(race, player);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 40px Arial, sans-serif';
    ctx.fillText('RACE COMPLETE', VIEW_W / 2, by + 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px Arial, sans-serif';
    ctx.fillText(`YOU FINISHED P${pos} OF 4`, VIEW_W / 2, by + 100);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText(`TOTAL TIME  ${formatTime(player.finishTime)}      BEST LAP  ${formatTime(bestLapOf(player))}`, VIEW_W / 2, by + 134);
    let y = by + 190;
    for (const idx of race.positions) {
      const car = race.cars[idx];
      const p = positionOf(race, car);
      const gap = car.finishTime ? formatTime(car.finishTime) : '—';
      ctx.textAlign = 'left';
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(bx + 60, y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px Arial, sans-serif';
      ctx.fillText(`P${p}`, bx + 92, y);
      ctx.font = '700 22px Arial, sans-serif';
      ctx.fillText(car.isPlayer ? `${car.name}  (YOU)` : car.name, bx + 150, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#d7dde5';
      ctx.font = '700 20px Arial, sans-serif';
      ctx.fillText(gap, bx + 600, y);
      y += 46;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px Arial, sans-serif';
    ctx.fillText('Press R to race again', VIEW_W / 2, by + 440);
  }

  function drawStartPrompt(ctx, game) {
    if (game.race.phase !== 'countdown' || game.shotMode) return;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Hold ↑ to launch on green — brake early for the hairpin', VIEW_W / 2, VIEW_H - 46);
  }

  return {
    camera,
    render(ctx, game, dt) {
      updateCamera(game, dt);
      camera.shake = game.player.offTrack && Math.abs(game.player.speed) > 120 ? 5 : 0;
      ctx.fillStyle = '#2c5a31';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      drawWorld(ctx, game);
      drawHud(ctx, game);
      drawMessage(ctx, game);
      drawResults(ctx, game);
      drawStartPrompt(ctx, game);
    },
  };
}
