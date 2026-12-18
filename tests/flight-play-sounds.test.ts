/**
 * p2.04 (issue #188, review S1): what the new flight plays for each cue. The last fruit of a trail
 * (`line`) plays the fruit sound as the others do; Game Over plays nothing after its last bump, so
 * the clear chime is heard only when a level is cleared.
 */
import { describe, expect, it } from 'vitest';
import { flightTone } from '../src/arcade/games/fruit-bat-flight/play/sounds';

describe('the flight\'s sounds', () => {
  it('plays the fruit sound for the last fruit of a trail, as for the others, without a buzz', () => {
    expect(flightTone('trail')).toEqual({ tone: 'flight-fruit', haptic: false });
    expect(flightTone('line')).toEqual({ tone: 'flight-fruit', haptic: false });
  });

  it('plays nothing for Game Over, and the clear chime only for a cleared level', () => {
    expect(flightTone('over')).toBeNull();
    expect(flightTone('clear')).toEqual({ tone: 'flight-clear', haptic: false });
  });

  it('keeps today\'s sounds and buzz for a lift, golden fruit and a bump', () => {
    expect(flightTone('lift')).toEqual({ tone: 'flight-flap', haptic: true });
    expect(flightTone('golden')).toEqual({ tone: 'flight-fruit', haptic: true });
    expect(flightTone('bump')).toEqual({ tone: 'flight-bump', haptic: true });
  });
});
