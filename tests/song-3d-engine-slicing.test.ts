/**
 * The 3D Shell Song engine is the same however time is sliced (SS1.03; spec: Testing Decisions,
 * "Main seam: the pure engine"), and every state it reaches passes `validSong3DState` (lead note on
 * #602).
 *
 * Seeded scripts of touches, buttons and waits are drawn against the engine: on the child's turn
 * mostly the right shell, with holds, second fingers, double contacts, two-touch events, slides,
 * cancels, Replay, "In parts", Finish and the odd wrong tap; outside it, stray touches. Each script is
 * then played again with its waits cut differently: as one step, into 1 ms steps, into random cuts,
 * and cut exactly at every moment something happened and 1 ms either side. The states after every
 * input and the full event lists must match, and every round record reached, in every run, must pass
 * the validator. Every level and Free Play is covered, with Helper off and on.
 */
import { describe, expect, it } from 'vitest';
import { createSong3DEngine, song3DCanOpenParts, song3DReduce, type Song3DEngine, type Song3DEvent, type Song3DInput } from '../src/arcade/games/shell-song/song/engine';
import { song3DLevels, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { validSong3DState, type Song3DState } from '../src/arcade/games/shell-song/song/state';
import { nextRandom } from '../src/arcade/types';
import type { Song3DRules } from '../src/arcade/games/shell-song/song/generator';
import { untilNext } from './helpers/song-3d-drive';

type Entry = { readonly wait: number; readonly input: Song3DInput | null };
type Case = { readonly name: string; readonly rules: Song3DRules; readonly seed: number; readonly helper: boolean; readonly listenOnly: boolean };

/** A seeded stream of numbers in [0, 1). */
function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    let r: number;
    [s, r] = nextRandom(s);
    return r;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] };
}

/** Waits that land on the engine's own lengths, and either side of them. */
const EDGES = [0, 1, 29, 30, 31, 79, 80, 81, 119, 120, 121, 179, 180, 181, 499, 500, 501, 999, 1000, 1001, 1499, 1500, 1501, 2399, 2400, 2401, 2999, 3000, 3001, 9999, 10000, 10001];

/** Draws a script against the engine, stepping each wait in one step. */
function draw(c: Case, salt: number, budget: number): Entry[] {
  const r = rng(c.seed ^ Math.imul(salt + 1, 0x9e3779b1)), entries: Entry[] = [];
  let e = createSong3DEngine(c.rules, c.seed, { helper: c.helper, listenOnly: c.listenOnly }), id = 1, songs = 0, afterSlip = 0;
  const apply = (wait: number, input: Song3DInput | null) => {
    entries.push({ wait, input });
    if (wait) e = song3DReduce(e, { type: 'step', ms: wait }).engine;
    if (input) {
      const before = e.round.song;
      e = song3DReduce(e, input).engine;
      if (e.round.song !== before) songs++;
    }
  };
  const shells = c.rules.shells, someShell = () => r.int(shells), otherThan = (s: number) => (s + 1 + r.int(shells - 1)) % shells;
  while (entries.length < budget && e.stage.kind !== 'ended') {
    if (e.stage.kind === 'slip' && ++afterSlip > 12) break;
    // Lift or cancel a finger now and then, whatever the stage.
    if (e.touches.length && r.next() < 0.45) {
      const t = r.pick(e.touches);
      apply(r.pick([0, r.int(60), r.pick(EDGES)]), { type: r.next() < 0.15 ? 'cancel' : 'up', ids: [t.id] });
      continue;
    }
    if (e.stage.kind !== 'turn') {
      const left = untilNext(e), roll = r.next();
      // A stray touch. Outside the slipping half it lands before the stage hands over, so it never reaches the turn.
      if (roll < 0.2) apply(salt % 2 === 1 || left === null ? r.int(400) : Math.min(r.int(400), Math.max(0, left - 1)), { type: 'down', touches: [{ id: id++, shell: someShell() }] });
      else if (roll < 0.25) apply(r.int(200), { type: r.pick(['replay', 'parts-open', 'parts-next', 'parts-play'] as const) });
      // Free Play's Finish also lands outside the turn, where it is allowed except while "In parts" is open.
      else if (c.rules.mode === 'free' && songs >= 10 && roll < 0.27) apply(r.int(300), { type: 'finish' });
      else if (e.stage.kind === 'parts' && roll < 0.55) apply(r.pick([0, 200, left ?? 0]), { type: r.pick(['parts-play', 'parts-next', 'parts-next', 'parts-close'] as const) });
      else if (left !== null && roll < 0.8) apply(Math.max(0, left + r.pick([-1, 0, 0, 0, 1])), null);
      else apply(r.pick([r.pick(EDGES), r.int(1500)]), null);
      continue;
    }
    const expected = e.round.pattern[e.round.cursor], roll = r.next();
    // Free Play may play one shell twice in a row: every finger still on it must lift before the shell counts again.
    const slipping = salt % 2 === 1;
    if (e.touches.some(t => t.shell === expected) && (!slipping || roll < 0.8)) {
      apply(r.int(300), { type: 'up', ids: e.touches.filter(t => t.shell === expected).map(t => t.id) });
      continue;
    }
    if (c.rules.mode === 'free' && songs >= 10 && roll < 0.02) apply(r.int(500), { type: 'finish' });
    else if (roll < 0.05) apply(r.int(2000), { type: 'replay' });
    else if (roll < 0.1 && song3DCanOpenParts(e)) apply(r.int(500), { type: 'parts-open' });
    // Half the scripts tap a wrong shell now and then, which parks the round at the slip seam.
    else if (roll < 0.11 && slipping && songs >= 1) apply(r.int(300), { type: 'down', touches: [{ id: id++, shell: otherThan(expected) }] });
    else if (roll < 0.18) {
      // A double contact: the right shell, then another within 30 ms (up to 40 ms, a wrong tap, in the slipping half).
      // Outside the slipping half the first touch comes more than 30 ms after the last that counted, so it counts.
      apply((slipping ? 0 : 31) + r.int(200), { type: 'down', touches: [{ id: id++, shell: expected }] });
      apply(r.int(slipping ? 41 : 31), { type: 'down', touches: [{ id: id++, shell: otherThan(expected) }] });
    } else if (roll < 0.22) apply(r.int(200), { type: 'down', touches: [{ id: id++, shell: expected }, { id: id++, shell: someShell() }] });
    else if (roll < 0.26 && e.touches.length) apply(r.pick([r.int(300), 1499, 1500, 1700]), { type: 'down', touches: [{ id: id++, shell: e.touches[0].shell }] });
    else if (roll < 0.29 && e.touches.length) apply(r.int(100), { type: 'move', touches: [{ id: e.touches[0].id, shell: someShell() }] });
    else if (roll < 0.31) apply(r.pick([10_000, 9_999, 12_000]), null);
    else apply(r.pick([r.int(60), r.int(400), r.pick(EDGES), 30, 31]), { type: 'down', touches: [{ id: id++, shell: expected }] });
  }
  return entries;
}

type Slicer = (now: number, wait: number) => number[];
const whole: Slicer = (_, wait) => (wait ? [wait] : []);
const milliseconds: Slicer = (_, wait) => Array<number>(wait).fill(1);
function randomCuts(seed: number): Slicer {
  const r = rng(seed);
  return (_, wait) => {
    const cuts: number[] = [];
    for (let left = wait; left > 0;) {
      const n = r.next() < 0.1 ? 0 : Math.min(left, 1 + r.int(r.next() < 0.5 ? 40 : 900));
      cuts.push(n);
      left -= n;
    }
    return cuts;
  };
}
/** Cuts exactly at each of these moments and 1 ms either side. */
function atMoments(moments: Iterable<number>): Slicer {
  const marks = [...new Set([...moments].flatMap(t => [t - 1, t, t + 1]))].sort((a, b) => a - b);
  return (now, wait) => {
    const cuts: number[] = [];
    let at = now;
    for (const m of marks)
      if (m > at && m < now + wait) {
        cuts.push(m - at);
        at = m;
      }
    if (now + wait > at) cuts.push(now + wait - at);
    return cuts;
  };
}

/** Inputs that took effect, by type. */
type Used = Partial<Record<Song3DInput['type'], number>>;
type Played = { readonly states: string[]; readonly events: Song3DEvent[]; readonly invalid: string[]; readonly checked: number; readonly longest: number; readonly used: Used };

/** Plays a script with its waits cut by `slice`, checking every round record reached. */
function play(c: Case, entries: readonly Entry[], slice: Slicer): Played {
  let e = createSong3DEngine(c.rules, c.seed, { helper: c.helper, listenOnly: c.listenOnly });
  const states: string[] = [], events: Song3DEvent[] = [], invalid: string[] = [], seen = new WeakSet<Song3DState>();
  let checked = 0, longest = 0;
  const used: Used = {};
  const check = (x: Song3DEngine) => {
    if (seen.has(x.round)) return;
    seen.add(x.round);
    checked++;
    if (!validSong3DState(x.round)) invalid.push(`${c.name} at ${x.now} ms: ${JSON.stringify(x.round)}`);
  };
  const reduce = (input: Song3DInput) => {
    const before = e.round, r = song3DReduce(e, input);
    if (r.engine !== e) used[input.type] = (used[input.type] ?? 0) + 1;
    e = r.engine;
    events.push(...r.events);
    check(e);
    longest = Math.max(longest, e.round.pattern.length);
    // Only a finished song moves the score, by 10 a tap, with its wave (or, on a level's last song, the win sweep's ending
    // that replaces the wave, SS1.04); only Replay or closing "In parts" counts a Replay, once.
    const finished = r.events.some(ev => ev.kind === 'wave' || (ev.kind === 'ending' && ev.phase === 'cleared'));
    if (e.round.score !== before.score && !(finished && e.round.score === before.score + 10 * before.pattern.length)) invalid.push(`${c.name}: score moved by ${input.type} at ${e.now}`);
    if (e.round.replays !== before.replays && !((input.type === 'replay' || input.type === 'parts-close') && e.round.replays === before.replays + 1)) invalid.push(`${c.name}: replays moved by ${input.type} at ${e.now}`);
  };
  check(e);
  for (const { wait, input } of entries) {
    for (const ms of slice(e.now, wait)) reduce({ type: 'step', ms });
    if (input) reduce(input);
    states.push(JSON.stringify(e));
  }
  return { states, events, invalid, checked, longest, used };
}

/** What every event list must keep: time never runs back, and a note only starts once the last one is over or cut. */
function eventRules(events: readonly Song3DEvent[]): string[] {
  const bad: string[] = [];
  let last = 0, live: { fade: number | null; dark: number | null } | null = null;
  events.forEach((ev, i) => {
    if (ev.at < last) bad.push(`event ${i} runs back in time`);
    last = ev.at;
    if (ev.kind === 'onset') {
      const over = !live || (live.fade !== null && live.dark !== null && live.fade + 80 <= ev.at && live.dark <= ev.at);
      const cut = events[i - 1]?.kind === 'cut' && events[i - 1].at === ev.at;
      if (!over && !cut) bad.push(`event ${i}: two notes at once at ${ev.at}`);
      live = { fade: null, dark: null };
    } else if (ev.kind === 'fade' && live) live.fade = ev.at;
    else if (ev.kind === 'dark' && live) live.dark = ev.at;
    else if (ev.kind === 'cut') live = null;
  });
  return bad;
}

/** Every level but Sound a Word's, and Free Play, Helper off and on, a listen-only dare now and then. */
const CASES: Case[] = [...song3DLevels.filter(l => l.kind !== 'word'), 'endless' as const].flatMap((level, i) =>
  [false, true].flatMap(helper =>
    // Free Play gets four seeds, so its Finish is reached however the slipping half goes.
    (level === 'endless' ? [0x5eed + i, Math.imul(i + 7, 2654435761) >>> 0, 0xf1ee, 0xc0ffee] : [0x5eed + i, Math.imul(i + 7, 2654435761) >>> 0]).map((seed, k): Case => ({
      name: `${level === 'endless' ? 'endless' : level.id} Helper ${helper} seed ${seed}`, rules: song3DRules(level), seed, helper, listenOnly: (i + k) % 5 === 0,
    })),
  ),
);

describe('the same inputs give the same round, however time is sliced', () => {
  it('every level and Free Play, Helper off and on: one step, random cuts, and cuts on every moment that mattered', () => {
    const mismatched: string[] = [], invalid: string[] = [], broken: string[] = [], unfinished: string[] = [];
    let checked = 0, endings = 0, slips = 0, freeLongest = 0;
    // Real use, counted from what took effect: "In parts" opened, a part played while open, and closed; Free Play's Finish.
    const real = { partsOpen: 0, partsPlay: 0, partsClose: 0, finish: 0 };
    CASES.forEach((c, n) => {
      const entries = draw(c, n, c.rules.mode === 'free' ? 600 : 500), one = play(c, entries, whole);
      const moments = one.events.map(ev => ev.at);
      for (const [how, slice] of [['random cuts', randomCuts(c.seed + n)], ['cuts on every moment', atMoments(moments)]] as const) {
        const other = play(c, entries, slice);
        const at = one.states.findIndex((s, i) => s !== other.states[i]);
        if (at >= 0 || JSON.stringify(other.events) !== JSON.stringify(one.events)) mismatched.push(`${c.name}, ${how}, first at input ${at}`);
        invalid.push(...other.invalid);
        checked += other.checked;
      }
      invalid.push(...one.invalid);
      broken.push(...eventRules(one.events).map(b => `${c.name}: ${b}`));
      checked += one.checked;
      endings += Number(one.events.some(ev => ev.kind === 'end'));
      if (c.rules.mode === 'level' && !one.events.some(ev => ev.kind === 'end' || ev.kind === 'slip')) unfinished.push(`${c.name} (salt ${n})`);
      slips += Number(one.events.some(ev => ev.kind === 'slip'));
      real.partsOpen += one.used['parts-open'] ?? 0;
      real.partsPlay += one.used['parts-play'] ?? 0;
      real.partsClose += one.used['parts-close'] ?? 0;
      real.finish += one.events.filter(ev => ev.kind === 'end' && ev.phase === 'stopped').length;
      if (c.rules.mode === 'free') freeLongest = Math.max(freeLongest, one.longest);
    });
    expect(mismatched).toEqual([]);
    expect(invalid).toEqual([]);
    expect(broken).toEqual([]);
    // The scripts reach far: every level round that meets no wrong tap is played to its end, Free Play's
    // Finish is reached, and the slip seam and "In parts" are both exercised.
    expect(unfinished).toEqual([]);
    expect(endings).toBeGreaterThan(CASES.length / 2);
    expect(slips).toBeGreaterThan(10);
    expect(real.partsOpen).toBeGreaterThan(0);
    expect(real.partsPlay).toBeGreaterThan(0);
    expect(real.partsClose).toBeGreaterThan(0);
    expect(real.finish).toBeGreaterThan(0);
    expect(checked).toBeGreaterThan(CASES.length * 20);
    // Free Play reaches its 440 ms pace, from 10 notes.
    expect(freeLongest).toBeGreaterThanOrEqual(10);
  });

  it('1 ms steps against one step, for World 1, World 5, World 6 and Free Play, Helper off and on', () => {
    // The first seed of each, Helper off and on.
    const picked = CASES.filter(c => /^(w1-1|w5-8|w6-8|endless) /.test(c.name)).filter((c, i, all) => all.findIndex(x => x.name.split(' seed ')[0] === c.name.split(' seed ')[0]) === i);
    expect(picked.length).toBe(8);
    for (const c of picked) {
      const entries = draw(c, 99, 120), one = play(c, entries, whole), fine = play(c, entries, milliseconds);
      expect(fine.states, c.name).toEqual(one.states);
      expect(fine.events, c.name).toEqual(one.events);
      expect([...one.invalid, ...fine.invalid], c.name).toEqual([]);
    }
  });

  it('the spec\'s boundaries, landed on exactly: the 2.4 s opening, the 1.0 s rest, the 3 s fallback, 180 ms, 1.5 s, and the 80/120 ms release', () => {
    const c = CASES.find(x => x.name.startsWith('w6-8 Helper false'))!, e = createSong3DEngine(c.rules, c.seed);
    const p = e.round.pattern, n = p.length, stepMs = 600, turn = 2400 + n * stepMs;
    // Song 1 (2 notes): one quick tap (the 180 ms minimum), then a last tap held past the 1.5 s sustain and the 3 s fallback.
    const entries: Entry[] = [
      { wait: turn, input: { type: 'down', touches: [{ id: 1, shell: p[0] }] } },
      { wait: 10, input: { type: 'up', ids: [1] } },
      { wait: 170, input: null },
      { wait: 200, input: { type: 'down', touches: [{ id: 2, shell: p[1] }] } },
      { wait: 3000, input: null },
      { wait: 100, input: { type: 'up', ids: [2] } },
      // The rest ran from the 3 s fallback; song 2 plays from its end, and a touch lands on the turn's first moment.
      { wait: 900 + 3 * stepMs, input: { type: 'down', touches: [{ id: 3, shell: 0 }] } },
    ];
    const one = play(c, entries, whole);
    const moments = [2400, turn, turn + 180, turn + 300, turn + 380 + 1500, turn + 380 + 1620, turn + 380 + 3000, turn + 380 + 4000];
    for (const t of moments) expect(one.events.some(ev => ev.at === t), `something happens at ${t}`).toBe(true);
    for (const slice of [milliseconds, atMoments(moments), randomCuts(7)]) {
      const other = play(c, entries, slice);
      expect(other.states).toEqual(one.states);
      expect(other.events).toEqual(one.events);
      expect(other.invalid).toEqual([]);
    }
    expect(one.invalid).toEqual([]);
  });
});
