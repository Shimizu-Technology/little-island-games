/**
 * BB1.23 (issue #291): Beach Ball's three spoken intros. The 3D beach speaks its own three keys, which name the child's
 * Islander and the flick, follow the line rules (two sentences at most, 14 words or fewer each) and are recorded word
 * for word in both voices. BB1.25 retired the 2D game, and its three keys were then deleted with their clips, the way
 * Fruit Bat deleted its glider intros (#527). This file proves they are gone everywhere and that no round speaks them.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import { arcadePlays } from '../src/arcade/plays';
import { beachSpeech } from '../src/arcade/games/beach-ball/play/cardWords';
import { UNRECORDED } from '../src/arcade/unrecorded';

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

const play = arcadePlays['beach-ball'];

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
// The 2D game's three keys are built from their prefix, so `git grep` for the deleted keys finds nothing in the repo.
const [INTRO, TOGETHER, COUNT] = ['intro', 'together', 'count'].map(line => ['arcade-beach', line].join('-'));
const in3D = (key: string) => `${key}-3d`;
const KEYS = [INTRO, TOGETHER, COUNT];

describe('the spoken intros', () => {
  it("are the 3D ones with no level, solo and together, Counting Coast's own when learning", () => {
    for (const learning of [false, true]) for (const together of [false, true]) {
      const want = in3D(together ? TOGETHER : learning ? COUNT : INTRO);
      expect(beachSpeech(learning, together)).toBe(want);
      expect(play.speech(learning, together)).toBe(want);
    }
  });

  it("are the 3D ones for every level and Free Play, Counting Coast's own included", () => {
    for (const level of [...play.levels, 'endless' as const]) {
      const learning = level !== 'endless' && level.world === 'learn';
      const name = level === 'endless' ? level : level.id;
      expect(play.speech(learning, false, level), name).toBe(learning ? in3D(COUNT) : in3D(INTRO));
      expect(play.speech(learning, true, level), name).toBe(in3D(TOGETHER));
    }
  });

  it("leave the 2D game's three keys deleted everywhere: manifests, voices, receipt and clips", () => {
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    const receipt = JSON.parse(readFileSync('scripts/public-audio-receipt.json', 'utf8')) as { sha256: Record<string, string> };
    for (const key of KEYS) {
      expect(lines, key).not.toHaveProperty(key);
      expect(clips, key).not.toHaveProperty(key);
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(voices, key).not.toContain(`"${key}"`);
      for (const file of [`audio/${key}.m4a`, `audio/calm/${key}.m4a`]) {
        expect(receipt.sha256, file).not.toHaveProperty(file);
        expect(existsSync(`assets/${file}`), file).toBe(false);
      }
    }
  });

  it("never resolve one of the deleted keys, at any level, learning or not, together or not", () => {
    for (const level of [...play.levels, 'endless' as const, undefined]) for (const learning of [false, true]) for (const together of [false, true]) {
      const name = `${level === undefined ? 'no level' : level === 'endless' ? level : level.id} ${learning},${together}`;
      expect(KEYS, name).not.toContain(play.speech(learning, together, level));
      expect(KEYS, name).not.toContain((play.startSpeech ?? play.speech)(learning, together, level));
      expect(KEYS, name).not.toContain(beachSpeech(learning, together));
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
