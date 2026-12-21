/**
 * CC1.16 (issue #264): Canoe Cargo's "Show me" words and its four spoken lines for the 3D game. A level the switch
 * plays in 3D gets the final teaching words, matching its lesson; a level still off, and the call with no level,
 * keep today's (none: today's CargoTeaching draws its own). The 3D game speaks four keys of its own, whose words
 * follow the line rules Crab Crossing's did (two sentences at most, 14 words or fewer each), name the Islander as
 * the one loading and never Poko, and are recorded in both voices. Today's four keys
 * keep their words and recorded clips, pinned here by hash. Every other game's lesson, words, Helper line and intro
 * is unchanged, the same whichever Canoe Cargo worlds are on.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import type { ArcadeLevel, WorldId } from '../src/arcade/types';
import { UNRECORDED } from '../src/arcade/unrecorded';
import { createElement } from 'react';
import { lazyNames, lessonValue, type LazyNames } from './helpers/lesson-elements';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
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
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

afterEach(() => vi.resetModules());

type Level = ArcadeLevel | 'endless';
type El = { type: { name?: string; displayName?: string } | string | symbol; props: Record<string, unknown> };
/** The app's modules as they load when exactly these Canoe Cargo worlds play the 3D hold. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const sw = await import('../src/arcade/games/canoe-cargo/play/switch');
  const served = sw.CARGO_3D as Set<string>;
  served.clear();
  for (const w of on) served.add(w);
  const { arcadePlays } = await import('../src/arcade/plays');
  const { arcadeGames } = await import('../src/arcade/registry');
  const words = await import('../src/arcade/games/canoe-cargo/play/words');
  // The lazily loaded drawings of this very load, named so lessons from two loads compare by what they draw.
  return { plays: arcadePlays, games: arcadeGames, play: arcadePlays['canoe-cargo'], words, names: await lazyNames() };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type Play = Loaded['play'];

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
// The 3D game's own keys, recorded in both voices.
const CARGO_KEYS = ['arcade-cargo-intro-3d', 'arcade-cargo-goal-3d', 'arcade-cargo-sum-3d', 'arcade-cargo-sum-goal-3d'];
// Today's four keys, which the 2D game keeps speaking. Their words and clips are pinned by hash, so no copy of the
// words lives here.
const TODAY_WORDS: Record<string, string> = {
  'arcade-cargo-intro': '698d435e812cf614d8ac275bf3d62932e0e184b68596165f368e44d14542e876',
  'arcade-cargo-goal': '97e64b911cfa9f5d1a502cfbfeca6a3ac9e193311336bfb6815505f9c41c4b2e',
  'arcade-cargo-sum': '5325182c7de719d906ad8ad4870d71b12387e896f81ef8b13279dc90d9bff25a',
  'arcade-cargo-sum-goal': '1b87a07243829b46599200fd76e6319ddfb8d9bb3cd2d74b03a2d0e87c1eadfe',
};
// The recorded clips in both voices, as scripts/public-audio-receipt.json records them.
const TODAY_CLIPS: Record<string, string> = {
  'assets/audio/arcade-cargo-intro.m4a': '67b77c6ed088626b986742d9bf84c84e931dd28e28779b512026a8d947df33ba',
  'assets/audio/arcade-cargo-goal.m4a': '56378ffc2b09d2e0b9c88cb36dfd7787f45ee4f58f47ec169c9a2a229fee800e',
  'assets/audio/arcade-cargo-sum.m4a': '5e685872b91f0580d62abca4308485a07d74a25dca2174d8a8872be6ca030963',
  'assets/audio/arcade-cargo-sum-goal.m4a': '83a23cc3c548bb6555aeb165245f1f6506e7192b73c84cab08ccb349cf2e2430',
  'assets/audio/calm/arcade-cargo-intro.m4a': '2ef01ede86203fa0a84e90a4b594ba7d2a6aaad2917d0f4f18dd71289fef38e1',
  'assets/audio/calm/arcade-cargo-goal.m4a': 'a1f8f81cb1cfc34664b34ebceba32ff9c3327a7d4c24c876b7aa40d9ea32b112',
  'assets/audio/calm/arcade-cargo-sum.m4a': 'ec0d0f21fa7e63032dc21eb4179365dd10c22cb49522d889a4e4886b57bf7646',
  'assets/audio/calm/arcade-cargo-sum-goal.m4a': 'a2fbc479948bdf9bc0d1d249cbc505da65ad71c1394f456fb2513caeed4ac2df',
};
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
/** Words that would promise what the 3D game no longer has: a bundle-count limit, buttons always on, or a dashed outline. */
const RETIRED = /loads or fewer|bundles or fewer|\bpar\b|buttons|outline|dashed|rope/i;

const learningOf = (level?: Level) => !!level && level !== 'endless' && level.world === 'learn';
const name = (level?: Level) => (level === undefined ? 'no level' : level === 'endless' ? level : level.id);

/** Everything the screen asks of one game's lesson, words, Helper line and intro, for every level and none. */
function surfaceOf(play: Play, names: LazyNames) {
  const out: unknown[] = [play.speech(false), play.speech(true), play.speech(false, true), play.startSpeech?.(false), play.startSpeech?.(true)];
  const start = play.startSpeech as undefined | ((learning: boolean, together?: boolean, level?: Level) => string);
  for (const level of [undefined, ...play.levels, 'endless' as const]) {
    for (const learning of [false, true]) for (const together of [false, true]) {
      // The intro and start line, asked with the level as the screen asks (#360).
      out.push([name(level), learning, together, play.speech(learning, together, level), start?.(learning, together, level) ?? null]);
      // The lesson as the open sheet draws it, and as a closing or backgrounded sheet does.
      const lesson = [true, false].map((active) => {
        const el = play.Teach ? (play.Teach as (p: object) => El | null)({ learning, together, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active, level }) : null;
        // Palm Patrol's switched-on lesson (PP1.11) wraps a lazily loaded drawing, a new object on each load, so the
        // lesson is read by the names of what it draws (tests/helpers/lesson-elements.ts).
        return el && lessonValue(el, names);
      });
      out.push([
        name(level), learning, together,
        ...lesson,
        level === undefined ? null : play.ownLesson?.(level) ?? null,
        play.teachingDetail?.(learning, together, level) ?? null,
        typeof play.helperDetail === 'function' ? play.helperDetail(learning, level) : play.helperDetail ?? null,
      ]);
    }
  }
  return out;
}
const others = (m: Loaded) => Object.fromEntries(m.games.filter((g) => g.id !== 'canoe-cargo').map((g) => [g.id, surfaceOf(m.plays[g.id], m.names)]));

describe('the spoken lines', () => {
  it('speak today\'s keys with the switch empty, and with it on, the 3D keys for each level that plays in 3D', async () => {
    const off = (await withWorlds()).play;
    expect([off.speech(false), off.speech(true), off.startSpeech!(false), off.startSpeech!(true)]).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum', 'arcade-cargo-goal', 'arcade-cargo-sum-goal']);
    const on = (await withWorlds('w1', 'learn', 'endless')).play;
    const start = on.startSpeech as (learning: boolean, together?: boolean, level?: Level) => string;
    const lines = (level: Level) => [on.speech(learningOf(level), false, level), start(learningOf(level), false, level)];
    // A level that plays in 3D hears the 3D lines, Number Voyage its own; World 2 still plays today's game and hears today's.
    expect(lines(on.level('w1-1'))).toEqual(['arcade-cargo-intro-3d', 'arcade-cargo-goal-3d']);
    expect(lines('endless')).toEqual(['arcade-cargo-intro-3d', 'arcade-cargo-goal-3d']);
    expect(lines(on.level('learn-1'))).toEqual(['arcade-cargo-sum-3d', 'arcade-cargo-sum-goal-3d']);
    expect(lines(on.level('w2-1'))).toEqual(['arcade-cargo-intro', 'arcade-cargo-goal']);
    // With no level, the lines are today's.
    expect([on.speech(false), on.speech(true), on.startSpeech!(false), on.startSpeech!(true)]).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum', 'arcade-cargo-goal', 'arcade-cargo-sum-goal']);
  });

  it('keep today\'s four lines and their recorded clips in both voices exactly as they are, for the 2D game', () => {
    for (const [key, hash] of Object.entries(TODAY_WORDS)) {
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(sha256(lines[key]), key).toBe(hash);
      expect(sha256(clips[key]), key).toBe(hash);
    }
    for (const [path, hash] of Object.entries(TODAY_CLIPS)) expect(sha256(readFileSync(path)), path).toBe(hash);
    const receipt = readFileSync('scripts/public-audio-receipt.json', 'utf8');
    for (const [path, hash] of Object.entries(TODAY_CLIPS)) expect(receipt, path).toContain(`"${path.replace(/^assets\//, '')}": "${hash}"`);
  });

  it('have the four 3D lines recorded word for word in both voices, and none waits in src/arcade/unrecorded.ts', () => {
    for (const key of CARGO_KEYS) {
      expect(lines, key).toHaveProperty(key);
      expect(clips[key], key).toBe(lines[key]);
      expect(UNRECORDED.has(key), key).toBe(false);
      for (const voice of ['assets/audio', 'assets/audio/calm']) expect(existsSync(`${voice}/${key}.m4a`), `${voice}/${key}`).toBe(true);
    }
  });

  it('with every world on (the gate build), give each level and Endless its 3D lines, and every line any level or no level hears is recorded in both voices', async () => {
    const { play } = await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless');
    const start = play.startSpeech as (learning: boolean, together?: boolean, level?: Level) => string;
    const neural = readFileSync('src/content/neuralAudio.ts', 'utf8');
    const heard = new Set<string>();
    for (const level of [...play.levels, 'endless' as const]) for (const together of [false, true]) {
      const learning = learningOf(level), keys = [play.speech(learning, together, level), start(learning, together, level)];
      expect(keys, name(level)).toEqual(learning ? ['arcade-cargo-sum-3d', 'arcade-cargo-sum-goal-3d'] : ['arcade-cargo-intro-3d', 'arcade-cargo-goal-3d']);
      for (const key of keys) heard.add(key);
    }
    expect([...heard].sort()).toEqual([...CARGO_KEYS].sort());
    // With no level the screen hears today's lines (#360), which keep their recordings.
    for (const learning of [false, true]) for (const key of [play.speech(learning), start(learning)]) {
      expect(Object.keys(TODAY_WORDS), key).toContain(key);
      heard.add(key);
    }
    for (const key of heard) {
      expect(clips[key], key).toBe(lines[key]);
      expect(UNRECORDED.has(key), key).toBe(false);
      for (const voice of ['', 'calm/']) expect(neural, `${voice}${key}`).toContain(`"${key}": require("../../assets/audio/${voice}${key}.m4a")`);
    }
  });

  it('say each 3D line in one or two short sentences, and never make Poko the player', () => {
    for (const key of CARGO_KEYS) {
      const text = lines[key];
      const sentences = text.split(/(?<=[.!?])\s+/);
      expect(sentences.length, key).toBeLessThanOrEqual(2);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(14);
      expect(text, key).not.toMatch(/\bPoko\b/);
      expect(text, key).not.toMatch(RETIRED);
    }
  });

  it('tell the Islander loading Guam bundles, the lantern landing light, full-screen touch, Big Wave Rescue and Number Voyage', () => {
    const intro = lines['arcade-cargo-intro-3d'], goal = lines['arcade-cargo-goal-3d'], sum = lines['arcade-cargo-sum-3d'], sumGoal = lines['arcade-cargo-sum-goal-3d'];
    // The lines for recording, exactly as reviewed.
    expect(intro).toBe('Help your Islander load Guam bundles, with a lantern light showing where they land. Tap anywhere to turn, drag to slide, and flick down to drop.');
    expect(goal).toBe('Fill rows to send canoes sailing. If the hold fills up, a Big Wave Rescue clears the top rows.');
    expect(sum).toBe('In Number Voyage, bundles wait for you. Slide to check the row totals, and make the sum for two canoes.');
    expect(sumGoal).toBe('Make each row match the sum. A matching row sails two canoes!');
    // Flicking down says what it does, and the lantern light says what it shows.
    expect(intro).toMatch(/flick down to drop/);
    expect(intro).toMatch(/lantern light showing where they land/);
    expect(goal).toMatch(/send canoes sailing/);
    expect(goal).toMatch(/Big Wave Rescue clears the top rows/);
    expect(sum).toMatch(/row totals/);
    expect(sumGoal).toMatch(/two canoes/);
  });

  it('change no other line, Canoe Cargo\'s 2D lines included', () => {
    // Lines listed in UNRECORDED (any game's) wait for their recordings by design; tests/arcade-unrecorded.test.tsx
    // holds each to the truth. Canoe Cargo's own four are checked above.
    for (const [key, text] of Object.entries(lines)) if (!UNRECORDED.has(key)) expect(text, key).toBe(clips[key]);
  });
});

describe('the words under Show me', () => {
  it('keep today\'s (none: CargoTeaching draws its own) for every level and for no level with the switch empty', async () => {
    const { play } = await withWorlds();
    expect(play.teachingDetail).toBeUndefined();
    expect(play.Teach).toBeUndefined();
    expect(play.ownLesson).toBeUndefined();
  });

  it('give a 3D level the final words of its lesson, and keep today\'s for every level still off', async () => {
    const { play, words } = await withWorlds('w1', 'learn', 'endless');
    for (const level of [undefined, ...play.levels, 'endless' as const]) {
      const three = level !== undefined && (level === 'endless' || ['w1', 'learn'].includes(level.world));
      const want = !three ? '' : learningOf(level) ? words.VOYAGE_TEACHING : words.CARGO_TEACHING;
      for (const together of [false, true]) expect(play.teachingDetail!(learningOf(level), together, level), name(level)).toBe(want);
    }
    // The arcade's words: tap anywhere to turn, drag to slide under the lantern light, flick to drop, Deck and the rescue.
    expect(words.CARGO_TEACHING).toMatch(/^Tap anywhere to turn\. Drag to slide/);
    expect(words.CARGO_TEACHING).toMatch(/lantern light glows where it lands/);
    expect(words.CARGO_TEACHING).toMatch(/Flick down to drop, or pull slowly/);
    expect(words.CARGO_TEACHING).toMatch(/Full rows flash gold and send canoes sailing/);
    expect(words.CARGO_TEACHING).toMatch(/Tap Deck to save a bundle/);
    expect(words.CARGO_TEACHING).toMatch(/If the hold fills, a Big Wave Rescue costs a heart/);
    // Number Voyage's: nothing falls, the row totals change as it slides, and a match sails two canoes.
    expect(words.VOYAGE_TEACHING).toMatch(/^Nothing falls until you drop it\./);
    expect(words.VOYAGE_TEACHING).toMatch(/watch the row totals change/);
    expect(words.VOYAGE_TEACHING).toMatch(/two canoes sail/);
    for (const text of [words.CARGO_TEACHING, words.VOYAGE_TEACHING]) {
      expect(text).not.toMatch(RETIRED);
      // CC1.10's interim line is gone for good.
      expect(text).not.toContain('Tap anywhere to turn a bundle, drag to slide, and flick down to land.');
    }
  });

  it('keep the 3D game\'s goal lines, touch labels and Helper words free of bundle-count limits, always-on buttons and outlines', async () => {
    const { play, words } = await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless');
    for (const level of [...play.levels, 'endless' as const]) {
      expect(play.goal!(level, false), name(level)).not.toMatch(RETIRED);
      if (level !== 'endless') for (const goal of level.goals) expect(goal, level.id).not.toMatch(RETIRED);
      const helper = typeof play.helperDetail === 'function' ? play.helperDetail(learningOf(level), level) : play.helperDetail;
      expect(helper, name(level)).not.toMatch(RETIRED);
    }
    for (const label of [words.surfaceLabel(false), words.surfaceLabel(true), words.surfaceLabel(false, 12), words.surfaceLabel(false, null, 'web'), words.surfaceLabel(false, null, 'android'), words.CARGO_HINT]) expect(label).not.toMatch(RETIRED);
  });
});

describe('every other game', () => {
  it('keeps its lesson, words, Helper line and intro whichever Canoe Cargo worlds are on', async () => {
    const empty = await withWorlds(), off = others(empty);
    const on = others(await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'));
    expect(Object.keys(off)).toHaveLength(empty.games.length - 1);
    for (const id of ['lagoon-run', 'crab-crossing', 'fruit-bat-flight', 'palm-patrol', 'beach-ball']) expect(Object.keys(off)).toContain(id);
    expect(on).toEqual(off);
  });

  it('reads two different lazily loaded drawings apart, and the same one alike on every load', async () => {
    const { names } = await withWorlds();
    const palm = await import('../src/arcade/games/palm-patrol/play/entry');
    const cargo = await import('../src/arcade/games/canoe-cargo/play/entry');
    const read = (type: unknown) => lessonValue(createElement(type as never, { learning: false }), names);
    const lazies = [palm.PalmLesson3D, palm.PatrolBoard3D, palm.PalmPauseMeter3D, palm.NumberGroveBoard3D, cargo.CargoLesson3D];
    expect(new Set(lazies.map(type => JSON.stringify(read(type)))).size).toBe(lazies.length);
    // A fresh load makes new lazy objects, which read exactly as before.
    const again = await withWorlds();
    const palmAgain = await import('../src/arcade/games/palm-patrol/play/entry');
    expect(palmAgain.PalmLesson3D).not.toBe(palm.PalmLesson3D);
    expect(lessonValue(createElement(palmAgain.PalmLesson3D as never, { learning: false }), again.names)).toEqual(read(palm.PalmLesson3D));
    // Children given as a list are read item by item.
    const pair = [createElement(palm.PalmLesson3D as never), createElement(cargo.CargoLesson3D as never)];
    expect(lessonValue(pair, names)).toEqual(pair.map(el => lessonValue(el, names)));
    expect(JSON.stringify(lessonValue(pair, names))).toContain('palm-patrol/play/entry#PalmLesson3D');
  });
});
