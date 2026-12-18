/**
 * PP1.13: the 3D Number Grove's planning bot and its proved seed pool (spec-palm-patrol: "Planning bot &
 * certification", journey 4). The bot proves all eight levels; one script saves the pool deterministically (its
 * output is the committed files, byte for byte, and two builds agree); every saved seed's runs replay through the
 * real rules with every state valid; each proof refuses its own broken case. Today's 2D certified.ts and the arcade
 * pool are not the script's to write.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildGrovePool, GROVE_POOL, GROVE_PROOFS, GROVE_PROVED, type GroveProofs } from '../scripts/arcade/prove-number-grove';
import { createGrove, ENTER_TICKS, groveLevel, groveLevels, groveResult, groveStep, groveView, type GroveLevel } from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import {
  BOT_DELAY,
  decodeGrove,
  encodeGrove,
  factProblems,
  playGrove,
  POOL_RUNS,
  replayGrove,
  runProblems,
  solvePrompt,
} from '../src/arcade/games/palm-patrol/patrol/numberGroveBot';
import { validGrove } from '../src/arcade/games/palm-patrol/patrol/numberGroveCheck';
import { provedGrove } from '../src/arcade/games/palm-patrol/patrol/numberGroveProved';
import { TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import type { LevelId } from '../src/arcade/types';

const proofs = JSON.parse(readFileSync(GROVE_PROOFS, 'utf8')) as GroveProofs;
const L = (n: number) => groveLevel(`learn-${n}` as LevelId)!;

describe('the proved pool, saved by one deterministic script', () => {
  it('is exactly what the script builds, and two builds agree byte for byte', () => {
    const a = buildGrovePool(), b = buildGrovePool();
    expect(a.proved).toBe(b.proved);
    expect(a.proofs).toBe(b.proofs);
    expect(readFileSync(GROVE_PROVED, 'utf8')).toBe(a.proved);
    expect(readFileSync(GROVE_PROOFS, 'utf8')).toBe(a.proofs);
  });

  it('holds eight seeds for each of learn-1 to learn-8, the same in the table and the fixture', () => {
    expect(Object.keys(provedGrove.levels)).toEqual(groveLevels.map(l => l.id));
    for (const level of groveLevels) {
      const seeds = provedGrove.levels[level.id];
      expect(seeds, level.id).toHaveLength(GROVE_POOL);
      expect(new Set(seeds).size).toBe(GROVE_POOL);
      expect(Object.keys(proofs.levels[level.id]).map(Number).sort((x, y) => x - y)).toEqual([...seeds].sort((x, y) => x - y));
    }
  });

  it('writes only its own two files: never today\'s certified.ts or the arcade pool', () => {
    const script = readFileSync('scripts/arcade/prove-number-grove.ts', 'utf8');
    expect(script).not.toMatch(/certified\.ts["'`]|patrol\/proved\.ts["'`]|patrol-proofs\.json/);
    expect(script.match(/writeFileSync\(/g)).toHaveLength(2);
    expect(script).toContain('"src/arcade/games/palm-patrol/patrol/numberGroveProved.ts"');
  });
});

describe('every saved seed replays', () => {
  for (const level of groveLevels)
    it(`${level.id}: fair facts, and every run cleared with every answer right first time and 3 stars, every state valid`, () => {
      for (const seed of provedGrove.levels[level.id]) {
        expect(factProblems(level, seed), `${level.id} ${seed}`).toEqual([]);
        for (const r of POOL_RUNS) {
          const inputs = decodeGrove(proofs.levels[level.id][seed][r.key]);
          expect(encodeGrove(inputs)).toBe(proofs.levels[level.id][seed][r.key]);
          const replay = replayGrove(level, seed, r.helper, inputs);
          expect(runProblems(level, replay, r.helper), `${level.id} ${seed} ${r.key}`).toEqual([]);
          expect(groveResult(replay.state)).toMatchObject({ cleared: true, stars: 3, score: level.facts * 100, helped: r.helper });
          // A direct tap is one pick a fact; a slide and press is one press and one lift a fact.
          expect(inputs.filter(i => i.input.type === 'pick')).toHaveLength(r.hand === 'tap' ? level.facts : 0);
          expect(inputs.filter(i => i.input.type === 'down')).toHaveLength(r.hand === 'slide' ? level.facts : 0);
        }
      }
    });
});

describe('the planning bot', () => {
  it('reads the printed prompt and works the sum out itself', () => {
    expect([solvePrompt('3 + 2 = ?'), solvePrompt('14 − 6 = ?'), solvePrompt('5 + 5 = ?'), solvePrompt('nonsense'), solvePrompt('3 - 2 = ?')]).toEqual([5, 8, 10, null, null]);
    // It sees the board's picture only, late: the picture carries no answer field.
    expect(Object.keys(groveView(createGrove(L(1), 1)))).not.toContain('answer');
    const src = readFileSync('src/arcade/games/palm-patrol/patrol/numberGroveBot.ts', 'utf8');
    const play = src.slice(src.indexOf('export function playGrove'), src.indexOf('export function replayGrove'));
    expect(play).not.toMatch(/\bv\.answer\b|\bs\.answer\b|\.rng\b|\.seed\b/);
    expect(BOT_DELAY).toBe(Math.round(0.35 * TICKS_PER_SECOND));
  });

  it('waits 20 s before every answer and still clears with 3 stars: the grove never hurries', () => {
    for (const level of [L(1), L(8)]) {
      const run = playGrove(level, provedGrove.levels[level.id][0], false, { hand: 'tap', think: 20 * TICKS_PER_SECOND });
      expect(runProblems(level, run, false)).toEqual([]);
      expect(run.state.tick).toBeGreaterThan(level.facts * 20 * TICKS_PER_SECOND);
    }
  });

  it('answering wrong once gives 2 stars and helped; twice gives 1 star', () => {
    const level = L(5), seed = provedGrove.levels[level.id][1];
    const once = playGrove(level, seed, false, { hand: 'tap', wrongOn: [1] });
    expect(once.problems).toEqual([]);
    expect(groveResult(once.state)).toMatchObject({ stars: 2, helped: true });
    expect(once.state.misses).toBe(1);
    const twice = playGrove(level, seed, false, { hand: 'slide', wrongOn: [0, 2] });
    expect(groveResult(twice.state)).toMatchObject({ stars: 1, helped: true });
    expect(twice.state.misses).toBe(2);
  });

  it('an eager double tap on a wrong beetle records one miss, never two', () => {
    for (const level of groveLevels) {
      const run = playGrove(level, provedGrove.levels[level.id][2], false, { hand: 'tap', doubleTap: true, wrongOn: [0] });
      expect(run.problems).toEqual([]);
      expect(run.inputs.filter(i => i.input.type === 'pick').length).toBeGreaterThan(level.facts);
      expect(run.state.misses, level.id).toBe(1);
      expect(groveResult(run.state)?.stars).toBe(2);
    }
  });

  it('plays the spec\'s math grove journey: Take away, a 20 s wait, one wrong beetle tapped, Help, two stars', () => {
    const level = L(4);
    expect(level.name).toBe('Take away');
    const run = playGrove(level, provedGrove.levels[level.id][0], false, { hand: 'tap', think: 20 * TICKS_PER_SECOND, wrongOn: [0], helpOn: [0] });
    expect(run.problems).toEqual([]);
    expect(groveResult(run.state)).toMatchObject({ cleared: true, stars: 2, helped: true });
    expect(run.inputs.filter(i => i.input.type === 'help')).toHaveLength(1);
  });

  it('each proof refuses its own broken case', () => {
    const level = L(3), seed = provedGrove.levels[level.id][0];
    // A seed whose answer stays put, or whose fact comes straight after itself, is not fair.
    const unfair = (want: RegExp) => {
      for (let s = 1; s < 5000; s++) if (factProblems(level, s).some(p => want.test(p))) return true;
      return false;
    };
    expect(unfair(/repeats the fact just before it/)).toBe(true);
    expect(unfair(/same place for every fact/)).toBe(true);
    // A run with a wrong answer, a missing fact or the wrong Helper flag fails the pool's run check.
    const wrong = playGrove(level, seed, false, { hand: 'tap', wrongOn: [0] });
    expect(runProblems(level, wrong, false)).toEqual(expect.arrayContaining(['2 stars', '1 wrong answers', 'helped true']));
    const right = playGrove(level, seed, false, { hand: 'tap' });
    expect(runProblems(level, right, true)).toEqual(['helped false']);
    expect(runProblems(level, { ...right, state: createGrove(level, seed) }, false)).toEqual(['no result']);
    // Replaying the inputs of one seed on another does not clear it, and leftover inputs are named.
    const other = provedGrove.levels[level.id][1];
    const replay = replayGrove(level, other, false, right.inputs, ENTER_TICKS * 40);
    expect(replay.problems.length).toBeGreaterThan(0);
    // A damaged state on the way is caught by the replay's own check.
    const replayed = replayGrove(level, seed, false, right.inputs);
    expect(replayed.problems).toEqual([]);
    expect(validGrove({ ...replayed.state, score: 0 })).toBe(false);
  });

  it('keeps proving in a moment, well inside CI\'s time per test', () => {
    const started = Date.now();
    for (const level of groveLevels) playGrove(level, provedGrove.levels[level.id][0], true, { hand: 'tap' });
    expect(Date.now() - started).toBeLessThan(30000);
  });
});

describe('Helper in a proved run', () => {
  it('glows the right beetle on every waiting fact, and only that beetle', () => {
    const level: GroveLevel = L(7), seed = provedGrove.levels[level.id][3];
    let s = createGrove(level, seed, true);
    let checked = 0;
    for (let t = 0; t < 20000 && s.phase === 'play'; t++) {
      const v = groveView(s);
      if (s.stage === 'ask') {
        expect(v.beetles.map(b => b.glow)).toEqual(s.values.map(n => n === s.answer));
        checked++;
        if (s.timer === 30 && !s.husk && !s.glide) s = groveStep(s, { type: 'pick', slot: s.values.indexOf(s.answer) as 0 | 1 | 2 }, 0);
      }
      s = groveStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
    }
    expect(checked).toBeGreaterThan(100);
    expect(s.phase).toBe('clearing');
  });
});
