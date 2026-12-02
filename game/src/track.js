// Emberwood Circuit — the track's shape and geometry.
// The circuit is a closed Catmull-Rom spline through twelve control points:
// a long main straight, a tight right-hand hairpin, an S-curve across the top
// and a left-hand sweeper back to the start. Everything else in the game
// (cars, race logic, rendering) reads the sampled centreline from here.

export const TRACK_HALF_WIDTH = 58;
export const WORLD_W = 2600;
export const WORLD_H = 1700;
export const SAMPLES_PER_SEGMENT = 60;

// Control points, clockwise. Start/finish sits on the main straight near [0].
const CONTROL = [
  [420, 1320],
  [950, 1360],
  [1520, 1310],
  [2050, 1240],
  [2340, 1010],
  [2280, 720],
  [1960, 560],
  [1560, 660],
  [1240, 470],
  [820, 520],
  [520, 720],
  [330, 1010],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function wrapIndex(track, i) {
  const n = track.points.length;
  return ((i % n) + n) % n;
}

/** Sample the spline into a dense centreline and precompute tangents/curvature. */
export function buildTrack() {
  const points = [];
  const n = CONTROL.length;
  for (let s = 0; s < n; s++) {
    const p0 = CONTROL[(s - 1 + n) % n];
    const p1 = CONTROL[s];
    const p2 = CONTROL[(s + 1) % n];
    const p3 = CONTROL[(s + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
      points.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  const count = points.length;
  const tangents = new Array(count);
  const curvature = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = points[wrapIndex({ points }, i - 1)];
    const b = points[wrapIndex({ points }, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    tangents[i] = [dx / len, dy / len];
  }
  for (let i = 0; i < count; i++) {
    const t0 = tangents[wrapIndex({ points }, i - 1)];
    const t1 = tangents[wrapIndex({ points }, i + 1)];
    const dot = Math.max(-1, Math.min(1, t0[0] * t1[0] + t0[1] * t1[1]));
    curvature[i] = Math.acos(dot);
  }
  let totalLen = 0;
  const cumLen = new Array(count + 1);
  cumLen[0] = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    totalLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cumLen[i + 1] = totalLen;
  }
  return { points, tangents, curvature, cumLen, totalLen, count };
}

export function pointAt(track, i) {
  return track.points[wrapIndex(track, i)];
}

export function tangentAt(track, i) {
  return track.tangents[wrapIndex(track, i)];
}

/** Largest curvature in the next `look` samples ahead of index i. */
export function curvatureAhead(track, i, look) {
  let worst = 0;
  for (let k = 0; k < look; k++) {
    const c = track.curvature[wrapIndex(track, i + k)];
    if (c > worst) worst = c;
  }
  return worst;
}

/**
 * Nearest centreline sample to (x, y). `hint` is the caller's last known index;
 * the search covers a window around it (cars move continuously) and falls back
 * to a full scan when the hint is stale. Returns { index, dist }.
 */
export function nearestOnTrack(track, x, y, hint) {
  const n = track.count;
  const pts = track.points;
  let best = -1;
  let bestD = Infinity;
  const scan = (from, to) => {
    for (let k = from; k < to; k++) {
      const i = ((k % n) + n) % n;
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  };
  if (Number.isFinite(hint)) {
    scan(hint - 70, hint + 70);
    // If the window found nothing close, the hint was stale: scan everything.
    if (bestD > 400 * 400) {
      bestD = Infinity;
      scan(0, n);
    }
  } else {
    scan(0, n);
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Signed lateral offset of (x, y) from the centreline at sample i. */
export function lateralOffset(track, i, x, y) {
  const p = pointAt(track, i);
  const t = tangentAt(track, i);
  // Right-hand normal of the tangent.
  return (x - p[0]) * -t[1] + (y - p[1]) * t[0];
}
