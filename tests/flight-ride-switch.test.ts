/**
 * Amendment 2, #463 and #464: the ride switch as the app ships it, read from the real play/switch.ts (no mocks). This
 * is the one place its shipped value is pinned: every mode, all six worlds, Number Canopy ('learn') and Endless, so the
 * 3D stage rides Tavi through the raised forest. Since the 2D flight was retired (p1.13, issue #197) it is the only
 * switch left; p1.13b removes it with the glider-era code (the words and pictures already ride without it).
 *
 * - RIDE_LOOK empty is refused too. The glider's intros were deleted at the look checkpoint (#464), so every mode always
 *   speaks the ride's intro (play/lessonWords.ts `flightSpeech`). Emptying RIDE_LOOK would play the glider with the
 *   ride's words. To roll the look back, revert the merge commit, not the switch.
 *
 * Tests may still empty RIDE_LOOK, for the glider-era proofs, only through tests/helpers/ride-switch.ts (or by emptying
 * it inside one test and putting it back); the app never ships it so.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FLIGHT_EVERY_MODE } from '../src/arcade/games/fruit-bat-flight/play/choose';
import * as sw from '../src/arcade/games/fruit-bat-flight/play/switch';

/** Every mode by the ids the code uses, the six worlds, Number Canopy and Endless. */
const EVERY = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];

describe('the ride switch as shipped', () => {
  it('ships every mode riding Tavi, written out as an inert Set, and is the only switch the module holds', () => {
    expect([...sw.RIDE_LOOK]).toEqual(EVERY);
    // The same ids as choose.ts's list of every mode.
    expect([...sw.RIDE_LOOK].sort()).toEqual([...FLIGHT_EVERY_MODE].sort());
    // Written out in the file exactly so (tests/arcade-art-imports.test.ts).
    const file = readFileSync('src/arcade/games/fruit-bat-flight/play/switch.ts', 'utf8');
    expect(file).toContain("export const RIDE_LOOK: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);");
    expect(Object.keys(sw)).toEqual(['RIDE_LOOK']);
  });
});
