// Car physics — one arcade model shared by the player and the AI drivers.
// A car has a heading, a forward speed and a lateral slip. Steering turns the
// heading; grip pulls the slip back to zero; drifting (handbrake or a hard
// turn at speed) keeps the slip alive so the tail steps out, at the cost of
// speed. Grass off the asphalt drags hard and caps the speed.

export const CAR_MAX_SPEED = 580; // px/s, about 290 km/h on the HUD scale
export const CAR_ACCEL = 470;
export const CAR_BRAKE = 980;
export const CAR_REVERSE_MAX = 170;

export function makeCar(opts) {
  return {
    name: opts.name,
    number: opts.number,
    color: opts.color,
    accent: opts.accent,
    length: opts.length || 46,
    width: opts.width || 22,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    slip: 0,
    offTrack: false,
    trackIdx: 0,
    progress: 0, // continuous centreline distance travelled (samples)
    lap: 0,
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    skid: [], // fading tyre-mark segments, {x1,y1,x2,y2,life}
    smoke: [], // {x,y,life,size}
    isPlayer: !!opts.isPlayer,
  };
}

/** Place a car on the grid, `back` samples behind the start line. */
export function placeOnGrid(car, track, back, lateral) {
  const idx = ((-back % track.count) + track.count) % track.count;
  const p = track.points[idx];
  const t = track.tangents[idx];
  car.x = p[0] - t[1] * lateral;
  car.y = p[1] + t[0] * lateral;
  car.angle = Math.atan2(t[1], t[0]);
  car.speed = 0;
  car.slip = 0;
  car.trackIdx = idx;
  car.prevIdx = idx;
  car.progress = -back;
  car.lap = 0;
  car.finished = false;
  car.finishTime = 0;
  car.lapTimes = [];
  car.skid = [];
  car.smoke = [];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance one car one step.
 * input: { throttle 0..1, brake 0..1, steer -1..1, drift bool }
 * Returns nothing; mutates the car (and appends skid marks / smoke).
 */
export function stepCar(car, track, input, dt, rng) {
  const speed = car.speed;
  const absSpeed = Math.abs(speed);
  const dir = speed >= 0 ? 1 : -1;
  car.braking = input.brake > 0;

  // --- longitudinal ---
  if (input.throttle > 0) {
    const top = car.offTrack ? 240 : CAR_MAX_SPEED;
    if (speed < top) car.speed += CAR_ACCEL * input.throttle * dt;
  }
  if (input.brake > 0) {
    if (speed > 0) car.speed -= CAR_BRAKE * input.brake * dt;
    else car.speed -= CAR_ACCEL * 0.6 * input.brake * dt; // reverse
    if (car.speed < -CAR_REVERSE_MAX) car.speed = -CAR_REVERSE_MAX;
  }
  // Drag: rolling + aero, plus a heavy grass penalty off the asphalt.
  car.speed -= car.speed * 0.12 * dt;
  car.speed -= Math.sign(car.speed) * 0.00045 * car.speed * car.speed * dt;
  if (car.offTrack) car.speed -= car.speed * 1.1 * dt;

  // --- steering ---
  const steerAuthority = clamp(absSpeed / 240, 0, 1) * (1 - 0.32 * absSpeed / CAR_MAX_SPEED);
  let turnRate = input.steer * 3.0 * steerAuthority;
  const drifting = input.drift && absSpeed > 210;
  if (drifting) turnRate *= 1.65;
  car.angle += turnRate * dir * dt;

  // --- lateral slip: drift builds it, grip bleeds it away ---
  if (drifting) {
    const targetSlip = input.steer * 150;
    car.slip += (targetSlip - car.slip) * Math.min(1, 5 * dt);
    car.speed -= 34 * dt; // sliding scrubs speed
  } else if (absSpeed > 300 && Math.abs(input.steer) > 0.75) {
    const targetSlip = input.steer * 55;
    car.slip += (targetSlip - car.slip) * Math.min(1, 3 * dt);
  } else {
    car.slip *= Math.exp(-8 * dt);
  }
  if (Math.abs(car.slip) < 0.5) car.slip = 0;

  // --- integrate ---
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  const vx = fx * car.speed + rx * car.slip;
  const vy = fy * car.speed + ry * car.slip;
  const oldX = car.x;
  const oldY = car.y;
  car.x += vx * dt;
  car.y += vy * dt;

  // Keep the car inside the world.
  car.x = clamp(car.x, 40, 2560);
  car.y = clamp(car.y, 40, 1660);

  // --- track position ---
  const near = nearestOnTrackLocal(track, car);
  car.trackIdx = near.index;
  car.offTrack = near.dist > 58;

  // --- tyre marks + smoke when sliding ---
  const sliding = Math.abs(car.slip) > 55 || (drifting && absSpeed > 240);
  if (sliding) {
    for (const side of [-1, 1]) {
      const wx = car.x - fx * car.length * 0.32 + rx * (car.width * 0.42) * side;
      const wy = car.y - fy * car.length * 0.32 + ry * (car.width * 0.42) * side;
      const px = oldX - fx * car.length * 0.32 + rx * (car.width * 0.42) * side;
      const py = oldY - fy * car.length * 0.32 + ry * (car.width * 0.42) * side;
      car.skid.push({ x1: px, y1: py, x2: wx, y2: wy, life: 1 });
    }
    if (rng() < 0.55) {
      car.smoke.push({
        x: car.x - fx * car.length * 0.4 + (rng() - 0.5) * 14,
        y: car.y - fy * car.length * 0.4 + (rng() - 0.5) * 14,
        life: 1,
        size: 5 + rng() * 7,
      });
    }
  }
  if (car.skid.length > 320) car.skid.splice(0, car.skid.length - 320);
  for (let i = car.skid.length - 1; i >= 0; i--) {
    car.skid[i].life -= dt * 0.12;
    if (car.skid[i].life <= 0) car.skid.splice(i, 1);
  }
  for (let i = car.smoke.length - 1; i >= 0; i--) {
    const s = car.smoke[i];
    s.life -= dt * 1.4;
    s.size += 26 * dt;
    if (s.life <= 0) car.smoke.splice(i, 1);
  }
}

// Local copy of the nearest-sample search so car.js stands alone.
function nearestOnTrackLocal(track, car) {
  const n = track.count;
  const pts = track.points;
  let best = car.trackIdx;
  let bestD = Infinity;
  for (let k = -70; k < 70; k++) {
    const i = (((car.trackIdx + k) % n) + n) % n;
    const dx = pts[i][0] - car.x;
    const dy = pts[i][1] - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (bestD > 400 * 400) {
    bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const dx = pts[i][0] - car.x;
      const dy = pts[i][1] - car.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Push two overlapping cars apart (circle test on their centres). */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = (a.length + b.length) * 0.42;
  if (dist > 0.01 && dist < min) {
    const push = (min - dist) / 2;
    const nx = dx / dist;
    const ny = dy / dist;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    // Positional separation plus a small speed scrub: the cars slide past
    // each other instead of welding together and crawling.
    a.speed *= 0.97;
    b.speed *= 0.97;
    return true;
  }
  return false;
}
