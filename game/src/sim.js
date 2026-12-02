// Simulation step — one fixed tick of the race, shared by the live game loop
// and by the deterministic autopilot that stages the screenshots. Cars hold
// still during the countdown; once the lights go green the player car and
// the three AI drivers all advance, then overlapping cars are pushed apart.

import { stepCar, collideCars } from './car.js';
import { driveAI } from './opponents.js';
import { updateRace } from './race.js';

export function stepRaceFrame(game, dt, playerInput) {
  const race = game.race;
  updateRace(race, dt);
  if (race.phase !== 'racing') return;

  stepCar(game.player, game.track, playerInput, dt, game.rng);
  for (const driver of game.drivers) {
    const gapToPlayer = driver.car.progress - game.player.progress;
    const input = driveAI(driver, game.track, dt, race.time, gapToPlayer);
    stepCar(driver.car, game.track, input, dt, game.rng);
  }
  const cars = race.cars;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      collideCars(cars[i], cars[j]);
    }
  }
}
