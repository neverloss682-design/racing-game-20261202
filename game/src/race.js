// Race state — countdown lights, laps, positions, timing and the finish.
// Progress is continuous centreline distance: each car's nearest sample is
// unwrapped against its previous sample so laps count even mid-corner.

export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3.0;

export function createRace(cars, track) {
  return {
    cars,
    track,
    phase: 'countdown', // countdown | racing | finished
    countdown: COUNTDOWN_SECONDS,
    time: 0,
    playerFinished: false,
    positions: cars.map((_, i) => i), // car indexes, best first
    message: '',
    messageUntil: 0,
    winner: null,
  };
}

/** How many start lights are lit (0..3); green once the countdown is over. */
export function countdownLights(race) {
  if (race.phase !== 'countdown') return { reds: 0, green: true };
  const elapsed = COUNTDOWN_SECONDS - race.countdown;
  return { reds: Math.min(3, Math.floor(elapsed / 1) + 1), green: false };
}

function unwrapDelta(prev, next, count) {
  let d = next - prev;
  if (d > count / 2) d -= count;
  if (d < -count / 2) d += count;
  return d;
}

export function updateRace(race, dt) {
  const track = race.track;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const car of race.cars) car.lapStart = 0;
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.time += dt;
  for (const car of race.cars) {
    const prevIdx = car.prevIdx === undefined ? car.trackIdx : car.prevIdx;
    car.progress += unwrapDelta(prevIdx, car.trackIdx, track.count);
    car.prevIdx = car.trackIdx;
    const lap = Math.floor(car.progress / track.count);
    if (lap > car.lap) {
      car.lap = lap;
      const lapTime = race.time - car.lapStart;
      car.lapStart = race.time;
      if (car.lap >= 1 && car.lap <= TOTAL_LAPS) car.lapTimes.push(lapTime);
      if (car.isPlayer) {
        if (car.lap === TOTAL_LAPS) {
          car.finished = true;
          car.finishTime = race.time;
        } else if (car.lap === TOTAL_LAPS - 1) {
          race.message = 'FINAL LAP';
          race.messageUntil = race.time + 2.5;
        }
      } else if (car.lap >= TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = race.time;
      }
    }
  }

  // Positions: furthest along wins; finished cars keep their finish order.
  race.positions = [...race.cars.keys()].sort((a, b) => {
    const ca = race.cars[a];
    const cb = race.cars[b];
    if (ca.finished && cb.finished) return ca.finishTime - cb.finishTime;
    if (ca.finished) return -1;
    if (cb.finished) return 1;
    return cb.progress - ca.progress;
  });

  const player = race.cars.find((c) => c.isPlayer);
  if (player && player.finished && !race.playerFinished) {
    race.playerFinished = true;
    race.winner = race.cars[race.positions[0]];
  }
  // The results screen appears as soon as the player finishes, but the race
  // itself runs on until every rival crosses the line (or 25 s pass), so
  // the standings show a real time for every car.
  if (race.playerFinished) {
    const allDone = race.cars.every((c) => c.finished);
    if (allDone || race.time > player.finishTime + 25) {
      race.phase = 'finished';
    }
  }
  if (race.message && race.time > race.messageUntil) race.message = '';
}

/** 1-based position of a car, or 0 when the race has not started. */
export function positionOf(race, car) {
  return race.positions.indexOf(race.cars.indexOf(car)) + 1;
}

export function bestLapOf(car) {
  if (car.lapTimes.length === 0) return 0;
  return Math.min(...car.lapTimes);
}

export function formatTime(t) {
  if (!t || t <= 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t - Math.floor(t)) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
