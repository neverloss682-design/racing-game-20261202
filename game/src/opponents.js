// AI drivers — three rivals who chase the racing line, brake early for
// corners and stay close for the whole race. Each has a skill level, a
// preferred line offset and a little wobble so no two laps look identical.
// Rubber-banding keeps the field bunched: a rival behind the player runs a
// touch faster, one ahead a touch slower, never enough to feel rigged.

import { curvatureAhead, pointAt, tangentAt } from './track.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function makeDriver(car, opts) {
  return {
    car,
    skill: opts.skill, // 0.94 .. 1.04, scales cornering speed
    offset: opts.offset, // preferred lateral offset from the centreline
    wobble: opts.wobble || 0,
    wobblePhase: opts.wobblePhase || 0,
  };
}

/**
 * Steer one AI car for a step. Returns the input { throttle, brake, steer, drift }
 * for stepCar. `gapToPlayer` is in samples: negative when this car trails the
 * player, positive when it leads — used for the rubber-band.
 */
export function driveAI(driver, track, dt, time, gapToPlayer) {
  const car = driver.car;
  const idx = car.trackIdx;
  const speed = Math.abs(car.speed);

  // Aim at a point ahead on the line; faster cars look further ahead.
  const lookahead = Math.round(16 + speed * 0.05);
  const aimIdx = idx + lookahead;
  const aim = pointAt(track, aimIdx);
  const tan = tangentAt(track, aimIdx);
  const wob = Math.sin(time * 0.7 + driver.wobblePhase) * driver.wobble;
  const lat = driver.offset + wob;
  const tx = aim[0] - tan[1] * lat;
  const ty = aim[1] + tan[0] * lat;

  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(desired - car.angle);
  const steer = clamp(diff * 2.4, -1, 1);

  // Corner speed: the sharper the road ahead, the slower the target.
  const worst = curvatureAhead(track, idx, 46);
  let targetSpeed = 585 - worst * 4300;
  targetSpeed = clamp(targetSpeed, 225, 585) * driver.skill;

  // Rubber-band: trail the player and gain a little, lead and give a little.
  if (gapToPlayer !== undefined) {
    const band = clamp(-gapToPlayer * 0.00012, -0.045, 0.06);
    targetSpeed *= 1 + band;
  }

  let throttle = 0;
  let brake = 0;
  if (car.speed < targetSpeed) throttle = 1;
  else if (car.speed > targetSpeed + 45) brake = 0.85;
  else if (car.speed > targetSpeed) throttle = 0.35;

  // Drift the hairpin when the turn is sharp and we carry speed.
  const drift = Math.abs(diff) > 0.55 && speed > 300;

  // Stuck rescue: if barely moving for a while, reverse briefly is handled by
  // the caller; here just make sure we never sit at zero throttle on a straight.
  if (speed < 25 && throttle === 0) throttle = 1;

  return { throttle, brake, steer, drift };
}
