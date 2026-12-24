/**
 * p1.13 (issue #197): with the 2D game gone, Fruit Bat Flight speaks of one game only, the 3D ride. Every word a
 * child can see or hear from it is read here through the real modules, as the app ships: all 56 levels, Endless and
 * no level, through the play entry (goal, finish title, Helper and lesson words, the spoken intro and its words in
 * both speech manifests, the world note, card goals and names); the registry entry (name, tagline, hero line, worlds);
 * the dares; the closet; the screen-reader labels and lesson labels; and the result lines from the bot's own flights.
 * None may say the 2D game's flap, wings, bat, "one heart" or "free play". Two names stay: the level "Golden wings"
 * (each world's level 7, W1-7 first) and "fruit bat", Tavi's kind and the game's name.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { daresFor } from '../src/arcade/dares';
import { closetWords } from '../src/arcade/presentation';
import { outfitIds } from '../src/arcade/progress';
import type { ArcadeLevel } from '../src/arcade/types';
import { FLIGHT_SAY } from '../src/arcade/games/fruit-bat-flight/play/voice';
import { flightTerminal, surfaceLabel } from '../src/arcade/games/fruit-bat-flight/play/words';
import * as lesson from '../src/arcade/games/fruit-bat-flight/play/lessonWords';
import { flightLevel, flightLevels } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyDetail, canopyLevels } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { courseFor } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { engineOn } from '../src/arcade/games/fruit-bat-flight/flight/prove';
import { fly } from '../src/arcade/games/fruit-bat-flight/flight/bot';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

/** The 2D game's words. */
const OLD = /flap|\bwings?\b|\bbats?\b|one heart|free play/i;
/** The two names that stay: Tavi's kind and the game's name, and each world's level 7. */
const KEPT_KIND = /\bfruit bat\b/gi;
const KEPT_LEVEL = 'Golden wings';

const play = arcadePlays['fruit-bat-flight'];
const game = arcadeGames.find(g => g.id === 'fruit-bat-flight')!;
const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
const staged = JSON.parse(readFileSync('scripts/learn/arcade.json', 'utf8')) as Record<string, string>;

/** Every word a test read, labelled by where it shows. */
const lines: [where: string, text: string][] = [];
const say = (where: string, text: string | undefined | null) => { if (text) lines.push([where, text]); };
/** None of the words read says the 2D game's, once the kept names are taken out; gives back how many were read. */
const clean = () => {
  const read = lines.splice(0);
  expect(read.filter(([, text]) => OLD.test(text.replace(KEPT_KIND, '')))).toEqual([]);
  return read.length;
};
const keyWords = (where: string, key: string) => {
  expect(speech[key], `${where}: ${key} has words`).toBeTruthy();
  expect(staged[key], `${where}: ${key} is staged with the same words`).toBe(speech[key]);
  say(`${where} (${key})`, speech[key]);
};

describe("Fruit Bat Flight's words, as it ships", () => {
  it('reads all 56 levels, Endless and no level through the play entry', () => {
    expect(play.levels).toHaveLength(56);
    const places: (ArcadeLevel | 'endless')[] = [...play.levels, 'endless'];
    for (const level of places) {
      const at = level === 'endless' ? 'endless' : level.id;
      for (const together of [false, true]) {
        say(`${at} goal`, play.goal?.(level, together));
        for (const learning of [false, true]) {
          say(`${at} teaching`, play.teachingDetail?.(learning, together, level));
          keyWords(`${at} speech`, play.speech(learning, together, level));
          keyWords(`${at} start`, (play.startSpeech ?? play.speech)(learning, together, level));
        }
      }
      say(`${at} cleared`, typeof play.clearedTitle === 'function' ? play.clearedTitle(level) : play.clearedTitle);
      for (const learning of [false, true]) say(`${at} helper`, typeof play.helperDetail === 'function' ? play.helperDetail(learning, level) : play.helperDetail);
      if (level !== 'endless') {
        say(`${at} world note`, play.worldNote?.(level.world));
        if (level.name !== KEPT_LEVEL) say(`${at} name`, level.name);
        for (const goal of level.goals) say(`${at} card goal`, goal);
      }
    }
    // No level: the lesson, its words, the intro and Helper, learning or not.
    for (const learning of [false, true]) {
      for (const together of [false, true]) {
        say(`no level teaching`, play.teachingDetail?.(learning, together));
        keyWords('no level speech', play.speech(learning, together));
      }
      say('no level helper', typeof play.helperDetail === 'function' ? play.helperDetail(learning) : play.helperDetail);
    }
    // Only each flying world's level 7 is named Golden wings, and its name is the one kept.
    expect(play.levels.filter(l => OLD.test(l.name)).map(l => [l.id, l.name])).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6'].map(w => [`${w}-7`, KEPT_LEVEL]));
    expect(clean()).toBeGreaterThan(57 * 20);
  });

  it('reads the registry entry, the dares, the closet and the labels', () => {
    say('name', game.name);
    say('tagline', game.tagline);
    say('hero', game.hero);
    for (const w of game.worlds) { say(`${w.id} world name`, w.name); say(`${w.id} world detail`, w.detail); }
    let dares = 0;
    for (const level of play.levels) for (const dare of daresFor('fruit-bat-flight', level.id)) {
      say(`${level.id} dare title`, dare.title);
      say(`${level.id} dare detail`, dare.detail);
      dares++;
    }
    expect(dares).toBe(2);
    const closet = closetWords['fruit-bat-flight']!()!;
    for (const [field, value] of Object.entries(closet)) if (typeof value === 'string') say(`closet ${field}`, value);
    for (const id of outfitIds) say(`closet ${id}`, closet.name(id));
    for (const endless of [false, true]) say(`surface ${endless ? 'endless' : 'level'}`, surfaceLabel(endless, true));
    for (const [name, value] of Object.entries(lesson)) if (typeof value === 'string') say(`lesson ${name}`, value);
    for (const value of [FLIGHT_SAY.tapToFly, FLIGHT_SAY.hit(0), FLIGHT_SAY.hit(1), FLIGHT_SAY.hit(4), FLIGHT_SAY.hearts(1), FLIGHT_SAY.trees(5, 12), FLIGHT_SAY.trees(40, null)]) say('voice', value);
    expect(clean()).toBeGreaterThan(30);
  });

  it("reads the result lines from the bot's own flights: a clean one and one with a hit in each world, and Endless", () => {
    const worlds = [...new Set(flightLevels().map(l => l.world))];
    expect(worlds).toHaveLength(6);
    for (const world of worlds) {
      const level = flightLevel(`${world}-1`)!, seed = level.seeds[0];
      for (const crash of [undefined, 3]) {
        const e = engineOn(courseFor(level, seed), level), { state } = fly(e.engine, e.create(seed, false), crash === undefined ? {} : { crash });
        const r = e.result(state)!;
        expect(r, `${level.id} ${crash}`).not.toBeNull();
        say(`${level.id} result`, flightTerminal(r).detail);
        say(`${level.id} voice result`, FLIGHT_SAY.result(r, false));
      }
    }
    // Endless ends only when the child finishes it from Pause: after 20 trees here.
    const seed = 1, e = engineOn(courseFor('endless', seed), null), { state } = fly(e.engine, e.create(seed), { stop: s => s.passed >= 20, maxSeconds: 120 });
    const r = e.result(e.reduce(state, { type: 'finish' }))!;
    expect(r).not.toBeNull();
    say('endless result', flightTerminal(r).detail);
    say('endless voice result', FLIGHT_SAY.result(r, true));
    for (const level of canopyLevels) for (const wrong of [0, 1, 3]) say(`${level.id} result`, canopyDetail(level.target, wrong));
    expect(clean()).toBe(6 * 2 * 2 + 2 + 8 * 3);
  });

  it('catches each of the 2D game\'s words, and lets only the kept names through', () => {
    for (const old of ['Tap to flap.', 'Little wings. A glowing forest adventure.', 'Tavi the bat', 'One heart in free play.', 'A wing.', 'Free play'])
      expect(OLD.test(old.replace(KEPT_KIND, '')), old).toBe(true);
    for (const kept of ['Fruit Bat Flight', 'Your Islander rides Tavi the fruit bat', 'What a glide!']) expect(OLD.test(kept.replace(KEPT_KIND, '')), kept).toBe(false);
  });
});
