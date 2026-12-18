/**
 * p1.09 Every way to play, World 1 and Endless (#218), below React: what a screen reader hears
 * through a real round (the start, turns, chick counts, the snake row, bumps, hearts and the
 * result), Rail Parade's own arrows setting and how saves carry it, the on-screen arrows' presses,
 * and the guard on what `choose.ts` may import.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import type { BotInput } from '../src/arcade/games/rail-parade/parade/bot';
import type { ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { paradeLevel, paradeServedSeed, type ParadeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { proveLevelRun } from '../src/arcade/games/rail-parade/parade/prove';
import { ParadeRun } from '../src/arcade/games/rail-parade/play/controller';
import { ArrowPresses } from '../src/arcade/games/rail-parade/play/keys';
import { railArrowsSaved, railArrowsShown } from '../src/arcade/games/rail-parade/play/settings';
import { SURFACE_ACTIONS, surfaceAction } from '../src/arcade/games/rail-parade/play/touchSurface';
import { bumpWords, chickWords, ParadeAnnouncer, resultWords, SNAKE_WORDS, SOFT_WORDS, START_WORDS, turnWords } from '../src/arcade/games/rail-parade/play/voice';
import { encodeSave } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W1 = paradeLevel('w1-1')!;

/** A round as the board runs it, with a screen reader on from the start: every word it says is kept. */
function round(level: ParadeLevel | 'endless' = W1, helper = false, reader = true) {
  const run = new ParadeRun(level, paradeServedSeed(level, 0), helper);
  const said: string[] = [];
  run.configure({ active: true, helper, onHud: () => {}, onSound: () => {}, onEnd: () => {}, onDone: () => {}, onSay: reader ? (w) => said.push(w) : null });
  return { run, said };
}
const frames = (run: ParadeRun, seconds: number) => {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) run.step(FRAME);
};
/** Frames until the round's own clock reads `ms`, landing on it exactly. */
function until(run: ParadeRun, ms: number) {
  while (run.state.time < ms) run.step(Math.min(FRAME, (ms - run.state.time) / 1000));
  expect(run.state.time).toBe(ms);
}
/** The bot's swipes, each sent on the frame the bot made it, then frames to the end. */
function playBot(run: ParadeRun, inputs: readonly BotInput[]) {
  for (const [ms, dir] of inputs) {
    until(run, ms);
    run.turn(dir);
  }
  for (let i = 0; i < 60 * 30 && !run.finished; i++) run.step(FRAME);
}
/** Steer into the fence and wait out the bonk: one heart. */
function bump(run: ParadeRun) {
  const hits = run.state.lives.hit;
  for (const d of ['up', 'left', 'right', 'down'] as const) {
    run.turn(d);
    run.step(FRAME);
    if (run.state.phase !== 'wait') break;
  }
  for (let i = 0; i < 60 * 10 && run.state.lives.hit === hits; i++) run.step(FRAME);
  for (let i = 0; i < 60 * 2 && run.state.phase === 'bonk'; i++) run.step(FRAME);
}

describe('what a screen reader hears', () => {
  it('says how to start, then each turn, every chick but the last, and the result, through a whole World 1 level', () => {
    const level = paradeLevel('w1-2')!, seed = paradeServedSeed(level, 0), proof = proveLevelRun(level, seed, false);
    expect(proof.ok, proof.reason).toBe(true);
    const { run, said } = round(level);
    run.step(FRAME);
    expect(said).toEqual([START_WORDS]);
    playBot(run, proof.inputs);
    expect(run.state.phase).toBe('cleared');
    const all = said.join(' ');
    // The first swipe starts the parade, and every turn after it is said.
    expect(said[1]).toMatch(/^Turning (up|down|left|right)\.$/);
    const turns = all.match(/Turning (up|down|left|right)\./g) ?? [];
    expect(turns.length).toBeGreaterThanOrEqual(proof.inputs.length);
    for (let n = 1; n < level.target; n++) expect(said.filter((w) => w.includes(chickWords(n, level.target))), `${n} chicks`).toHaveLength(1);
    expect(all).not.toContain(chickWords(level.target, level.target));
    expect(said[said.length - 1]).toBe(`You reached the nest with ${level.target} chicks. 3 stars.`);
    expect(all).not.toMatch(/Bump|hearts? left/);
  });

  it('says the bump and the hearts left, then how to start again, and the end when the hearts run out', () => {
    const { run, said } = round();
    run.step(FRAME);
    bump(run);
    expect(said).toContain(bumpWords(2));
    expect(said.filter((w) => w.includes(START_WORDS))).toHaveLength(2);
    bump(run);
    expect(said).toContain(bumpWords(1));
    bump(run);
    expect(said).toContain(bumpWords(0));
    expect(bumpWords(0)).toBe('Bump! No hearts left.');
    for (let i = 0; i < 120 && !run.finished; i++) run.step(FRAME);
    expect(said[said.length - 1]).toBe('Out of hearts. 0 chicks gathered. Try again!');
  });

  it('warns as the Islander heads straight for the snake\'s row, once for each approach', () => {
    const level = paradeLevel('w1-5')!, { run } = round(level);
    const row = level.snake!.row, a = new ParadeAnnouncer(level.target);
    a.start(run.state);
    // Mid-parade states: the Islander gliding, not waiting to start.
    const at = (s: ParadeState, col: number, r: number, direction: ParadeState['direction']): ParadeState => ({ ...s, phase: 'step', direction, body: [{ col, row: r }, ...s.body.slice(1)] });
    const s = run.state;
    // Stepping up to the row below the snake's, still heading up: the warning.
    expect(a.next(at(s, 5, row + 2, 'up'), at(s, 5, row + 1, 'up'))).toBe(SNAKE_WORDS);
    // Along that row, or away from the snake, nothing.
    expect(a.next(at(s, 5, row + 1, 'right'), at(s, 6, row + 1, 'right'))).toBe('');
    expect(a.next(at(s, 5, row + 1, 'down'), at(s, 5, row + 2, 'down'))).toBe('');
    // Coming down from above the snake's row.
    expect(a.next(at(s, 5, row - 2, 'down'), at(s, 5, row - 1, 'down'))).toBe(SNAKE_WORDS);
    // No snake (World 1 before level 5): never.
    const early = round(paradeLevel('w1-1')!).run.state;
    expect(new ParadeAnnouncer(6).next(at(early, 5, 3, 'up'), at(early, 5, 2, 'up'))).toBe('');
  });

  it('warns of the snake\'s row in a real round where the parade crosses it', () => {
    // This served round's way to the nest passes the snake's row.
    const level = paradeLevel('w1-5')!, seed = paradeServedSeed(level, 0), proof = proveLevelRun(level, seed, false);
    expect(proof.ok, proof.reason).toBe(true);
    const { run, said } = round(level);
    playBot(run, proof.inputs);
    expect(run.state.phase).toBe('cleared');
    expect(said.some((w) => w.includes(SNAKE_WORDS))).toBe(true);
  });

  it('counts Endless chicks with no goal, and says the result of Finish', () => {
    const { run, said } = round('endless');
    run.step(FRAME);
    run.state = { ...run.state, collected: 4 };
    const a = new ParadeAnnouncer(null), moving = { ...run.state, phase: 'step' as const };
    expect(a.next(moving, { ...moving, collected: 5 })).toBe('5 chicks.');
    expect(chickWords(1, null)).toBe('1 chick.');
    run.finish();
    run.step(FRAME);
    expect(said[said.length - 1]).toBe('Parade finished with 4 chicks.');
    expect(resultWords({ end: 'hearts', stars: 0 }, 12, true)).toBe('Out of hearts. 12 chicks gathered.');
  });

  it('says a protected touch costs nothing', () => {
    const { run } = round();
    const s = run.state, a = new ParadeAnnouncer(6);
    expect(a.next({ ...s, event: 3, phase: 'step' }, { ...s, event: 4, cue: 'soft', phase: 'step' })).toBe(SOFT_WORDS);
  });

  it('says nothing, and works nothing out, while no screen reader is on', () => {
    const level = paradeLevel('w1-2')!, proof = proveLevelRun(level, paradeServedSeed(level, 0), false);
    const { run, said } = round(level, false, false);
    const next = vi.spyOn(ParadeAnnouncer.prototype, 'next');
    playBot(run, proof.inputs);
    expect(run.state.phase).toBe('cleared');
    expect(said).toEqual([]);
    expect(next).not.toHaveBeenCalled();
    next.mockRestore();
  });

  it('words are short sentences, never a list of items', () => {
    for (const w of [START_WORDS, SNAKE_WORDS, SOFT_WORDS, turnWords('left'), chickWords(3, 6), bumpWords(2), resultWords({ end: 'nest', stars: 3 }, 6, false)]) {
      expect(w).toMatch(/^[A-Z0-9][^,;·]*[.!]$/);
    }
  });
});

describe('the four directions on the garden', () => {
  it('start the parade from the wait and turn it, as a screen reader\'s actions', () => {
    expect(SURFACE_ACTIONS.filter((a) => a.name !== 'activate').map((a) => a.name)).toEqual(['up', 'right', 'down', 'left']);
    const { run } = round(W1, false, false);
    run.step(FRAME);
    expect(run.state.phase).toBe('wait');
    surfaceAction('up', { turn: (d) => run.turn(d), go: () => run.go() });
    run.step(FRAME);
    expect(run.state.phase).toBe('step');
    expect(run.state.direction).toBe('up');
    surfaceAction('right', { turn: (d) => run.turn(d), go: () => run.go() });
    run.step(FRAME);
    expect(run.state.queue).toEqual(['right']);
  });
});

describe('the on-screen arrows\' presses', () => {
  it('turn on press-in, and a screen reader\'s click with no press-in turns once', () => {
    const p = new ArrowPresses();
    expect(p.pressIn(100)).toBe(true);
    // The click a finger's release brings does not turn again.
    expect(p.press({ nativeEvent: { type: 'click', detail: 1 } }, 150)).toBe(false);
    // VoiceOver on the web: a click with no pointer.
    expect(p.press({ nativeEvent: { type: 'click', detail: 0 } }, 5000)).toBe(true);
    // TalkBack: a bare press event.
    expect(p.press({ nativeEvent: {} }, 9000)).toBe(true);
  });
});

describe('Rail Parade\'s own arrows setting', () => {
  it('is hidden unless switched on, and a screen reader shows the pad without the saved choice', () => {
    expect(railArrowsSaved({})).toBe(false);
    expect(railArrowsSaved({ railArrows: false })).toBe(false);
    expect(railArrowsSaved({ railArrows: true })).toBe(true);
    expect(railArrowsShown(false, false)).toBe(false);
    expect(railArrowsShown(false, true)).toBe(true);
    expect(railArrowsShown(true, false)).toBe(true);
  });

  it('never reads Crab Crossing\'s setting, and Crab Crossing never reads Rail Parade\'s', () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
    const rail = files('src/arcade/games/rail-parade'), crossing = files('src/arcade/games/crab-crossing');
    for (const f of rail) expect(readFileSync(f, 'utf8'), f).not.toMatch(/crossingArrows/);
    for (const f of crossing) expect(readFileSync(f, 'utf8'), f).not.toMatch(/railArrows/);
    expect(railArrowsSaved({ crossingArrows: true } as never)).toBe(false);
  });

  const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures/crossing-saves', name), 'utf8');
  it.each(['family-3.0.0-28.json', 'test-4.0.0-21.json'])('loads %s, from before the setting, with the arrows hidden, and keeps a choice made since', (name) => {
    const before = parseSave(fixture(name));
    expect(before.settings.railArrows).toBeUndefined();
    expect(railArrowsSaved(before.settings)).toBe(false);
    const chosen = { ...before, settings: { ...before.settings, railArrows: true } };
    const again = parseSave(encodeSave(chosen));
    expect(again.settings.railArrows).toBe(true);
    // Crab Crossing's arrows keep their own default, shown.
    expect(again.settings.crossingArrows).toBeUndefined();
    const plain = parseSave(encodeSave(before));
    expect({ ...again, settings: { ...again.settings, railArrows: undefined } }).toEqual({ ...plain, settings: { ...plain.settings, railArrows: undefined } });
  });

  it('rejects a setting that is not true or false', () => {
    const save = parseSave(fixture('test-4.0.0-21.json'));
    expect(() => parseSave(encodeSave({ ...save, settings: { ...save.settings, railArrows: 'on' as never } }))).toThrow(/settings|save/i);
    expect(parseSave(encodeSave({ ...save, settings: { ...save.settings, railArrows: false } })).settings.railArrows).toBe(false);
  });

  it('leaves what the previous version reads as it was: 4.0.0 (21)\'s own rules load a save that has it', () => {
    const save = parseSave(fixture('test-4.0.0-21.json'));
    const written = JSON.parse(encodeSave({ ...save, settings: { ...save.settings, railArrows: true } })) as Record<string, unknown>;
    const plain = JSON.parse(encodeSave(save)) as Record<string, unknown>;
    // The setting sits in the settings alone: every other part of the save is as it was.
    const parts = (o: Record<string, unknown>) => JSON.stringify(o, (k, v) => (k === 'railArrows' ? undefined : v));
    expect(parts(written)).toBe(parts(plain));
    expect(JSON.stringify(written)).toMatch(/"railArrows":true/);
    // The parts 4.0.0 (21) checks with its own rules (tests/fixtures/crossing-saves/previous-rules.mjs).
    const again = parseSave(JSON.stringify(written));
    expect(previous.validArcade(again.arcade)).toBe(true);
    expect(previous.migrateArcade(again.arcade!)).toBe(again.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of again.learning!.people.map((p) => p.id)) expect(previous.validChallengeProgress(again.profiles!.people[id].challenge!, id, catalog), id).toBe(true);
    // Its settings check passes any key it does not know (src/state/validation.ts at d6385dc2: only its
    // own known keys are typed), and 4.0.0 (21)'s own parseSave loaded this save in the one-off check in the PR.
  });
});

describe('choose.ts', () => {
  it('imports only level data, and keeps its comment', () => {
    const src = readFileSync('src/arcade/games/rail-parade/play/choose.ts', 'utf8');
    const imports = [...src.matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    expect(imports).toEqual(['../../../types', '../parade/levels']);
    expect(src).toMatch(/^import type \{ ArcadeLevel, WorldId \} from '\.\.\/\.\.\/\.\.\/types';$/m);
    expect(src).not.toMatch(/\brequire\(|\bimport\(/);
    expect(src).toContain('it ships empty until the family asks to try Rail Parade');
  });
});

