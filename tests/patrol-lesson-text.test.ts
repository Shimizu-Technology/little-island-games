/**
 * PP1.15 (issue #239): Palm Patrol's "Show me" words and its two spoken intros. A level the switch plays in 3D gets
 * the final teaching words, matching its lesson; a level still off, and the call with no level, keep today's. The
 * 3D grove speaks its own two intro keys, whose words follow the line rules Crab Crossing's did (two sentences at
 * most, 14 words or fewer each), name the Islander and never "move Coco", and are recorded in both voices. Today's
 * two keys keep their words and recorded clips, pinned here by hash. Every other
 * game's lesson, words, Helper line and intro is unchanged, the same whichever Palm Patrol worlds are on.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import type { ArcadeLevel, WorldId } from '../src/arcade/types';
import { UNRECORDED } from '../src/arcade/unrecorded';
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

vi.mock('../src/arcade/games/palm-patrol/play/Board', () => ({ PatrolBoard: () => null }));
vi.mock('../src/arcade/games/palm-patrol/play/PauseMeter', () => ({ PalmPauseMeter: () => null }));
vi.mock('../src/arcade/games/palm-patrol/play/GroveBoard', () => ({ NumberGroveBoard: () => null }));

afterEach(() => vi.resetModules());

type Level = ArcadeLevel | 'endless';
/** The app's modules as they load when exactly these Palm Patrol worlds play the 3D grove. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const sw = await import('../src/arcade/games/palm-patrol/play/switch');
  const served = sw.PALM_3D as Set<string>;
  served.clear();
  for (const w of on) served.add(w);
  const { arcadePlays } = await import('../src/arcade/plays');
  const { arcadeGames } = await import('../src/arcade/registry');
  const words = await import('../src/arcade/games/palm-patrol/play/words');
  // The lazily loaded drawings of this very load, named so lessons from two loads compare by what they draw.
  return { plays: arcadePlays, games: arcadeGames, play: arcadePlays['palm-patrol'], words, names: await lazyNames() };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type Play = Loaded['play'];

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
// The 3D intros' own keys, recorded in both voices.
const PALM_KEYS = ['arcade-palm-intro-3d', 'arcade-palm-math-3d'];
// Today's two keys, which the 2D game keeps speaking. Their words and clips are pinned by hash, so no copy of the
// words lives here.
const TODAY_KEYS = ['arcade-palm-intro', 'arcade-palm-math'];
const TODAY_WORDS: Record<string, string> = {
  'arcade-palm-intro': '39c7eabca3ff406137989149fa46de106ba02073d9117ff338fc649396b34c9d',
  'arcade-palm-math': '3418ff20be7677e21ba7cd9e320e273650fbfc7166bea6712e01459b501e1dd8',
};
// The recorded clips in both voices, as scripts/public-audio-receipt.json records them.
const TODAY_CLIPS: Record<string, string> = {
  'assets/audio/arcade-palm-intro.m4a': 'ea4522ee252aa1e9d639f15c79a54f15a9aad0813ed3b30200db557310fc154f',
  'assets/audio/arcade-palm-math.m4a': '0c93b01fa3bd1323feaa9e3856ebcfd810a527cb574c8bb4a95eaeed4341e4ad',
  'assets/audio/calm/arcade-palm-intro.m4a': 'dd2701358eb501bc64a14a148041599567ab54a80e09a72ab44b77978ce6af2d',
  'assets/audio/calm/arcade-palm-math.m4a': '12d5aa0fcca647b41d1cf1a72fa83846817154b232e54faadb9640a5acf7753b',
};
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
// Today's words, as Palm Patrol gives them before PP1.15.
const TODAY_TEACH = 'Slide anywhere to move Coco. Tap to toss. Fronds bounce beetles back; each frond can take 3 bumps. Beetles fly away dizzy into nets.';
const TODAY_LEARN = 'The matching number catches a husk. Other numbers bounce it back. Release, then press again for each new fact. Take as long as you like.';

const learningOf = (level?: Level) => !!level && level !== 'endless' && level.world === 'learn';
const name = (level?: Level) => (level === undefined ? 'no level' : level === 'endless' ? level : level.id);

/** Everything the screen asks of one game's lesson, words, Helper line and intro, for every level and none. */
function surfaceOf(play: Play, names: LazyNames) {
  const out: unknown[] = [play.speech(false), play.speech(true), play.speech(false, true)];
  for (const level of [undefined, ...play.levels, 'endless' as const]) {
    for (const learning of [false, true]) for (const together of [false, true]) {
      // The lesson as the open sheet draws it, and as a closing or backgrounded sheet does.
      const lesson = [true, false].map(active => {
        const el = play.Teach ? (play.Teach as (p: object) => unknown)({ learning, together, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active, level }) : null;
        // Another game's switched-on lesson may wrap a lazily loaded drawing, a new object on each load, so the lesson
        // is read by the names of what it draws (tests/helpers/lesson-elements.ts).
        return el && lessonValue(el, names);
      });
      out.push([
        name(level), learning, together,
        ...lesson,
        play.teachingDetail?.(learning, together, level) ?? null,
        typeof play.helperDetail === 'function' ? play.helperDetail(learning, level) : play.helperDetail ?? null,
      ]);
    }
  }
  return out;
}
const others = (m: Loaded) => Object.fromEntries(m.games.filter(g => g.id !== 'palm-patrol').map(g => [g.id, surfaceOf(m.plays[g.id], m.names)]));

describe('the spoken intros', () => {
  it('speak today\'s keys with the switch empty, and the 3D keys for what the switch plays', async () => {
    const off = (await withWorlds()).play;
    expect([off.speech(false), off.speech(true)]).toEqual(['arcade-palm-intro', 'arcade-palm-math']);
    const on = (await withWorlds('w1', 'learn', 'endless')).play;
    expect([on.speech(false), on.speech(true)]).toEqual(['arcade-palm-intro-3d', 'arcade-palm-math-3d']);
  });

  it('with every world on (the gate build), give each level, Endless and no level a 3D key that is recorded in both voices', async () => {
    const { play } = await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless');
    const neural = readFileSync('src/content/neuralAudio.ts', 'utf8');
    const heard = new Set<string>();
    for (const level of [undefined, ...play.levels, 'endless' as const]) for (const together of [false, true]) {
      const learning = learningOf(level), key = play.speech(learning, together, level);
      expect(key, name(level)).toBe(learning ? 'arcade-palm-math-3d' : 'arcade-palm-intro-3d');
      heard.add(key);
    }
    for (const key of heard) {
      expect(clips[key], key).toBe(lines[key]);
      expect(UNRECORDED.has(key), key).toBe(false);
      for (const voice of ['', 'calm/']) expect(neural, `${voice}${key}`).toContain(`"${key}": require("../../assets/audio/${voice}${key}.m4a")`);
    }
    expect([...heard].sort()).toEqual([...PALM_KEYS].sort());
  });

  it('keep today\'s two lines and their recorded clips in both voices exactly as they are, for the 2D game', () => {
    for (const key of TODAY_KEYS) {
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(sha256(lines[key]), key).toBe(TODAY_WORDS[key]);
      expect(sha256(clips[key]), key).toBe(TODAY_WORDS[key]);
    }
    for (const [path, hash] of Object.entries(TODAY_CLIPS)) expect(sha256(readFileSync(path)), path).toBe(hash);
  });

  it('have the two 3D lines recorded word for word in both voices, and neither waits in src/arcade/unrecorded.ts', () => {
    for (const key of PALM_KEYS) {
      expect(lines, key).toHaveProperty(key);
      expect(clips[key], key).toBe(lines[key]);
      expect(UNRECORDED.has(key), key).toBe(false);
      for (const voice of ['assets/audio', 'assets/audio/calm']) expect(existsSync(`${voice}/${key}.m4a`), `${voice}/${key}`).toBe(true);
    }
  });

  it('say each 3D line in one or two short sentences, with the Islander as the player and never "move Coco"', () => {
    for (const key of PALM_KEYS) {
      const text = lines[key];
      const sentences = text.split(/(?<=[.!?])\s+/);
      expect(sentences.length, key).toBeLessThanOrEqual(2);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(14);
      expect(text, key).toMatch(/your Islander/);
      expect(text, key).not.toMatch(/\bCoco\b|tap to toss|slide to aim/i);
    }
  });

  it('tell the 3D arcade: thumb room below, hold to toss, saving the palms, the warned dives and the power-ups from World Two', () => {
    const intro = lines['arcade-palm-intro-3d'];
    expect(intro).toMatch(/^Slide below your Islander and hold to toss coconut nets/);
    expect(intro).toMatch(/save the palms/);
    expect(intro).toMatch(/puff up before they dive/);
    expect(intro).toMatch(/bubbles from World Two/);
  });

  it('tell the 3D Number Grove: tap the beetle with the answer, directly, and take your time', () => {
    const math = lines['arcade-palm-math-3d'];
    expect(math).toMatch(/^Tap the beetle with the answer/);
    expect(math).toMatch(/Take your time\.$/);
  });

  it('change no other line, Palm Patrol\'s 2D lines included', () => {
    // A line still waiting for its recordings (listed in src/arcade/unrecorded.ts) has no clip yet, so it is left out;
    // every recorded line must still read exactly as its clip.
    for (const [key, text] of Object.entries(lines)) if (!PALM_KEYS.includes(key) && !UNRECORDED.has(key)) expect(text, key).toBe(clips[key]);
  });
});

describe('the words under Show me', () => {
  it('keep today\'s for every level and for no level with the switch empty', async () => {
    const { play } = await withWorlds();
    for (const level of [undefined, ...play.levels, 'endless' as const]) for (const together of [false, true]) {
      expect(play.teachingDetail!(learningOf(level), together, level), name(level)).toBe(learningOf(level) ? TODAY_LEARN : TODAY_TEACH);
    }
  });

  it('give a 3D level the final words of its lesson, and keep today\'s for every level still off', async () => {
    const { play, words } = await withWorlds('w1', 'learn', 'endless');
    for (const level of [undefined, ...play.levels, 'endless' as const]) {
      const want = level === undefined || (level !== 'endless' && !['w1', 'learn'].includes(level.world))
        ? (learningOf(level) ? TODAY_LEARN : TODAY_TEACH)
        : learningOf(level) ? words.GROVE_TEACHING : words.PATROL_TEACHING;
      for (const together of [false, true]) expect(play.teachingDetail!(learningOf(level), together, level), name(level)).toBe(want);
    }
    // The arcade's words: thumb room below, hold to toss, the leaf shields and the gentle net wrap.
    expect(words.PATROL_TEACHING).toMatch(/thumb on the sand below your Islander/);
    expect(words.PATROL_TEACHING).toMatch(/Hold to keep tossing coconut nets, and lift to stop/);
    expect(words.PATROL_TEACHING).toMatch(/Leaf shields bounce diving beetles back up/);
    expect(words.PATROL_TEACHING).toMatch(/wrapped gently/);
    // Number Grove's: the direct tap on the beetle, and sliding under it still works.
    expect(words.GROVE_TEACHING).toMatch(/^Tap the beetle wearing the answer/);
    expect(words.GROVE_TEACHING).toMatch(/slide below a beetle and tap/);
    for (const text of [words.PATROL_TEACHING, words.GROVE_TEACHING]) expect(text).not.toMatch(/\bCoco\b|Tap to toss|under \d+ ?s/);
  });
});

describe('every other game', () => {
  it('keeps its lesson, words, Helper line and intro whichever Palm Patrol worlds are on', async () => {
    const empty = await withWorlds(), off = others(empty);
    const on = others(await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'));
    expect(Object.keys(off)).toHaveLength(empty.games.length - 1);
    for (const id of ['lagoon-run', 'crab-crossing', 'fruit-bat-flight', 'beach-ball']) expect(Object.keys(off)).toContain(id);
    expect(on).toEqual(off);
  });
});
