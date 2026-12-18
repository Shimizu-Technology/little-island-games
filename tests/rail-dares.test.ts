/**
 * p1.05: Rail Parade's two dares in the 3D garden (spec: Goals, score, saves and dares; Protection).
 * Both keep every field the Challenge catalogue froze. With its world switched on, a dare is earned
 * by gathering that many chicks in a row without a bump, and a soft regroup under protection never
 * breaks the run. With the switch empty, both dares play on the old board exactly as today.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { pilotRun } from './helpers/arcade-pilots';
import { railPath, railUpcoming } from './grid-fixtures';
import { arcadeDareBank, arcadeDareCatalog, arcadeDares, dareMeaning, dareMet, dareRef, daresFor } from '../src/arcade/dares';
import * as old from '../src/arcade/games/rail-parade/engine';
import { advance, botPlay } from '../src/arcade/games/rail-parade/parade/bot';
import { createParade, live, paradeBumps, paradeIn, paradeResult, type Direction, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import type { ParadeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { HELPERS, proveLevelRun, regroupAfter } from '../src/arcade/games/rail-parade/parade/prove';
import { RAIL_3D, rail3DLevel } from '../src/arcade/games/rail-parade/play/choose';
import { catalogManifest } from '../src/state/catalogManifest';
import type { LevelId, WorldId } from '../src/arcade/types';

/** What the Challenge catalogue froze for Rail Parade (src/state/save-catalog.json, bank 502). */
const FROZEN = [
  { slot: 4016, puzzle: 0, level: 'w1-5', value: 6, title: '6 chicks in a row', detail: 'Collect 6 chicks in a row without a bump.', hash: '581ca15c91dab19995ea832c78546e3aba24319ec7256833cea3bf4beb3ac4ba' },
  { slot: 4017, puzzle: 1, level: 'w4-3', value: 12, title: '12 chicks in a row', detail: 'Collect 12 chicks in a row without a bump.', hash: '0e1c537217322252557db7fe1f5a4756d6ec1050bca66dc28c38001b3d0a10e3' },
] as const;
const DARES = FROZEN.map((f) => [f.level, f.value] as const);
const dareOf = (id: LevelId) => daresFor('rail-parade', id)[0];

// These tests start from an empty switch and add the worlds they need; afterwards the shipped worlds go back.
const served = RAIL_3D as Set<WorldId | 'endless'>, shipped = [...served];
beforeEach(() => served.clear());
afterEach(() => { served.clear(); for (const w of shipped) served.add(w); });
/** The level as Rail Parade serves it once its world is switched on, the way tests/rail-play-switch.test.ts does. */
function switchedOn(id: LevelId): ParadeLevel {
  served.add(old.railLevel(id).world);
  const level = rail3DLevel(old.railLevel(id))!;
  expect(level.rulesVersion).toBe(3);
  return level;
}

describe('the frozen details', () => {
  it('keep slot, bank, position, rules version, game, level, fact, direction, value and hash', () => {
    expect(arcadeDareBank['rail-parade']).toBe(502);
    expect(arcadeDares.filter((d) => d.game === 'rail-parade')).toEqual(FROZEN.map(({ slot, level, value, title, detail }) => ({ slot, game: 'rail-parade', level, fact: 'streak', at: 'least', value, title, detail })));
    for (const f of FROZEN) {
      const d = dareOf(f.level);
      expect(dareMeaning(d)).toBe(`{"game":"rail-parade","level":"${f.level}","fact":"streak","at":"least","value":${f.value}}`);
      expect(dareRef(d)).toEqual({ bank: 502, puzzle: f.puzzle, engine: 'rail-parade', rules: 1, hash: f.hash });
    }
    const frozen = JSON.parse(readFileSync('src/state/save-catalog.json', 'utf8')) as { banks: { slot: number; engine: string; rules: number; entries?: { ordinal: number; hash: string }[] }[]; dares: [slot: number, dare: unknown][] };
    const bank = frozen.banks.find((b) => b.slot === 502)!;
    expect(bank).toMatchObject({ engine: 'rail-parade', rules: 1, entries: FROZEN.map((f) => ({ ordinal: 502 * 1024 + f.puzzle, hash: f.hash })) });
    expect(frozen.dares.filter(([slot]) => slot === 4016 || slot === 4017)).toEqual(FROZEN.map((f) => [f.slot, { kind: 'pick-up', help: 'allowed', bank: 502, puzzle: f.puzzle }]));
    // What the last test build registered, byte for byte.
    expect(JSON.stringify(catalogManifest(arcadeDareCatalog()))).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
  });

  it('follow the level\'s id, so switching its world on moves nothing', () => {
    const before = FROZEN.map((f) => dareOf(f.level));
    for (const f of FROZEN) expect(daresFor('rail-parade', switchedOn(f.level).id)).toEqual([before[FROZEN.indexOf(f)]]);
    expect(JSON.stringify(catalogManifest(arcadeDareCatalog()))).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
  });
});

/** The bot's proved run, played once for each level, seed and Helper and kept for every chick count. */
const proofs = new Map<string, ReturnType<typeof proveLevelRun>>();
function proved(level: ParadeLevel, seed: number, helper: boolean) {
  const key = `${level.id}:${seed}:${helper}`;
  let proof = proofs.get(key);
  if (!proof) proofs.set(key, (proof = proveLevelRun(level, seed, helper)));
  return proof;
}
/**
 * The regroup start after a real bump once `chicks` are gathered. Only a parade that walks straight
 * into the nest has no bump to make (null); a run that never reaches the regroup fails the test.
 */
function regrouped(level: ParadeLevel, seed: number, helper: boolean, chicks: number) {
  const start = createParade(level, seed, helper), proof = proved(level, seed, helper);
  expect(proof.ok, proof.reason).toBe(true);
  const from = regroupAfter(level, start, proof.inputs, chicks);
  expect(from.kind, `${level.id}:${seed} helper ${helper} at ${chicks} chicks: ${from.kind === 'failed' ? from.reason : ''}`).not.toBe('failed');
  if (from.kind !== 'regroup') return null;
  return from.state;
}
function finishFrom(level: ParadeLevel, s: ParadeState) {
  const run = botPlay(paradeIn(level, level.id), level, s, { chicks: level.target });
  expect(run.ok, run.reason).toBe(true);
  expect(run.state.phase).toBe('cleared');
  return run.state;
}

describe('in the new garden, with the world switched on', () => {
  it.each(DARES)('%s needs %i: a round with no bump gathers the whole line in a row, on every served seed, Helper off and on', (id, value) => {
    const level = switchedOn(id), dare = dareOf(id);
    expect(level.seeds).toHaveLength(8);
    expect(level.target).toBeGreaterThanOrEqual(value);
    for (const seed of level.seeds) for (const helper of HELPERS) {
      const run = proved(level, seed, helper), r = paradeResult(run.state)!;
      expect(run.ok, `${id}:${seed} ${run.reason}`).toBe(true);
      expect(r).toMatchObject({ cleared: true, stars: 3, helped: helper, facts: { streak: level.target } });
      expect(dareMet(dare, r.cleared, r.facts)).toBe(true);
    }
  });

  it.each(DARES)('%s needs %i: a bump starts the count again, so the dare needs that many before it or after it', (id, value) => {
    const level = switchedOn(id), dare = dareOf(id), seen = new Set<boolean>();
    for (const helper of HELPERS) for (const seed of level.seeds.slice(0, 4)) for (let chicks = 0; chicks < level.target; chicks++) {
      const start = regrouped(level, seed, helper, chicks);
      if (!start) continue;
      const before = start.collected, end = finishFrom(level, start), r = paradeResult(end)!;
      // Counted here from the chick counts alone, apart from the engine's own counter.
      const inRow = Math.max(before, level.target - before);
      expect(paradeBumps(end), `${id}:${seed}`).toBe(1);
      expect(r, `${id}:${seed} bump at ${before}`).toMatchObject({ cleared: true, stars: 2, helped: helper, facts: { streak: inRow } });
      expect(dareMet(dare, r.cleared, r.facts), `${id}:${seed} bump at ${before}`).toBe(inRow >= value);
      seen.add(inRow >= value);
    }
    // Both sides of the line are played: some bumps cost the dare and some don't.
    expect([...seen].sort()).toEqual([false, true]);
  });

  it.each(DARES)('%s needs %i: a soft regroup under protection keeps the run going', (id, value) => {
    const level = switchedOn(id), engine = paradeIn(level, level.id), dare = dareOf(id);
    // `carried`: the run after the bump, through the soft regroup, is the longest and earns the dare on its own.
    let softs = 0, carried = 0;
    for (const seed of level.seeds) for (let chicks = 0; chicks < level.target; chicks++) {
      const start = regrouped(level, seed, false, chicks);
      if (!start) continue;
      const bumpedAt = start.collected;
      // The next chick comes while the bump's protection lasts, and the Islander turns straight into something.
      const next = botPlay(engine, level, start, { chicks: bumpedAt + 1 });
      if (!next.ok || next.state.phase === 'cleared' || next.state.lives.invulnerable <= 0) continue;
      const soft = touchSoftly(level, next.state);
      if (!soft) continue;
      softs++;
      expect(next.state.streak).toBe(1);
      expect(soft).toMatchObject({ phase: 'wait', cue: 'soft', streak: 1, bestStreak: next.state.bestStreak, collected: bumpedAt + 1 });
      expect(soft.lives.hit).toBe(1);
      const end = finishFrom(level, soft), r = paradeResult(end)!, inRow = Math.max(bumpedAt, level.target - bumpedAt);
      expect(r, `${id}:${seed} bump at ${bumpedAt}`).toMatchObject({ cleared: true, stars: 2, facts: { streak: inRow } });
      expect(dareMet(dare, r.cleared, r.facts)).toBe(inRow >= value);
      const after = level.target - bumpedAt;
      if (after >= value && after > bumpedAt) {
        carried++;
        expect(r.facts?.streak, `${id}:${seed} bump at ${bumpedAt}`).toBe(after);
        expect(dareMet(dare, r.cleared, r.facts)).toBe(true);
      }
    }
    expect(softs).toBeGreaterThan(0);
    // W4-3's served seeds earn the dare on a run carried across a soft regroup. W1-5's give no such
    // round: its protection lasts 1.2 s, and after a bump at 0 to 2 of its 8 chicks the bot's next
    // chick comes after that, so its soft regroups follow bumps at 3 and 6 chicks. Pinned at 0 so a
    // new seed that gives one turns this red, and the check is raised to match.
    if (id === 'w4-3') expect(carried, `${id}: a dare earned by the run carried across a soft regroup`).toBeGreaterThan(0);
    else expect(carried, `${id}: no served seed carries the dare across a soft regroup`).toBe(0);
  });
});

/** Turns into the first way that ends in a soft regroup, the state waiting after it, or null. */
function touchSoftly(level: ParadeLevel, s: ParadeState): ParadeState | null {
  const engine = paradeIn(level, level.id);
  for (const d of ['up', 'down', 'left', 'right'] as Direction[]) {
    let t = engine.reduce(s, { type: 'turn', direction: d });
    for (let ms = 0; ms < 20000 && live(t) && t.event === s.event; ms++) t = advance(engine, t, 1);
    for (let ms = 0; ms < 5000 && live(t) && t.phase !== 'wait'; ms++) t = advance(engine, t, 1);
    if (t.cue === 'soft' && t.phase === 'wait') return t;
  }
  return null;
}

describe('with the switch empty', () => {
  const tick = { type: 'tick' } as const;
  /** Today's board, bumped into the top fence once `chicks` are gathered, then led home by the old route fixture. */
  function oldRound(id: LevelId, chicks: number) {
    const level = old.railLevel(id);
    let s = old.createRail(level, old.railScoredSeed(level, 120), false), bumpedAt = -1;
    for (let move = 0; move < 3000 && s.phase === 'play'; move++) {
      if (bumpedAt < 0 && s.collected >= chicks) {
        for (let n = 0; n < 12 && s.bumps === 0; n++) s = old.railMove(s, 'up');
        bumpedAt = s.collected;
      }
      for (let f = 0; f < 600 && s.respawn > 0; f++) s = old.railStep(s, tick, 1 / 60);
      if (!railPath(s).length) break;
      const turn = railUpcoming(s);
      if (turn) s = old.railTransition(s, { type: 'turn', direction: turn });
      const before = s.moves;
      for (let f = 0; f < 30 && s.moves === before && s.phase === 'play' && s.respawn === 0; f++) s = old.railStep(s, tick, 1 / 60);
    }
    return { s, bumpedAt };
  }

  it.each(DARES)('%s needs %i: the old board plays it, and its own streak earns the dare as today', (id, value) => {
    expect([...RAIL_3D]).toEqual([]);
    expect(rail3DLevel(old.railLevel(id))).toBeNull();
    expect(old.railLevel(id).rulesVersion).toBe(2);
    const dare = dareOf(id), target = old.railLevel(id).target;
    for (const helper of HELPERS) {
      const r = pilotRun('rail-parade', id, undefined, helper).result!;
      expect(r).toMatchObject({ cleared: true, facts: { streak: target } });
      expect(dareMet(dare, r.cleared, r.facts)).toBe(true);
    }
    // Today's bump starts the count again too.
    const met = [1, target - value + 1].map((chicks) => {
      const { s, bumpedAt } = oldRound(id, chicks), r = old.railResult(s)!, inRow = Math.max(bumpedAt, target - bumpedAt);
      expect(s.bumps).toBe(1);
      expect(r).toMatchObject({ cleared: true, facts: { streak: inRow } });
      expect(dareMet(dare, r.cleared, r.facts)).toBe(inRow >= value);
      return inRow >= value;
    });
    expect(met).toEqual([true, false]);
  });
});
