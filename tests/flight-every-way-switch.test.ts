/**
 * p2.11 (issue #195), every way to play follows each world's switch. With the switch empty, every
 * mode plays today's 2D board, whose VoiceOver, keys and Reduce Motion this work leaves exactly as they are: it
 * reaches none of the new screen-reader words, layout or announcer. At the checkpoint (Sunset Forest and Endless)
 * only those two modes play the new board, and with every mode on all of them do. Which board plays each mode in
 * each state is pinned in tests/flight-play-switch.test.ts and tests/flight-canopy-switch.test.ts; the word list in
 * every state in tests/flight-lexicon.test.ts. The app ships the checkpoint (p1.17), so each test here starts from an
 * emptied set and the shipped modes go back at the end.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { worldIds, type WorldId } from '../src/arcade/types';
import * as choose from '../src/arcade/games/fruit-bat-flight/play/choose';

const served = choose.FLIGHT_3D as Set<WorldId | 'endless' | 'learn'>;
const shipped = [...served];
beforeEach(() => served.clear());
afterEach(() => served.clear());
afterAll(() => { for (const mode of shipped) served.add(mode); });

/** The new ways to play this work adds, by module. */
const NEW = ['play/voice', 'play/layout', 'play/announce'];
const OLD_BOARD = 'src/arcade/games/scrolling';

const STATES: [string, (WorldId | 'endless')[]][] = [
  ['empty', []],
  ['the checkpoint, Sunset Forest and Endless', ['w1', 'endless']],
  ['every mode', [...choose.FLIGHT_EVERY_MODE]],
];

describe('every way to play follows its world\'s switch', () => {
  it("today's 2D board reaches none of the new screen-reader words, layout or announcer", () => {
    for (const file of readdirSync(OLD_BOARD).filter((f) => /\.tsx?$/.test(f))) {
      const source = readFileSync(`${OLD_BOARD}/${file}`, 'utf8');
      for (const m of NEW) expect(source, `${file} imports ${m}`).not.toContain(`fruit-bat-flight/${m}`);
    }
  });

  it.each(STATES)('with the switch %s, only the modes switched on play the new board', (_, on) => {
    for (const mode of on) served.add(mode);
    for (const world of worldIds)
      expect(choose.playsFlight3D({ id: `${world}-1`, world }), world).toBe(on.includes(world));
    expect(choose.playsFlight3D('endless')).toBe(on.includes('endless'));
    // Number Canopy has its own id in the set: off until it is listed.
    expect(choose.canopy3DLevel({ id: 'learn-1', world: 'learn' }) !== null).toBe(on.includes('learn'));
  });
});
