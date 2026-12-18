/**
 * PP1.15 (issue #239): Palm Patrol's "Show me" words and its two spoken intros. A level the switch plays in 3D gets
 * the final teaching words, matching its lesson; a level still off, and the call with no level, keep today's. The
 * spoken intros keep their keys and get their final words, which follow the line rules Crab Crossing's did (two
 * sentences at most, 14 words or fewer each), name the Islander and never "move Coco", and wait in
 * src/arcade/unrecorded.ts for the lead's recordings. Every other game's lesson, words, Helper line and intro is
 * unchanged, the same whichever Palm Patrol worlds are on.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import type { ArcadeLevel, WorldId } from '../src/arcade/types';
import { UNRECORDED } from '../src/arcade/unrecorded';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: function CrossingLesson() { return null; } }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: function GridTeaching() { return null; } }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

vi.mock('../src/arcade/games/palm-patrol/play/Board', () => ({ PatrolBoard: () => null }));
vi.mock('../src/arcade/games/palm-patrol/play/PauseMeter', () => ({ PalmPauseMeter: () => null }));
vi.mock('../src/arcade/games/palm-patrol/play/GroveBoard', () => ({ NumberGroveBoard: () => null }));

afterEach(() => vi.resetModules());

type Level = ArcadeLevel | 'endless';
type El = { type: { name?: string }; props: Record<string, unknown> };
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
  return { plays: arcadePlays, games: arcadeGames, play: arcadePlays['palm-patrol'], words };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type Play = Loaded['play'];

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
const PALM_KEYS = ['arcade-palm-intro', 'arcade-palm-math'];
// Today's words, as Palm Patrol gives them before PP1.15.
const TODAY_TEACH = 'Slide anywhere to move Coco. Tap to toss. Fronds bounce beetles back; each frond can take 3 bumps. Beetles fly away dizzy into nets.';
const TODAY_LEARN = 'The matching number catches a husk. Other numbers bounce it back. Release, then press again for each new fact. Take as long as you like.';

const learningOf = (level?: Level) => !!level && level !== 'endless' && level.world === 'learn';
const name = (level?: Level) => (level === undefined ? 'no level' : level === 'endless' ? level : level.id);

/** Everything the screen asks of one game's lesson, words, Helper line and intro, for every level and none. */
function surfaceOf(play: Play) {
  const out: unknown[] = [play.speech(false), play.speech(true), play.speech(false, true)];
  for (const level of [undefined, ...play.levels, 'endless' as const]) {
    for (const learning of [false, true]) for (const together of [false, true]) {
      // The lesson as the open sheet draws it, and as a closing or backgrounded sheet does.
      const lesson = [true, false].map(active => {
        const el = play.Teach ? (play.Teach as (p: object) => El)({ learning, together, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active, level }) : null;
        return el && [el.type.name, Object.fromEntries(Object.entries(el.props).map(([k, v]) => [k, typeof v === 'function' ? 'fn' : v]))];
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
const others = (m: Loaded) => Object.fromEntries(m.games.filter(g => g.id !== 'palm-patrol').map(g => [g.id, surfaceOf(m.plays[g.id])]));

describe('the spoken intros', () => {
  it('keep their keys, and have new words that wait for the lead\'s recordings', async () => {
    const { play } = await withWorlds();
    expect(play.speech(false)).toBe('arcade-palm-intro');
    expect(play.speech(true)).toBe('arcade-palm-math');
    for (const key of PALM_KEYS) {
      expect(UNRECORDED.has(key), key).toBe(true);
      expect(clips[key], key).toBeDefined();
      expect(lines[key], key).not.toBe(clips[key]);
    }
  });

  it('say each line in one or two short sentences, with the Islander as the player and never "move Coco"', () => {
    for (const key of PALM_KEYS) {
      const text = lines[key];
      const sentences = text.split(/(?<=[.!?])\s+/);
      expect(sentences.length, key).toBeLessThanOrEqual(2);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(14);
      expect(text, key).toMatch(/your Islander/);
      expect(text, key).not.toMatch(/\bCoco\b|tap to toss|slide to aim/i);
    }
  });

  it('tell the arcade: guarding the palms, thumb room below, the launcher, the warned dives and the power-ups from World Two', () => {
    const intro = lines['arcade-palm-intro'];
    expect(intro).toMatch(/palms/);
    expect(intro).toMatch(/slide below your Islander/);
    expect(intro).toMatch(/hold to launch coconut nets/);
    expect(intro).toMatch(/puff up to dive/);
    expect(intro).toMatch(/bubbles from World Two/);
  });

  it('tell Number Grove: tap the beetle with the answer, directly, and take your time', () => {
    const math = lines['arcade-palm-math'];
    expect(math).toMatch(/^Tap the beetle with the answer/);
    expect(math).toMatch(/Take your time\.$/);
  });

  it('change no other game\'s line', () => {
    for (const [key, text] of Object.entries(lines)) if (!PALM_KEYS.includes(key)) expect(text, key).toBe(clips[key]);
  });
});

describe('the words under Show me', () => {
  it('keep today\'s for every level and for no level with the switch empty, as it ships', async () => {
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
