/**
 * PP1.13: the 3D Number Grove's pure rules (spec-palm-patrol: "Number Grove (the learning world)", test 14).
 * The eight levels keep today's ids, names, fact counts, goals and skill credits, and draw every fact with
 * today's own generator and worked hint. The grove is calm: no timer, dives, hearts, power-ups or breathers,
 * with three beetles hovering at y = 156. A direct tap glides 0.14 s and tosses at that beetle only; slide and
 * press works as today and needs a fresh press per fact; the in-flight lock makes a double tap one answer. A
 * wrong answer bounces back with the same fact; a right one nets the beetle for 100 and glides in the next fact.
 * Every reachable state validates, and damaged ones are refused.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createPalm, palmLevel, palmStep, palmTransition, palmWorkedHint } from '../src/arcade/games/palm-patrol/engine';
import {
  BOUNCE_STEP,
  createGrove,
  ENTER_TICKS,
  GLIDE_TICKS,
  GROVE_KEYS,
  groveHint,
  groveLevel,
  groveLevels,
  groveResult,
  groveSkill,
  groveStep,
  groveView,
  HOVER_Y,
  MEET_Y,
  pickAt,
  SLOT_X,
  TRY_ANOTHER,
  type GroveInput,
  type GroveLevel,
  type GroveState,
  type Slot,
} from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import { validGrove } from '../src/arcade/games/palm-patrol/patrol/numberGroveCheck';
import { roundFacts, solvePrompt } from '../src/arcade/games/palm-patrol/patrol/numberGroveBot';
import { CLEAR_BEAT_TICKS, HUSK_START_Y, NET_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import type { LevelId } from '../src/arcade/types';

const T = 1 / TICKS_PER_SECOND;
const L = (n: number) => groveLevel(`learn-${n}` as LevelId)!;
const tick = (s: GroveState, n = 1) => {
  for (let i = 0; i < n; i++) s = groveStep(s, { type: 'tick' }, T);
  return s;
};
const send = (s: GroveState, input: GroveInput) => groveStep(s, input, 0);
/** A fresh round past its glide-in, waiting for an answer. */
const asking = (level = L(1), seed = 7, helper = false) => tick(createGrove(level, seed, helper), ENTER_TICKS);
const rightSlot = (s: GroveState) => s.values.indexOf(s.answer) as Slot;
const wrongSlot = (s: GroveState) => ((rightSlot(s) + 1) % 3) as Slot;
/** Answers every remaining fact right first time, stopping as the clearing beat begins. */
function answerAll(s: GroveState) {
  while (s.phase === 'play') {
    s = settle(s);
    if (s.phase === 'play') s = settle(send(s, { type: 'pick', slot: rightSlot(s) }));
  }
  return s;
}
/** Ticks until the husk has gone (netted, bounced home or off the top) and nothing is in flight. */
function settle(s: GroveState, limit = 2000) {
  for (let i = 0; i < limit && (s.husk || s.glide || s.stage !== 'ask') && s.phase === 'play'; i++) s = tick(s);
  return s;
}

describe('the eight levels, with today\'s ids, names, facts, goals and skill credits', () => {
  it('keeps learn-1 to learn-8 exactly as today\'s 2D game has them', () => {
    expect(groveLevels.map(l => l.id)).toEqual(['learn-1', 'learn-2', 'learn-3', 'learn-4', 'learn-5', 'learn-6', 'learn-7', 'learn-8']);
    for (const l of groveLevels) {
      const today = palmLevel(l.id);
      expect(l.name).toBe(today.name);
      expect(l.goals).toEqual(today.goals);
      expect(l.facts).toBe(today.facts);
      expect(l.world).toBe('learn');
      expect(l.facts).toBeGreaterThanOrEqual(3);
      expect(l.facts).toBeLessThanOrEqual(5);
    }
    expect(groveLevels.map(l => l.facts)).toEqual([3, 3, 4, 4, 4, 5, 5, 5]);
    expect(groveLevel('w1-1')).toBeNull();
  });

  it('credits adding within 20 for 1, 2, 3, 5 and 6, and taking away within 20 for 4, 7 and 8', () => {
    expect(groveLevels.filter(l => groveSkill(l.index) === 'num.add-within-20').map(l => l.index)).toEqual([1, 2, 3, 5, 6]);
    expect(groveLevels.filter(l => groveSkill(l.index) === 'num.subtract-within-20').map(l => l.index)).toEqual([4, 7, 8]);
  });
});

describe('one shared engine for the maths', () => {
  it('leaves today\'s 2D Number Grove drawing exactly the facts it drew before (recorded before the generator was shared)', () => {
    const before = JSON.parse(readFileSync('tests/fixtures/palm-learn-2d-facts.json', 'utf8')) as Record<string, string[][]>;
    for (const [key, facts] of Object.entries(before)) {
      const [id, seed] = key.split(':');
      let s = createPalm(palmLevel(id as LevelId), Number(seed));
      const got: string[][] = [];
      while (s.phase === 'play') {
        got.push([s.prompt, String(s.answer), s.beetles.map(b => b.value).join(',')]);
        const target = s.beetles.find(b => b.value === s.answer)!;
        s = palmTransition(palmTransition(s, { type: 'move', x: target.x }), { type: 'toss' });
        for (let k = 0; k < 200 && s.fact === got.length - 1 && s.phase === 'play'; k++) s = palmStep(s, { type: 'tick' }, 1 / 60);
      }
      expect(got, key).toEqual(facts);
    }
  });

  it('asks the 3D round the very facts today\'s 2D round asks for the same level and seed', () => {
    for (const level of groveLevels) for (const seed of [1, 99, 4242, 3141592653]) {
      let s2 = createPalm(palmLevel(level.id), seed);
      const twoD: [string, number, number[]][] = [];
      while (s2.phase === 'play') {
        twoD.push([s2.prompt, s2.answer, s2.beetles.map(b => b.value)]);
        const target = s2.beetles.find(b => b.value === s2.answer)!;
        s2 = palmTransition(palmTransition(s2, { type: 'move', x: target.x }), { type: 'toss' });
        for (let k = 0; k < 200 && s2.fact === twoD.length - 1 && s2.phase === 'play'; k++) s2 = palmStep(s2, { type: 'tick' }, 1 / 60);
      }
      expect(roundFacts(level, seed).map(f => [f.prompt, f.answer, f.values]), `${level.id} ${seed}`).toEqual(twoD);
      // The round itself shows each of them in turn.
      let s = createGrove(level, seed);
      for (const [prompt, answer, values] of twoD) {
        s = settle(tick(s, ENTER_TICKS));
        expect([s.prompt, s.answer, s.values]).toEqual([prompt, answer, values]);
        s = settle(send(s, { type: 'pick', slot: rightSlot(s) }));
        if (s.phase === 'play') s = tick(s, 1);
      }
    }
  });

  it('imports today\'s generator and worked hint rather than keeping copies', () => {
    const src = readFileSync('src/arcade/games/palm-patrol/patrol/numberGrove.ts', 'utf8');
    expect(src).toMatch(/import \{ palmFactDraw, palmLevel as todayLevel, palmWorkedHint \} from "\.\.\/engine";/);
    expect(src).not.toMatch(/nextRandom|Math\.random/);
    // No screen code: no React, React Native or three.
    expect(src).not.toMatch(/from ["'](react|react-native|three)["']/);
    const s = asking(L(4), 5);
    expect(groveHint(s)).toEqual(palmWorkedHint(s));
  });

  it('gives Help\'s countable groups for the exact operands of every fact', () => {
    for (const level of groveLevels) for (const seed of [3, 17, 2024]) for (const f of roundFacts(level, seed)) {
      const [a, b] = f.prompt.match(/\d+/g)!.map(Number), hint = palmWorkedHint(f);
      expect(solvePrompt(f.prompt)).toBe(f.answer);
      if (f.prompt.includes('−')) {
        expect(hint.groups).toHaveLength(1);
        expect(hint.groups[0]).toHaveLength(a);
        expect(hint.groups[0].filter(x => !x)).toHaveLength(b);
        expect(hint.groups[0].filter(Boolean)).toHaveLength(f.answer);
      } else expect(hint.groups.map(g => g.length)).toEqual([a, b]);
    }
  });
});

describe('a calm grove', () => {
  it('has no timer, dives, hearts, power-ups or breathers: ten minutes untouched changes nothing but the clock', () => {
    for (const level of groveLevels) {
      const s = asking(level, 11);
      expect(Object.keys(s).sort()).toEqual([...GROVE_KEYS].sort());
      // The only clocks are the round's ticks and the stage's own (a fact gliding in or netted); none is a limit.
      for (const k of GROVE_KEYS) expect(k).not.toMatch(/heart|lives|dive|breeze|bubble|twin|breather|burst|wave|^time$|limit|count/i);
      const later = tick(s, TICKS_PER_SECOND * 600);
      expect(later.phase).toBe('play');
      expect(later.tick).toBe(s.tick + TICKS_PER_SECOND * 600);
      expect({ ...later, tick: 0, timer: 0 }).toEqual({ ...s, tick: 0, timer: 0 });
      expect(validGrove(later)).toBe(true);
    }
  });

  it('hovers three beetles at y 156 over x 72, 180 and 288, gliding them in from above the canopy first', () => {
    const fresh = createGrove(L(2), 5);
    expect(groveView(fresh).beetles.map(b => [b.x, b.mode])).toEqual([[72, 'enter'], [180, 'enter'], [288, 'enter']]);
    expect(groveView(fresh).beetles[0].y).toBeLessThan(0);
    const v = groveView(tick(fresh, ENTER_TICKS));
    expect(v.beetles.map(b => [b.x, b.y, b.mode])).toEqual([[72, HOVER_Y, 'hover'], [180, HOVER_Y, 'hover'], [288, HOVER_Y, 'hover']]);
    expect(SLOT_X).toEqual([72, 180, 288]);
    expect(HOVER_Y).toBe(156);
  });

  it('pauses and comes straight back with no count, and a clearing beat paused finishes at once', () => {
    let s = asking();
    s = send(s, { type: 'down', id: 4, x: 100 });
    const paused = send(s, { type: 'pause' });
    expect(paused.phase).toBe('paused');
    expect(paused.finger).toBeNull();
    expect(tick(paused, 300)).toBe(paused);
    const back = send(paused, { type: 'resume' });
    expect(back.phase).toBe('play');
    expect(back.husk === s.husk || JSON.stringify(back.husk) === JSON.stringify(s.husk)).toBe(true);
    expect(validGrove(paused) && validGrove(back)).toBe(true);
    // Through to the clearing beat, then pause and come back.
    const c = answerAll(asking(L(1), 7));
    expect(c.phase).toBe('clearing');
    const p = send(c, { type: 'pause' });
    expect(groveResult(p)).toBeNull();
    const done = send(p, { type: 'resume' });
    expect(done.phase).toBe('cleared');
    expect(groveResult(done)).toMatchObject({ cleared: true, stars: 3 });
  });
});

describe('answering', () => {
  it('glides under a tapped beetle in 0.14 s and tosses at that beetle, from any start, never meeting another', () => {
    expect(GLIDE_TICKS).toBe(Math.round(0.14 * TICKS_PER_SECOND));
    for (const from of [0, 1, 2] as Slot[]) for (const to of [0, 1, 2] as Slot[]) {
      let s = asking(L(3), 21);
      if (from !== 1) s = settle(send(s, { type: 'slide', x: SLOT_X[from] }));
      s = send(s, { type: 'pick', slot: to });
      if (from === to) expect(s.husk?.slot).toBe(to);
      else {
        expect(s.glide).toMatchObject({ from: SLOT_X[from], to: SLOT_X[to], left: GLIDE_TICKS, toss: true });
        expect(s.husk).toBeNull();
        s = tick(s, GLIDE_TICKS - 1);
        expect(s.husk).toBeNull();
        s = tick(s);
        expect(s.launcher).toBe(SLOT_X[to]);
        expect(s.husk).toMatchObject({ x: SLOT_X[to], y: HUSK_START_Y, slot: to });
      }
      // It climbs straight up in that column only, until it meets the chosen beetle.
      const right = s.values[to] === s.answer, misses = s.misses;
      while (s.husk && !s.husk.back) {
        expect(s.husk.x).toBe(SLOT_X[to]);
        s = tick(s);
      }
      if (right) expect(s.netted).toBe(to);
      else expect(s.misses).toBe(misses + 1);
    }
  });

  it('maps a direct tap anywhere in a beetle\'s generous column, and leaves the beach to slide and press', () => {
    expect([pickAt(0, 150), pickAt(125, 120), pickAt(126, 200), pickAt(233, 289), pickAt(234, 156), pickAt(360, 100)]).toEqual([0, 0, 1, 1, 2, 2]);
    expect([pickAt(180, 99), pickAt(180, 290), pickAt(180, 515), pickAt(-1, 150), pickAt(361, 150)]).toEqual([null, null, null, null, null]);
  });

  it('slides and presses as today: each fresh press glides to the finger and tosses once, and a held finger never tosses again', () => {
    let s = asking(L(1), 7);
    const slot = rightSlot(s);
    s = send(s, { type: 'down', id: 1, x: SLOT_X[slot] + 5 });
    s = tick(s, GLIDE_TICKS);
    expect(s.shots).toBe(1);
    // Keep the finger down through the net and the next fact's glide-in, sliding about.
    for (let i = 0; i < NET_TICKS + ENTER_TICKS + 600; i++) {
      s = tick(send(s, { type: 'move', id: 1, x: 40 + (i % 280) }));
    }
    expect(s.matched).toBe(1);
    expect(s.shots).toBe(1);
    expect(s.stage).toBe('ask');
    // Lift and press again under the right beetle: one more toss.
    s = send(s, { type: 'up', id: 1 });
    s = send(s, { type: 'down', id: 1, x: SLOT_X[rightSlot(s)] });
    s = settle(s);
    expect(s.shots).toBe(2);
    expect(s.matched).toBe(2);
  });

  it('a press while a husk flies only moves the Islander: it tosses nothing, then or later', () => {
    let s = asking(L(1), 7);
    s = tick(send(s, { type: 'pick', slot: wrongSlot(s) }), GLIDE_TICKS);
    expect(s.husk).not.toBeNull();
    s = send(s, { type: 'down', id: 2, x: 40 });
    expect(s.glide).toMatchObject({ to: 40, toss: false });
    s = settle(s);
    expect(s.shots).toBe(1);
    expect(s.launcher).toBe(40);
    s = tick(s, 600);
    expect(s.shots).toBe(1);
  });

  it('ignores an eager double tap while the husk is in flight: one wrong beetle is one miss', () => {
    for (const gap of [0, 1, 3, 20, GLIDE_TICKS, GLIDE_TICKS + 60, GLIDE_TICKS + 200]) {
      let s = asking(L(5), 33);
      const wrong = wrongSlot(s);
      s = send(s, { type: 'pick', slot: wrong });
      s = tick(s, gap);
      s = send(s, { type: 'pick', slot: wrong });
      s = send(s, { type: 'down', id: 9, x: SLOT_X[wrong] });
      s = settle(s);
      expect(s.misses, `gap ${gap}`).toBe(1);
      expect(s.shots, `gap ${gap}`).toBe(1);
    }
  });

  it('bounces a wrong answer gently back with the same fact and beetles, a miss, helped and "Try another"', () => {
    let s = asking(L(4), 12);
    const before = { prompt: s.prompt, answer: s.answer, values: [...s.values], rng: s.rng };
    s = tick(send(s, { type: 'pick', slot: wrongSlot(s) }), GLIDE_TICKS);
    while (!s.husk?.back) s = tick(s);
    expect(s.cue).toBe('wrong');
    expect(s.husk!.y).toBe(MEET_Y);
    expect(s.misses).toBe(1);
    expect(s.helped).toBe(true);
    expect(groveView(s).notice).toBe(TRY_ANOTHER);
    // It comes back down to the Islander at a gentle 320 u/s, and the fact stays.
    const down = Math.ceil((HUSK_START_Y - MEET_Y) / BOUNCE_STEP);
    s = tick(s, down - 1);
    expect(s.husk?.back).toBe(true);
    s = tick(s);
    expect(s.husk).toBeNull();
    expect({ prompt: s.prompt, answer: s.answer, values: s.values, rng: s.rng }).toEqual(before);
    expect(groveView(s).beetles.map(b => [b.x, b.y, b.value])).toEqual(SLOT_X.map((x, i) => [x, HOVER_Y, before.values[i]]));
    expect(groveView(s).notice).toBe(TRY_ANOTHER);
    // The next toss clears the notice.
    s = send(s, { type: 'pick', slot: rightSlot(s) });
    s = tick(s, GLIDE_TICKS);
    expect(groveView(s).notice).toBeNull();
  });

  it('nets the right beetle for 100 points, floats it up and glides in the next fact', () => {
    let s = asking(L(7), 40);
    const first = s.prompt, slot = rightSlot(s);
    s = tick(send(s, { type: 'pick', slot }), GLIDE_TICKS);
    while (s.stage !== 'net') s = tick(s);
    expect(s.cue).toBe('net');
    expect(s.score).toBe(100);
    expect(s.matched).toBe(1);
    const v = groveView(s);
    expect(v.beetles[slot].mode).toBe('net');
    expect(v.beetles.filter(b => b.mode === 'leave')).toHaveLength(2);
    s = tick(s, NET_TICKS);
    expect(s.stage).toBe('enter');
    expect(s.prompt).not.toBe(first);
    expect(s.prompt).toBe(roundFacts(L(7), 40)[1].prompt);
    // A press while the new fact glides in tosses nothing.
    s = send(s, { type: 'pick', slot: 0 });
    expect(s.glide).toBeNull();
    expect(s.shots).toBe(1);
  });

  it('Help shows the worked hint, marks the round helped and glows the right beetle; Helper glows it too', () => {
    let s = asking(L(8), 3);
    expect(groveView(s).beetles.some(b => b.glow)).toBe(false);
    s = send(s, { type: 'help' });
    const v = groveView(s);
    expect(s.helped).toBe(true);
    expect(v.hint).toEqual(palmWorkedHint(s));
    expect(v.beetles.map(b => b.glow)).toEqual(s.values.map(n => n === s.answer));
    expect(v.canHelp).toBe(false);
    // The next fact asks again.
    s = settle(send(s, { type: 'pick', slot: rightSlot(s) }));
    expect(s.hint).toBe(false);
    expect(groveView(s).beetles.some(b => b.glow)).toBe(false);
    // Helper on: helped from the start, and every fact's right beetle glows.
    let h = asking(L(8), 3, true);
    expect(h.helped).toBe(true);
    for (let k = 0; k < 3; k++) {
      expect(groveView(h).beetles.map(b => b.glow)).toEqual(h.values.map(n => n === h.answer));
      expect(groveView(h).hint).toBeNull();
      h = settle(send(h, { type: 'pick', slot: rightSlot(h) }));
    }
    // Helper switched on mid-round marks it helped and glows at once; off again stops the glow.
    let m = asking(L(8), 3);
    m = send(m, { type: 'helper', value: true });
    expect(m.helped).toBe(true);
    expect(groveView(m).beetles.some(b => b.glow)).toBe(true);
    m = send(m, { type: 'helper', value: false });
    expect(m.helped).toBe(true);
    expect(groveView(m).beetles.some(b => b.glow)).toBe(false);
  });
});

/** Plays a level to the end, answering wrong `wrong[k]` times on fact k first. */
function playWith(level: GroveLevel, seed: number, wrong: number[]) {
  let s = asking(level, seed);
  for (let k = 0; s.phase === 'play'; k++) {
    for (let w = 0; w < (wrong[k] ?? 0); w++) s = settle(send(s, { type: 'pick', slot: wrongSlot(s) }));
    s = settle(send(s, { type: 'pick', slot: rightSlot(s) }));
    if (s.phase === 'play') s = settle(tick(s));
  }
  return tick(s, CLEAR_BEAT_TICKS);
}

describe('stars and the result', () => {
  it('gives 3 stars for every answer right first time, 2 for one wrong answer, and 1 for more', () => {
    for (const level of groveLevels) {
      const cases: [number[], number][] = [[[], 3], [[1], 2], [[0, 0, 1], 2], [[1, 1], 1], [[3], 1]];
      for (const [wrong, stars] of cases) {
        const s = playWith(level, 77, wrong);
        const r = groveResult(s)!;
        expect(r, `${level.id} ${wrong}`).toMatchObject({ cleared: true, outcome: 'cleared', stars, score: level.facts * 100, helped: wrong.length > 0 && wrong.some(Boolean) });
        expect(s.misses).toBe(wrong.reduce((a, b) => a + b, 0));
        expect(validGrove(s)).toBe(true);
      }
    }
  });

  it('fixes the result as the clearing beat starts, and ignores Helper and Help once play is over', () => {
    let s = answerAll(asking(L(1), 7));
    expect(s.phase).toBe('clearing');
    expect(s.beat).toBe(CLEAR_BEAT_TICKS);
    expect(send(s, { type: 'helper', value: true })).toBe(s);
    expect(send(s, { type: 'help' })).toBe(s);
    expect(send(s, { type: 'pick', slot: 0 })).toBe(s);
    s = tick(s, CLEAR_BEAT_TICKS);
    expect(groveResult(s)).toMatchObject({ stars: 3, helped: false });
  });
});

describe('time and determinism', () => {
  /** 900 ticks (3 s) cut into frames of `cut(i)` ticks each. */
  function run(from: GroveState, cut: (i: number) => number) {
    let s = from, left = 900;
    for (let i = 0; left > 0; i++) {
      const n = Math.min(left, cut(i));
      s = groveStep(s, { type: 'tick' }, n / TICKS_PER_SECOND);
      left -= n;
    }
    return s;
  }
  it('plays the same 3 s whatever the frames it is cut into: a glide, a husk, a net and the next fact gliding in', () => {
    const start = send(send(asking(L(6), 8), { type: 'help' }), { type: 'pick', slot: 0 });
    let r = 12345;
    const jitter = () => 1 + ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) % 20);
    const patterns = [() => 1, () => 5, () => 10, () => 60, jitter];
    const ends = patterns.map(p => run(start, p));
    for (const e of ends) {
      expect(Math.abs(e.carry)).toBeLessThan(1e-9);
      expect({ ...e, carry: 0 }).toEqual({ ...ends[0], carry: 0 });
      expect(validGrove(e)).toBe(true);
    }
    expect(ends[0].tick).toBe(start.tick + 900);
    expect(ends[0].shots).toBe(1);
  });

  it('keeps time under a tick as carry, and never loses it across frames', () => {
    let s = asking(L(2), 4);
    const t0 = s.tick;
    for (let i = 0; i < 120; i++) s = groveStep(s, { type: 'tick' }, 1 / 61);
    expect(s.tick - t0).toBe(Math.floor((120 / 61) * TICKS_PER_SECOND + 1e-7));
    expect(s.carry).toBeGreaterThanOrEqual(0);
    expect(s.carry).toBeLessThan(T);
  });
});

describe('the validator', () => {
  /** A seeded walk of random inputs through a round: every state it reaches, and a JSON copy of each. */
  function walk(level: GroveLevel, seed: number, steps: number) {
    let r = seed >>> 0;
    const rand = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 0x100000000);
    let s = createGrove(level, seed, rand() < 0.3);
    const states: GroveState[] = [s];
    for (let i = 0; i < steps && s.phase !== 'cleared'; i++) {
      const roll = rand();
      let input: GroveInput = { type: 'tick' };
      if (roll < 0.04) input = { type: 'pick', slot: Math.floor(rand() * 3) as Slot };
      else if (roll < 0.06) input = { type: 'down', id: Math.floor(rand() * 3), x: rand() * 400 - 20 };
      else if (roll < 0.09) input = { type: 'move', id: Math.floor(rand() * 3), x: rand() * 400 - 20 };
      else if (roll < 0.11) input = { type: 'up', id: Math.floor(rand() * 3) };
      else if (roll < 0.12) input = { type: 'slide', x: rand() * 360 };
      else if (roll < 0.125) input = { type: 'help' };
      else if (roll < 0.13) input = { type: 'helper', value: rand() < 0.5 };
      else if (roll < 0.135) input = { type: 'pause' };
      else if (roll < 0.15) input = { type: 'resume' };
      s = input.type === 'tick' ? groveStep(s, input, rand() * 0.05) : send(s, input);
      states.push(s);
    }
    return states;
  }

  it('passes every reachable state, and its JSON copy, across all eight levels', () => {
    let n = 0;
    const phases = new Set<string>(), stages = new Set<string>();
    for (const level of groveLevels) for (const seed of [1, 2, 3]) for (const s of walk(level, seed * 7919 + level.index, 6000)) {
      n++;
      phases.add(s.phase);
      stages.add(s.stage);
      expect(validGrove(s), `${level.id} ${seed} tick ${s.tick}`).toBe(true);
      expect(validGrove(JSON.parse(JSON.stringify(s)))).toBe(true);
    }
    expect(n).toBeGreaterThan(20000);
    expect([...phases].sort()).toEqual(['cleared', 'clearing', 'paused', 'play']);
    expect([...stages].sort()).toEqual(['ask', 'enter', 'net']);
  });

  it('refuses damaged states by a rule, never by a thrown error', () => {
    const ask = asking(L(7), 40);
    const flying = tick(send(ask, { type: 'pick', slot: wrongSlot(ask) }), GLIDE_TICKS + 5);
    let bounced = flying;
    while (!bounced.husk?.back) bounced = tick(bounced);
    const gliding = send(ask, { type: 'pick', slot: ask.launcher === SLOT_X[0] ? 2 : 0 });
    let netting = tick(send(ask, { type: 'pick', slot: rightSlot(ask) }), GLIDE_TICKS);
    while (netting.stage !== 'net') netting = tick(netting);
    const done = playWith(L(1), 7, []);
    // One wrong toss and one right one: the second fact is asked, with one match, one miss and two tosses.
    const second = settle(send(settle(send(ask, { type: 'pick', slot: wrongSlot(ask) })), { type: 'pick', slot: rightSlot(ask) }));
    const cases: [string, GroveState, (s: GroveState) => unknown][] = [
      ['extra key', ask, s => ({ ...s, hearts: 3 })],
      ['missing key', ask, s => { const c: Partial<GroveState> = { ...s }; delete c.wrong; return c; }],
      ['version', ask, s => ({ ...s, version: 2 })],
      ['not a Number Grove level', ask, s => ({ ...s, level: 'w1-1' })],
      ['changed prompt', ask, s => ({ ...s, prompt: '1 + 1 = ?' })],
      ['changed answer', ask, s => ({ ...s, answer: s.answer + 1 })],
      ['changed beetle number', ask, s => ({ ...s, values: [s.values[1], s.values[0], s.values[2]] })],
      ['changed random state', ask, s => ({ ...s, rng: (s.rng + 1) >>> 0 })],
      ['score without facts', ask, s => ({ ...s, score: 100 })],
      ['matched past the level', ask, s => ({ ...s, matched: 9 })],
      ['misses beyond tosses', ask, s => ({ ...s, misses: 1, helped: true })],
      ['a net and a miss from one toss', second, s => ({ ...s, shots: 1 })],
      ['a net with no toss', second, s => ({ ...s, shots: 0, misses: 0 })],
      ['a miss not marked helped', bounced, s => ({ ...s, helped: false })],
      ['Helper not marked helped', ask, s => ({ ...s, helper: true })],
      ['Help not marked helped', ask, s => ({ ...s, hint: true })],
      ['"Try another" with no miss', ask, s => ({ ...s, wrong: true })],
      ['launcher off the rail', ask, s => ({ ...s, launcher: 400 })],
      ['husk off its column', flying, s => ({ ...s, husk: { ...s.husk!, slot: ((s.husk!.slot! + 1) % 3) as Slot } })],
      ['husk past the beetle it should meet', flying, s => ({ ...s, husk: { ...s.husk!, y: MEET_Y - 1 } })],
      ['husk bounced off the right beetle', bounced, s => ({ ...s, husk: { ...s.husk!, slot: rightSlot(s), x: SLOT_X[rightSlot(s)] } })],
      ['husk while a fact glides in', flying, s => ({ ...s, stage: 'enter', timer: 1 })],
      ['glide that tosses over a husk', flying, s => ({ ...s, glide: { from: 72, to: 288, left: 3, finger: null, toss: true } })],
      ['glide too long', gliding, s => ({ ...s, glide: { ...s.glide!, left: GLIDE_TICKS + 1 } })],
      ['Islander off its glide', gliding, s => ({ ...s, launcher: 340 })],
      ['net of a wrong beetle', netting, s => ({ ...s, netted: wrongSlot(s) })],
      ['net outside the net stage', ask, s => ({ ...s, netted: 0 })],
      ['net stage too long', netting, s => ({ ...s, timer: NET_TICKS })],
      ['glide-in too long', createGrove(L(2), 3), s => ({ ...s, timer: ENTER_TICKS, tick: ENTER_TICKS })],
      ['stage clock ahead of the round', ask, s => ({ ...s, timer: s.tick + 1 })],
      ['paused with nowhere to return', ask, s => ({ ...s, phase: 'paused', back: null })],
      ['paused holding a finger', ask, s => ({ ...s, phase: 'paused', back: 'play', finger: { id: 1, x: 3 } })],
      ['over before every fact', ask, s => ({ ...s, phase: 'cleared' })],
      ['beat outside the beat', ask, s => ({ ...s, beat: 5 })],
      ['cleared with a beat left', done, s => ({ ...s, beat: 3 })],
      ['carry while paused', ask, s => ({ ...s, phase: 'paused', back: 'play', carry: 0.001 })],
      ['carry of a whole tick', ask, s => ({ ...s, carry: T })],
      ['unknown cue', ask, s => ({ ...s, cue: 'bonk' })],
      ['fractional tick', ask, s => ({ ...s, tick: 1.5 })],
      ['not an object', ask, () => 'state'],
      ['null', ask, () => null],
      ['values not an array', ask, s => ({ ...s, values: { 0: 1, 1: 2, 2: 3 } })],
      ['finger with a bad id', ask, s => ({ ...s, finger: { id: Number.NaN, x: 3 } })],
    ];
    for (const [name, base, damage] of cases) {
      expect(validGrove(base), `${name}: base`).toBe(true);
      const bad = damage(base);
      expect(() => validGrove(bad), name).not.toThrow();
      expect(validGrove(bad), name).toBe(false);
    }
  });
});
