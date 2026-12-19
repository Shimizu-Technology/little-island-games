/**
 * One drawn frame of a flight, as the board runs it: the rules first, then the forest draws what they
 * say. The forest only reads the flight (its view, the cues, Tavi's cheers and the tailwind), so nothing
 * it draws, Endless's change of scenery included, can change the rules. tests/flight-worlds-play.test.ts
 * drives this same function.
 */
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { FlightRun } from './controller';
import type { FlightStage } from './scene';

export function drawFlightFrame(run: FlightRun, stage: FlightStage, dt: number, width: number, height: number, reduced: boolean, sky?: Atmosphere) {
  run.step(dt);
  stage.update(run.view(), dt, width, height, reduced, sky, run.moments, run.cheers, run.tailwind());
}
