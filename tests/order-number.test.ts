/**
 * order p2.07 (issue #518): Number Stand's rules, on the real engine (order/number.ts, order/engine.ts).
 *
 * - The issue's numbers, written out: one fruit every 2.0 s, a fall of 0.26 H/s or 0.22 H/s with Helper, the 0.22 H tray
 *   and the 0.10 H tower catch, and each level's range.
 * - The drawer, over every total of every target of every level, with up to three fruit falling: when something is
 *   falling and none of it fits, the next is exactly what's left; with none falling, any number of the level that fits.
 * - A way to finish is always coming: from every state a child can reach, catching or missing as they like, catching from
 *   then on always makes the target, over every reachable total and every set of numbers in the air (not only the bot's
 *   path). Planted fault: drawing from all the level's numbers (`Math.min(level.top, left)` as `level.top`) fails it.
 * - A fruit is judged as it lands: one that would go past the target bounces off unharmed, at no cost, and the total
 *   stays. Planted fault: a bounce that counts (`numberLanding` always "stack") fails it.
 * - Finishing: 5 to 8 targets, all 3 stars, a point for each target, never a point taken away. Planted fault: a bounce
 *   costing 2 fails it.
 * - Skills and Helper: the three `num.*` skills by level and only those, each one the app defines; a round is helped
 *   when Helper was on. Planted fault: level 2 crediting adding within 10 fails it.
 * - Nothing else: every fruit dropped as needed, one at a time, straight down; no Free Play or World 1 schedule.
 * - The bot finishes every level, Helper off and on, and a child who misses half the fruit still finishes.
 * - The family build is unchanged while Number Stand is switched off for Phase 2.
 */
import { describe, expect, it } from 'vitest';
import { createOrder, orderResult, orderStep, validateOrder, type OrderCue, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { lateSight } from '../src/arcade/games/tall-order/order/prove';
import { FRAME_TICKS, reach, sightOf, type Sight } from '../src/arcade/games/tall-order/order/bot';
import { drawNumber, NUMBER_FALL, NUMBER_HELPER_FALL, NUMBER_KINDS, NUMBER_PACE_SECONDS, NUMBER_PACE_TICKS, numberCredit, numberLanding, numberLevel, numberLevels, numberOf, numberSkill, type NumberLevel } from '../src/arcade/games/tall-order/order/number';
import { FIRST_DROP_TICKS, HELPER_TOWER_REACH, HELPER_TRAY_WIDTH, LANDING_RANGE, TICKS_PER_SECOND, TOWER_REACH, TRAY_SLACK, TRAY_WIDTH } from '../src/arcade/games/tall-order/order/tuning';
import { judge } from '../src/arcade/games/tall-order/order/catch';
import { skillLabels } from '../src/learn/engines';

const SEEDS = [1, 2, 3, 39, 777, 4242, 90210, 0xfeedbeef];

/** One played round, with every state and cue along the way. */
type Played = { final: OrderState; states: OrderState[]; cues: OrderCue[]; drops: { n: number; value: number; at: number; fall: number; tag: string; kind: string; left: number; falling: number[] }[] };

/**
 * A careful child on the real engine: it sees what a child sees 0.35 s late, moves its finger no faster than 1 H/s, and
 * goes under the fruit nearest the tray's line. `catches` says whether it tries for the fruit numbered n at all; when it
 * doesn't, it goes the other way, so that fruit is missed into the sand. `helper` switches at `switchAt` seconds.
 */
function play(level: NumberLevel, seed: number, opts: { helper?: boolean; switchAt?: number; catches?: (n: number) => boolean } = {}): Played {
  let s = createOrder(level, seed, opts.helper ?? false);
  let finger = s.tray.x;
  s = orderStep(s, { type: 'down', id: 1, x: finger }, 0);
  const sights: Sight[] = [], states: OrderState[] = [], cues: OrderCue[] = [], drops: Played['drops'] = [], catches = opts.catches ?? (() => true);
  let switched = opts.switchAt === undefined;
  for (let frame = 0; s.phase === 'play'; frame++) {
    if (frame > 60 * 60 * 20) throw new Error(`${level.id} seed ${seed}: the level never finished`);
    if (!switched && s.tick >= opts.switchAt! * TICKS_PER_SECOND) { s = orderStep(s, { type: 'helper', on: !s.helper }, 0); switched = true; }
    sights.push(sightOf(s));
    const seen = lateSight(sights, s), next = [...seen.fruit].filter(f => f.bottom > seen.line).sort((a, b) => a.bottom - b.bottom)[0];
    const n = next ? s.fruit.find(f => f.x === next.x)?.n : undefined;
    const aim = !next ? finger : n !== undefined && !catches(n) ? (next.x > 0 ? -0.12 : 0.12) : next.x;
    finger = reach(finger, aim);
    s = orderStep(s, { type: 'move', id: 1, x: finger }, 0);
    // A frame's ticks one at a time (the engine gives the same round however time is cut), so each drop is seen with the
    // total and the numbers in the air the drawer saw on its own tick.
    for (let t = 0; t < FRAME_TICKS && s.phase === 'play'; t++) {
      const before = s;
      s = orderStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND, cues);
      for (const f of s.fruit) if (!before.fruit.some(g => g.n === f.n)) drops.push({ n: f.n, value: numberOf(s.number!, f.n), at: f.at, fall: f.fall, tag: f.tag, kind: f.kind, left: s.card.need - s.card.got, falling: s.number!.air.filter(a => a.n !== f.n).map(a => a.value) });
    }
    states.push(s);
  }
  return { final: s, states, cues, drops };
}

describe('Number Stand: the issue\'s numbers', () => {
  it('one fruit every 2.0 s, 0.26 H/s or 0.22 H/s with Helper, the 0.22 H tray and the 0.10 H tower catch', () => {
    expect(NUMBER_PACE_SECONDS).toBe(2.0);
    expect(NUMBER_PACE_TICKS).toBe(480);
    expect(NUMBER_FALL).toBe(0.26);
    expect(NUMBER_HELPER_FALL).toBe(0.22);
    expect(HELPER_TRAY_WIDTH).toBe(0.22);
    expect(HELPER_TOWER_REACH).toBe(0.1);
    // In a real round: the first fruit 1.5 s in, then one every 2.0 s exactly, each at the fall Helper gives it as it drops.
    for (const helper of [false, true]) {
      const { drops } = play(numberLevels[2], 3, { helper });
      expect(drops[0].at).toBe(FIRST_DROP_TICKS);
      for (let i = 1; i < drops.length; i++) expect(drops[i].at - drops[i - 1].at).toBe(480);
      expect(new Set(drops.map(d => d.fall))).toEqual(new Set([helper ? 0.22 : 0.26]));
    }
  });

  it('the catch is Helper\'s 0.22 H tray and 0.10 H tower reach while Helper is on, and the usual ones while it is off', () => {
    // The empty tray: half the tray's width plus its slack. The tower: its reach round the top fruit.
    const trayEdge = (w: number) => w / 2 + TRAY_SLACK;
    expect(judge(trayEdge(HELPER_TRAY_WIDTH) - 1e-9, 0, 0, 0, 0, 0, 0, HELPER_TRAY_WIDTH, HELPER_TOWER_REACH)).toBe(true);
    expect(judge(trayEdge(TRAY_WIDTH) + 1e-3, 0, 0, 0, 0, 0, 0, TRAY_WIDTH, TOWER_REACH)).toBe(false);
    expect(judge(0.1 - 1e-9, 0, 0, 0, 0, 0, 3, HELPER_TRAY_WIDTH, HELPER_TOWER_REACH)).toBe(true);
    expect(judge(0.1 - 1e-9, 0, 0, 0, 0, 0, 3, TRAY_WIDTH, TOWER_REACH)).toBe(false);
    // A fruit 0.125 H off the empty tray: caught with Helper on as it lands, missed with it off.
    const caughtWith = (helper: boolean) => {
      let s = createOrder(numberLevels[0], 5, helper);
      while (!s.fruit.length) s = orderStep(s, { type: 'tick' }, 1 / 240);
      const x = s.fruit[0].x, tray = x > 0 ? x - 0.125 : x + 0.125;
      s = { ...s, tray: { x: tray, finger: null, glide: false } };
      // Only the first fruit: the tray stays put until it lands, caught onto the tray or missed into the sand.
      const first = s.fruit[0].n;
      while (s.fruit.some(f => f.n === first)) s = orderStep(s, { type: 'tick' }, 1 / 240);
      return s.height === 1;
    };
    expect(caughtWith(true)).toBe(true);
    expect(caughtWith(false)).toBe(false);
  });

  it('each level\'s range: plain fruit to 10, then numbers 1-5 to 10, then numbers up to 9 to 20, in 5 to 8 targets', () => {
    expect(numberLevels.map(l => [l.id, l.world, l.targets, l.least, l.most, l.top])).toEqual([
      ['learn-1', 'learn', 5, 2, 5, 1],
      ['learn-2', 'learn', 6, 4, 10, 1],
      ['learn-3', 'learn', 6, 3, 7, 5],
      ['learn-4', 'learn', 6, 5, 9, 5],
      ['learn-5', 'learn', 7, 6, 10, 5],
      ['learn-6', 'learn', 6, 8, 14, 9],
      ['learn-7', 'learn', 7, 11, 17, 9],
      ['learn-8', 'learn', 8, 14, 20, 9],
    ]);
    for (const level of numberLevels) {
      expect(level.targets).toBeGreaterThanOrEqual(5);
      expect(level.targets).toBeLessThanOrEqual(8);
      expect(level.most).toBeLessThanOrEqual(level.index <= 5 ? 10 : 20);
    }
    // Every target a seed shows is inside its level's range, and never the same twice in a row.
    for (const level of numberLevels) for (const seed of SEEDS) {
      const targets = play(level, seed).cues.filter(c => c.cue === 'ribbon').map(c => (c as Extract<OrderCue, { cue: 'ribbon' }>).next.need);
      const first = createOrder(level, seed, false).card.need, all = [first, ...targets.slice(0, -1)];
      expect(all).toHaveLength(level.targets);
      for (let i = 0; i < all.length; i++) {
        expect(all[i]).toBeGreaterThanOrEqual(level.least);
        expect(all[i]).toBeLessThanOrEqual(level.most);
        if (i) expect(all[i]).not.toBe(all[i - 1]);
      }
    }
  });
});

/** Every multiset of up to `size` numbers from 1 to `top`, as sorted lists. */
function bags(top: number, size: number): number[][] {
  const out: number[][] = [[]];
  const grow = (from: number, bag: number[]) => {
    if (bag.length === size) return;
    for (let v = from; v <= top; v++) { const next = [...bag, v]; out.push(next); grow(v, next); }
  };
  grow(1, []);
  return out;
}

describe('Number Stand: the drawer', () => {
  it('over every total of every target, with up to three fruit falling: exactly what\'s left when none fits, else any number of the level that fits', () => {
    let checked = 0;
    for (const level of numberLevels) for (let target = level.least; target <= level.most; target++) for (let total = 0; total < target; total++) {
      const left = target - total;
      for (const falling of bags(level.top, 3)) for (const seed of [1, 39]) for (let n = 0; n < 24; n++) {
        const v = drawNumber(level, seed, n, left, falling);
        checked++;
        if (level.top === 1) { expect(v).toBe(1); continue; }
        if (falling.length && falling.every(f => f > left)) expect(v, `${level.id} ${total}/${target} ${falling}`).toBe(left);
        else {
          expect(v).toBeGreaterThanOrEqual(1);
          expect(v, `${level.id} ${total}/${target} ${falling}`).toBeLessThanOrEqual(Math.min(level.top, left));
        }
      }
    }
    expect(checked).toBeGreaterThan(1_000_000);
  });

  it('with nothing falling, every number of the level that fits comes up', () => {
    for (const level of numberLevels.filter(l => l.top > 1)) for (const left of [1, 3, level.top, level.most]) {
      const seen = new Set(Array.from({ length: 400 }, (_, n) => drawNumber(level, 7, n, left, [])));
      expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: Math.min(level.top, left) }, (_, i) => i + 1));
    }
  });

  it('every fruit a real round drops follows the drawer, and numbers on fruit reach 5 in levels 3-5 and 9 in levels 6-8', () => {
    for (const level of numberLevels) {
      let most = 0;
      for (const seed of SEEDS) for (const { drops } of [play(level, seed), play(level, seed, { catches: n => n % 2 === 0 })]) for (const d of drops) {
        most = Math.max(most, d.value);
        if (level.top === 1) expect(d.value).toBe(1);
        else if (d.falling.length && d.falling.every(v => v > d.left)) expect(d.value).toBe(d.left);
        else expect(d.value).toBeLessThanOrEqual(Math.min(level.top, d.left));
      }
      expect(most, level.id).toBe(level.top);
    }
  });
});

/**
 * A way to finish is always coming (spec L169, L237), proved over every state a child can reach. A state is the target,
 * the total and the numbers in the air oldest first (a fall takes 3.65-4.6 s and fruit drop every 2.0 s, so at most
 * three are ever in the air; the model allows any order of drops and landings up to three). A child may catch or miss
 * each fruit; a new target starts with any numbers already in the air. From every reachable state, catching every fruit
 * from then on must make the target: there is no loop of drops and bounces that never adds to the total. Draws are the
 * real drawer's, for two seeds and 32 drop numbers each.
 */
function wayToFinish(level: NumberLevel, draw = drawNumber): { states: number; stuck: string[] } {
  const stuck: string[] = [];
  let states = 0;
  const memo = new Map<string, number[]>();
  const draws = (left: number, air: readonly number[]) => {
    const key = `${left}:${[...air].sort((a, b) => a - b)}`;
    let got = memo.get(key);
    if (!got) {
      const all = new Set<number>();
      for (const seed of [1, 39]) for (let n = 0; n < 32; n++) all.add(draw(level, seed, n, left, air));
      memo.set(key, (got = [...all]));
    }
    return got;
  };
  for (let target = level.least; target <= level.most; target++) {
    // Every state reachable with catches and misses, from every set of up to two numbers already in the air.
    const key = (total: number, air: readonly number[]) => `${total}|${air.join(',')}`;
    const seen = new Map<string, { total: number; air: number[] }>(), todo: { total: number; air: number[] }[] = [];
    const add = (total: number, air: number[]) => { const k = key(total, air); if (total < target && !seen.has(k)) { seen.set(k, { total, air }); todo.push({ total, air }); } };
    for (const air of bags(level.top, 2)) for (const order of orders(air)) add(0, order);
    while (todo.length) {
      const { total, air } = todo.pop()!;
      if (air.length < 3) for (const v of draws(target - total, air)) add(total, [...air, v]);
      if (air.length) {
        const [v, ...rest] = air;
        add(total, rest); // missed, or bounced
        if (total + v <= target) add(total + v, rest);
      }
    }
    states += seen.size;
    // Catching everything from each state: no loop that keeps the total where it is.
    const state = new Map<string, 0 | 1 | 2>();
    const loops = (total: number, air: readonly number[]): boolean => {
      const k = key(total, air), at = state.get(k);
      if (at === 1) return true;
      if (at === 2) return false;
      state.set(k, 1);
      const next: number[][] = [];
      if (air.length < 3) for (const v of draws(target - total, air)) next.push([...air, v]);
      let loop = false;
      for (const a of next) if (loops(total, a)) loop = true;
      if (air.length) {
        const [v, ...rest] = air;
        // A fruit that fits adds to the total: progress. One that doesn't bounces, and the total stays.
        if (total + v > target && loops(total, rest)) loop = true;
      }
      state.set(k, 2);
      return loop;
    };
    for (const { total, air } of seen.values()) if (loops(total, air)) { stuck.push(`${level.id}: ${total}/${target} with ${air.join(',') || 'nothing'} in the air`); break; }
  }
  return { states, stuck };
}
function orders(bag: readonly number[]): number[][] {
  if (bag.length < 2) return [[...bag]];
  return bag[0] === bag[1] ? [[...bag]] : [[...bag], [bag[1], bag[0]]];
}

describe('Number Stand: always a way to finish', () => {
  it('from every reachable total and every set of numbers in the air, in every level, catching from then on makes the target', () => {
    for (const level of numberLevels) {
      const { states, stuck } = wayToFinish(level);
      expect(stuck, level.id).toEqual([]);
      expect(states, level.id).toBeGreaterThan(level.most - level.least);
    }
  }, 120_000);

  it('a drawer that ignores what fits finds a dead end (the planted fault)', () => {
    const careless = (level: Pick<NumberLevel, 'top'>, seed: number, n: number, left: number, falling: readonly number[]) =>
      level.top === 1 ? 1 : falling.length && falling.every(v => v > left) ? left : 1 + Math.floor(((seed * 31 + n * 17) % 97) / 97 * level.top);
    expect(wayToFinish(numberLevels[5], careless).stuck.length).toBeGreaterThan(0);
  });
});

describe('Number Stand: judging, finishing and points', () => {
  it('a fruit is judged as it lands: past the target it bounces off unharmed and the total stays; otherwise it adds its number', () => {
    let bounces = 0, adds = 0;
    for (const level of numberLevels) for (const seed of SEEDS.slice(0, 4)) {
      const { states, cues } = play(level, seed, { catches: n => n % 3 !== 1 });
      for (let i = 1; i < states.length; i++) {
        const a = states[i - 1], b = states[i];
        expect(b.card.got).toBeLessThanOrEqual(b.card.need);
        expect(b.score).toBeGreaterThanOrEqual(a.score);
        if (b.number!.bounced > a.number!.bounced) {
          bounces++;
          expect(b.number!.bounce!.cost).toBe(0);
          expect(b.height).toBe(a.height);
          if (b.card.index === a.card.index) expect(b.card.got).toBe(a.card.got);
          const n = a.fruit.find(f => !b.fruit.some(g => g.n === f.n))!.n;
          expect(a.card.got + numberOf(a.number!, n)).toBeGreaterThan(a.card.need);
        }
        if (b.height > a.height) {
          adds++;
          const n = a.fruit.find(f => !b.fruit.some(g => g.n === f.n))!.n, v = numberOf(a.number!, n);
          expect(numberLanding(a.card, v)).toBe('stack');
          expect(b.number!.added).toBe(v);
          expect(b.card.index === a.card.index ? b.card.got : a.card.need).toBe(a.card.got + v);
        }
      }
      expect(cues.filter(c => c.cue === 'bounce').length).toBe(states[states.length - 1].number!.bounced);
    }
    expect(bounces).toBeGreaterThan(10);
    expect(adds).toBeGreaterThan(100);
  }, 120_000);

  it('a level is its 5 to 8 targets: each made one is tied off with a ribbon; finishing earns all 3 stars and a point for each target', () => {
    for (const level of numberLevels) for (const helper of [false, true]) {
      const { final, cues } = play(level, SEEDS[level.index - 1], { helper });
      expect(final.phase).toBe('end');
      expect(final.orders).toBe(level.targets);
      expect(final.ribbons).toHaveLength(level.targets);
      expect(cues.filter(c => c.cue === 'ribbon')).toHaveLength(level.targets);
      expect(final.score).toBe(level.targets);
      expect(final.fruit).toEqual([]);
      expect(orderResult(final)).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: level.targets, detail: `${level.targets} numbers made · ${final.height} fruit tall`, helped: helper });
    }
  }, 120_000);

  it('nothing ever takes a point away, and the score is always the targets made', () => {
    for (const level of numberLevels) for (const seed of SEEDS.slice(0, 3)) for (const { states } of [play(level, seed), play(level, seed, { catches: n => n % 2 === 1 })]) {
      for (let i = 0; i < states.length; i++) {
        expect(states[i].score).toBe(states[i].orders);
        if (i) expect(states[i].score).toBeGreaterThanOrEqual(states[i - 1].score);
      }
    }
  }, 120_000);
});

describe('Number Stand: skills and Helper', () => {
  it('credits counting out in levels 1-2, adding within 10 in 3-5 and within 20 in 6-8, and only those, each a skill the app defines', () => {
    const labels = skillLabels();
    expect(numberLevels.map(l => numberSkill(l.index))).toEqual(['num.count-out', 'num.count-out', 'num.add-within-10', 'num.add-within-10', 'num.add-within-10', 'num.add-within-20', 'num.add-within-20', 'num.add-within-20']);
    for (const level of numberLevels) {
      const credit = numberCredit(level)!;
      expect(labels[credit.skill], credit.skill).toBeTruthy();
      expect(credit).toEqual({ skill: numberSkill(level.index), config: { enabled: true, subject: 'math', limit: level.index <= 5 ? 10 : 20, operation: 'mixed' } });
    }
    // The skills' own words: counting out an amount, adding small amounts (to 10), adding within twenty.
    expect(labels['num.count-out']).toMatch(/count/i);
    expect(labels['num.add-within-10']).toMatch(/add/i);
    expect(labels['num.add-within-20']).toMatch(/twenty|20/i);
    // Counting levels drop plain fruit, worth 1; adding to 10 never goes past 10; adding to 20 goes past 10.
    expect(numberLevels.filter(l => l.index <= 2).every(l => l.top === 1 && l.most <= 10)).toBe(true);
    expect(numberLevels.filter(l => l.index >= 3 && l.index <= 5).every(l => l.top > 1 && l.most <= 10)).toBe(true);
    expect(numberLevels.filter(l => l.index >= 6).every(l => l.most > 10 && l.most <= 20)).toBe(true);
    // No credit for any other world's level.
    for (const world of ['w1', 'w2', 'w6'] as const) expect(numberCredit({ world, index: 1 })).toBeNull();
    expect(new Set(numberLevels.map(l => numberCredit(l)!.skill))).toEqual(new Set(['num.count-out', 'num.add-within-10', 'num.add-within-20']));
  });

  it('a round counts as helped when Helper was on at any moment, and only then', () => {
    const level = numberLevels[3];
    expect(orderResult(play(level, 1).final)!.helped).toBe(false);
    expect(orderResult(play(level, 1, { helper: true }).final)!.helped).toBe(true);
    expect(orderResult(play(level, 1, { switchAt: 6 }).final)!.helped).toBe(true);
    expect(orderResult(play(level, 1, { helper: true, switchAt: 6 }).final)!.helped).toBe(true);
  }, 60_000);
});

describe('Number Stand: nothing else', () => {
  it('no unneeded fruit, pairs, breeze or patterns: one needed fruit at a time, straight down, of the card\'s kind', () => {
    for (const level of numberLevels) for (const seed of SEEDS.slice(0, 3)) {
      const { states, drops } = play(level, seed, { helper: seed % 2 === 0 });
      for (const d of drops) {
        expect(d.tag).toBe('needed');
        expect(NUMBER_KINDS).toContain(d.kind);
      }
      for (let i = 1; i < drops.length; i++) expect(drops[i].at - drops[i - 1].at).toBe(NUMBER_PACE_TICKS);
      for (const s of states) {
        expect(s.free).toBeNull();
        expect(s.plan).toBeNull();
        expect(s.outcomes).toEqual([]);
        for (const f of s.fruit) expect(Math.abs(f.x)).toBeLessThanOrEqual(LANDING_RANGE);
      }
    }
  }, 120_000);
});

describe('Number Stand: the bot and every state', () => {
  it('the bot finishes every level on every seed, Helper off, on and switched, and every state it reaches validates', () => {
    for (const level of numberLevels) for (const seed of SEEDS) for (const opts of [{}, { helper: true }, { switchAt: 9 }]) {
      const { final, states } = play(level, seed, opts);
      expect(final.phase, `${level.id} ${seed}`).toBe('end');
      expect(orderResult(final)!.stars).toBe(3);
      for (let i = 0; i < states.length; i += 7) expect(validateOrder(states[i]), `${level.id} ${seed} tick ${states[i].tick}`).toBe(true);
      expect(validateOrder(final)).toBe(true);
    }
  }, 300_000);

  it('a child who misses every other fruit, or two in every three, still finishes, and nothing is lost by waiting', () => {
    for (const level of numberLevels) for (const catches of [(n: number) => n % 2 === 0, (n: number) => n % 3 === 0]) {
      const { final } = play(level, 39, { catches });
      expect(final.phase).toBe('end');
      expect(final.missed).toBeGreaterThan(0);
      expect(final.score).toBe(level.targets);
    }
    // Waiting 20 s before catching anything (Journey 3): the fruit miss into the sand, and the level still ends with 3 stars.
    const level = numberLevels[5], waited = play(level, 2, { catches: n => n >= 9 });
    expect(waited.final.missed).toBeGreaterThanOrEqual(9);
    expect(orderResult(waited.final)!.stars).toBe(3);
  }, 120_000);

  it('validate refuses what no round reaches', () => {
    const { states } = play(numberLevels[6], 3);
    const s = states.find(x => x.fruit.length >= 2 && x.card.got > 0 && x.number!.bounced > 0)!;
    expect(validateOrder(s)).toBe(true);
    const bad: Partial<OrderState>[] = [
      { score: s.score + 1 },
      { card: { ...s.card, got: s.card.need + 1 } },
      { card: { ...s.card, need: s.card.need + 1 } },
      { fruit: s.fruit.map((f, i) => (i ? f : { ...f, fall: 0.32 })) },
      { fruit: s.fruit.map((f, i) => (i ? f : { ...f, tag: 'unneeded' as const })) },
      { number: { ...s.number!, air: s.number!.air.map((a, i) => (i ? a : { ...a, value: 10 })) } },
      { number: { ...s.number!, bounce: { ...s.number!.bounce!, cost: 2 } } },
      { number: { ...s.number!, gone: 1 } },
      { number: null },
      { free: { } as never },
      { level: 'learn-9' as never },
    ];
    for (const change of bad) expect(validateOrder({ ...s, ...change }), JSON.stringify(Object.keys(change))).toBe(false);
    expect(numberLevel('learn-9')).toBeUndefined();
  }, 60_000);
});
