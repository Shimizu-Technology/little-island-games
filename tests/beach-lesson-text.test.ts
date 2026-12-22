/**
 * BB1.23 (issue #291): Beach Ball's three spoken intros. The 3D beach speaks its own three keys, which name the child's
 * Islander and the flick, follow the line rules (two sentences at most, 14 words or fewer each) and are recorded word
 * for word in both voices. Today's three keys keep their words and recorded clips, pinned
 * here by hash, for the 2D game. Every other game's lesson, words, Helper line and intro is the same whichever Beach
 * Ball worlds are on.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { beachSpeech } from '../src/arcade/games/beach-ball/play/cardWords';
import { BEACH_3D } from '../src/arcade/games/beach-ball/play/choose';
import { worldIds, type WorldId } from '../src/arcade/types';
import { UNRECORDED } from '../src/arcade/unrecorded';
import { lazyNames, lessonValue, type LazyNames } from './helpers/lesson-elements';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: function CrossingLesson() { return null; } }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null }));

type Mode = WorldId | 'endless';
const served = BEACH_3D as Set<Mode>;
const play = arcadePlays['beach-ball'];
// The app ships every world, Counting Coast and Free Play on for the gate build (BB1.24), and each test puts that set back after it.
const SHIPPED: readonly Mode[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
const serve = (...on: Mode[]) => { served.clear(); for (const world of on) served.add(world); };
afterEach(() => serve(...SHIPPED));

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
const INTRO = 'arcade-beach-intro', TOGETHER = 'arcade-beach-together', COUNT = 'arcade-beach-count';
const in3D = (key: string) => `${key}-3d`;
// These are the words of today's three keys, and their clips in both voices as scripts/public-audio-receipt.json records them.
const TODAY: Record<string, { words: string; warm: string; calm: string }> = {
  [INTRO]: { words: '955d44611f923e819e2f989bc6d3cf386e7767e5d753d9799ac4c3ed31effc44', warm: '5c938466582b84ad7db993dcabb7df44e16315de2e90ccac6e691c121e5aae06', calm: '52a7bdb5c846802aabc213fd45588679ca8b611c3614fdae35278bbb6e4275bd' },
  [TOGETHER]: { words: '03aea34c0e8b1ffe50a77ca916e4e3c07a4e70108e2739ffec7166d44a722144', warm: 'fe0cbe84478077c099ee8b468c7cee1772315e636ac8a1e979a648fcd8b47b11', calm: '838f378113638a7effc8b63b535692ac608e8270b22bdb4807cde24b7b32e099' },
  [COUNT]: { words: '383f4a81f7060c943799c49c2fb130f09299fab5772819626de71e7a3840f6a9', warm: 'eb6383a4d8e756f7f453097c847efe9a0a1b46b55b15d7c10dee6121fc598ebe', calm: '2ca2f31e3e35a01d83f3a4182565f9e1b8f3d6e1e5aea913278ee908ee0d8381' },
};
const KEYS = Object.keys(TODAY);
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

describe('the spoken intros', () => {
  it("are today's while the switch is empty", () => {
    expect([...BEACH_3D]).toEqual(SHIPPED);
    serve();
    for (const learning of [false, true]) for (const together of [false, true]) {
      expect(beachSpeech(learning, together)).toBeUndefined();
      expect(play.speech(learning, together)).toBe(together ? TOGETHER : learning ? COUNT : INTRO);
    }
  });

  it("are the 3D ones under a mixed switch: the count only with Counting Coast on, the other two with any arcade world or Free Play on", () => {
    const sets: readonly (readonly Mode[])[] = [['w1'], ['w6'], ['endless'], ['w1', 'endless'], ['learn'], ['w2', 'learn'], [...worldIds, 'endless']];
    for (const on of sets) {
      serve(...on);
      const arcade = on.some(world => world !== 'learn'), count = on.includes('learn'), name = on.join(' ');
      expect(play.speech(false, false), name).toBe(arcade ? in3D(INTRO) : INTRO);
      for (const learning of [false, true]) expect(play.speech(learning, true), name).toBe(arcade ? in3D(TOGETHER) : TOGETHER);
      expect(play.speech(true, false), name).toBe(count ? in3D(COUNT) : COUNT);
    }
  });

  it("follow the level with the checkpoint's switch: 3D for World 1 and Free Play, today's for Worlds 2 to 6 and Counting Coast", () => {
    serve('w1', 'endless');
    for (const level of [...play.levels, 'endless' as const]) {
      const on = level === 'endless' || level.world === 'w1', learning = level !== 'endless' && level.world === 'learn';
      const name = level === 'endless' ? level : level.id;
      expect(play.speech(learning, false, level), name).toBe(on ? in3D(INTRO) : learning ? COUNT : INTRO);
      expect(play.speech(learning, true, level), name).toBe(on ? in3D(TOGETHER) : TOGETHER);
    }
  });

  it("are the 3D ones for every level and Free Play with the shipped gate-build switch, Counting Coast's own included", () => {
    expect([...BEACH_3D]).toEqual(SHIPPED);
    for (const level of [...play.levels, 'endless' as const]) {
      const learning = level !== 'endless' && level.world === 'learn';
      const name = level === 'endless' ? level : level.id;
      expect(play.speech(learning, false, level), name).toBe(learning ? in3D(COUNT) : in3D(INTRO));
      expect(play.speech(learning, true, level), name).toBe(in3D(TOGETHER));
    }
  });

  it("keep today's three lines and their recorded clips in both voices exactly as they are, for the 2D game", () => {
    for (const key of KEYS) {
      expect(UNRECORDED.has(key), key).toBe(false);
      for (const words of [lines[key], clips[key]]) expect(sha256(words), key).toBe(TODAY[key].words);
      expect(sha256(readFileSync(`assets/audio/${key}.m4a`)), key).toBe(TODAY[key].warm);
      expect(sha256(readFileSync(`assets/audio/calm/${key}.m4a`)), key).toBe(TODAY[key].calm);
    }
  });

  it("speak the three 3D lines, recorded word for word in both voices", () => {
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    for (const key of KEYS.map(in3D)) {
      expect(lines, key).toHaveProperty(key);
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(clips[key], key).toBe(lines[key]);
      for (const file of [`assets/audio/${key}.m4a`, `assets/audio/calm/${key}.m4a`]) {
        expect(existsSync(file), file).toBe(true);
        expect(voices).toContain(`"${key}": require("../../${file}")`);
      }
    }
  });

  it("say each 3D line in one or two short sentences, with the child's Islander, and the flick in the two rally lines", () => {
    for (const key of KEYS.map(in3D)) {
      const sentences = lines[key].split(/(?<=[.!?])\s+/);
      expect(sentences.length, key).toBeLessThanOrEqual(2);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(14);
      expect(lines[key], key).toMatch(/Slide your Islander's paddle/);
    }
    for (const key of [INTRO, TOGETHER]) expect(lines[in3D(key)], key).toMatch(/[Ff]lick as you hit to angle/);
    for (const key of [INTRO, COUNT]) expect(lines[in3D(key)], key).toMatch(/past Bibi/);
    expect(lines[in3D(TOGETHER)]).toMatch(/^Play from opposite ends\./);
    expect(lines[in3D(COUNT)]).toMatch(/Count each splash together!$/);
  });
});

/** This is everything the screen asks of every other game's lesson, words, Helper line and intro, for every level and none. */
function others(names: LazyNames) {
  return arcadeGames.filter(g => g.id !== 'beach-ball').map(g => {
    const p = arcadePlays[g.id];
    return [g.id, [undefined, ...p.levels, 'endless' as const].flatMap(level => [false, true].flatMap(learning => [false, true].map(together => {
      const lesson = p.Teach ? (p.Teach as (p: object) => unknown)({ learning, together, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active: true, level }) : null;
      return [p.speech(learning, together, level), lesson && lessonValue(lesson, names), p.teachingDetail?.(learning, together, level), typeof p.helperDetail === 'function' ? p.helperDetail(learning, level) : p.helperDetail];
    })))];
  });
}

describe('every other game', () => {
  it('keeps its lesson, words, Helper line and intro whichever Beach Ball worlds are on', async () => {
    const names = await lazyNames(), off = others(names);
    expect(off).toHaveLength(arcadeGames.length - 1);
    expect(off.map(([id]) => id)).toContain('palm-patrol');
    serve(...worldIds, 'endless');
    const on = others(names);
    off.forEach((game, i) => expect(on[i], String(game[0])).toEqual(game));
  });
});
