/**
 * The pure 3D Shell Song engine, part 2 (SS1.04): Helper switched mid-round from the Pause sheet,
 * Pause, and turning the screen, each case named (spec: "Helper", "Pausing, leaving and turning";
 * Testing Decisions 9, 10 and 11). The seeded property tests for Pause and turning are in
 * tests/song-3d-rules-property.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { createSong3DEngine, song3DGuided, song3DIdle, song3DReduce, song3DResult, type Song3DEngine, type Song3DEvent, type Song3DInput } from '../src/arcade/games/shell-song/song/engine';
import { song3DSong } from '../src/arcade/games/shell-song/song/generator';
import { song3DLevel, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { validSong3DState } from '../src/arcade/games/shell-song/song/state';
import { down, playSong, run, step, toTurn, up } from './helpers/song-3d-drive';

const W1 = song3DRules(song3DLevel('w1-1'));
const W5 = song3DRules(song3DLevel('w5-8'));
const W6 = song3DRules(song3DLevel('w6-8'));
const W61 = song3DRules(song3DLevel('w6-1'));
const FREE = song3DRules('endless');
const SEED = 4242;
const PAUSE: Song3DInput = { type: 'pause' }, RESUME: Song3DInput = { type: 'resume' }, ROTATE: Song3DInput = { type: 'rotate' };
const helperTo = (on: boolean): Song3DInput => ({ type: 'helper', on });

const of = <K extends Song3DEvent['kind']>(events: readonly Song3DEvent[], kind: K) => events.filter((e): e is Extract<Song3DEvent, { kind: K }> => e.kind === kind);
const wrongFor = (e: Song3DEngine) => (e.round.pattern[e.round.cursor] + 1) % e.round.rules.shells;
let ids = 1;
const slipNow = (e: Song3DEngine) => run(e, [down([ids++, wrongFor(e)])]).engine;
function right(e: Song3DEngine, n: number): Song3DEngine {
  let x = e;
  for (let i = 0; i < n; i++) {
    const id = ids++;
    x = run(x, [down([id, x.round.pattern[x.round.cursor]]), step(60), up(id), step(60)]).engine;
  }
  return x;
}
/** Plays the song through and lifts the last finger: the rest before the next song, or the ending. */
function finishSong(e: Song3DEngine, events: Song3DEvent[] = []): Song3DEngine {
  const x = playSong(e, events, ids);
  ids += 100;
  const r = run(x, [up(...x.touches.map(t => t.id))]);
  events.push(...r.events);
  return r.engine;
}
const lengths = (e: Song3DEngine, songs: number) => {
  const seen: number[] = [];
  let x = e;
  for (let k = 0; k < songs; k++) {
    x = toTurn(x);
    seen.push(x.round.pattern.length);
    x = finishSong(x);
  }
  return seen;
};
/** Onset times of Mina's notes, as steps between them. */
const steps = (events: readonly Song3DEvent[]) => {
  const at = of(events, 'onset').filter(o => o.by === 'song').map(o => o.at);
  return at.slice(1).map((t, i) => t - at[i]);
};

describe('Helper switched mid-round, from the Pause sheet', () => {
  it('is refused unless Pause is open, and once the round is over', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED));
    expect(song3DReduce(turn, helperTo(true)).engine).toBe(turn);
    const paused = run(turn, [PAUSE]).engine;
    expect(song3DReduce(paused, helperTo(false)).engine).toBe(paused);
    let done = finishSong(toTurn(finishSong(turn)));
    expect(done.round.phase).toBe('cleared');
    done = run(done, [PAUSE]).engine;
    expect(song3DReduce(done, helperTo(true)).engine).toBe(done);
  });

  it('slips stay counted and helped latches true, switched on or off, in a world and in Free Play', () => {
    for (const rules of [W1, FREE]) {
      const slipped = toTurn(slipNow(toTurn(createSong3DEngine(rules, SEED))));
      const on = run(slipped, [PAUSE, helperTo(true)]).engine;
      expect(on.round).toMatchObject({ slips: 1, helped: true, helper: true });
      const off = run(on, [helperTo(false), RESUME]).engine;
      expect(off.round).toMatchObject({ slips: 1, helped: true, helper: false });
      expect(validSong3DState(on.round) && validSong3DState(off.round)).toBe(true);
    }
  });

  it('resuming from Pause mid-playback restarts the song after the 1.0 s rest at the new step', () => {
    const e = createSong3DEngine(W1, SEED), playing = run(e, [step(2500)]).engine;
    const r = run(playing, [PAUSE, helperTo(true), RESUME, step(1000 + 2 * 720)]);
    expect(of(r.events, 'stop')).toEqual([{ kind: 'stop', at: 2500, shell: e.round.pattern[0] }]);
    expect(of(r.events, 'rest')).toEqual([{ kind: 'rest', at: 2500, ms: 1000 }]);
    expect(of(r.events, 'onset').map(o => [o.at, o.dot])).toEqual([[3500, 0], [4220, 1]]);
    expect(of(r.events, 'turn')).toEqual([{ kind: 'turn', at: 3500 + 2 * 720 }]);
    // The song that was playing keeps its length; Helper's shorter songs start with the next one.
    expect(r.engine.round).toMatchObject({ pattern: e.round.pattern, replays: 0, shortFrom: 1 });
  });

  it('on the child\'s turn the place is kept, and the next playback uses the new step', () => {
    const turn = right(toTurn(createSong3DEngine(W6, SEED)), 1), paused = run(turn, [PAUSE, helperTo(true), RESUME]).engine;
    expect(paused.stage.kind).toBe('turn');
    expect(paused.round.cursor).toBe(1);
    const events: Song3DEvent[] = [];
    toTurn(run(paused, [{ type: 'replay' }]).engine, events);
    expect(steps(events)).toEqual([720]);
  });

  it('turning Helper on shortens the next song by one note: the same length as now in a growing world, never below 2', () => {
    // Mid-turn of W6-8's second song (3 notes): the third song is 3 notes, not 4, and its notes are the full song's first three.
    const midTurn = right(toTurn(finishSong(toTurn(createSong3DEngine(W6, SEED)))), 1);
    expect(midTurn.round.pattern.length).toBe(3);
    const on = run(midTurn, [PAUSE, helperTo(true), RESUME]).engine;
    expect(on.round.shortFrom).toBe(2);
    const full = song3DSong(W6, on.round.seed, 2, false);
    const next = toTurn(finishSong(on));
    expect(next.round.pattern).toEqual(full.slice(0, 3));
    // In the rest before a song that hasn't played yet, that song is the next one: it is shortened.
    const resting = finishSong(toTurn(finishSong(toTurn(createSong3DEngine(W6, SEED)))));
    expect(resting.stage).toMatchObject({ kind: 'rest', why: 'rest' });
    expect(resting.round.pattern.length).toBe(4);
    const shortened = run(resting, [PAUSE, helperTo(true), RESUME]).engine;
    expect(shortened.round).toMatchObject({ song: 2, shortFrom: 2 });
    expect(shortened.round.pattern).toEqual(resting.round.pattern.slice(0, 3));
    expect(validSong3DState(shortened.round)).toBe(true);
    // In the opening a 2-note first song can't be shorter.
    const opening = run(createSong3DEngine(W6, SEED), [step(100), PAUSE, helperTo(true), RESUME]).engine;
    expect(opening.round).toMatchObject({ shortFrom: 0, pattern: createSong3DEngine(W6, SEED).round.pattern });
    expect(lengths(opening, 5)).toEqual([2, 2, 3, 4, 5]);
  });

  it('in W6-1\'s opening Helper on shortens the 3-note first song to 2, a prefix of it', () => {
    const e = createSong3DEngine(W61, SEED), full = e.round.pattern;
    expect(full.length).toBe(3);
    const on = run(e, [step(100), PAUSE, helperTo(true), RESUME]).engine;
    expect(on.round).toMatchObject({ shortFrom: 0, song: 0, pattern: full.slice(0, 2) });
    expect(validSong3DState(on.round)).toBe(true);
    expect(lengths(on, 4)).toEqual([2, 3, 4, 5]);
  });

  it('turning Helper off keeps Helper\'s lengths to the end of the round, so a song never jumps by two', () => {
    let e = right(toTurn(finishSong(toTurn(createSong3DEngine(W6, SEED)))), 1);
    e = run(e, [PAUSE, helperTo(true), RESUME]).engine;
    e = finishSong(e);
    e = run(e, [PAUSE, helperTo(false), RESUME]).engine;
    expect(e.round).toMatchObject({ helper: false, shortFrom: 2 });
    const seen = [2, 3, ...lengths(e, 3)];
    expect(seen).toEqual([2, 3, 3, 4, 5]);
    seen.slice(1).forEach((n, i) => expect(n - seen[i]).toBeLessThanOrEqual(1));
  });

  it('in Free Play turning Helper on adds 2 hearts', () => {
    const e = toTurn(slipNow(toTurn(createSong3DEngine(FREE, SEED))));
    expect(e.round.lives).toMatchObject({ hearts: 2, maxHearts: 3 });
    const on = run(e, [PAUSE, helperTo(true)]).engine;
    expect(on.round.lives).toMatchObject({ hearts: 4, maxHearts: 5, hit: 1 });
    expect(validSong3DState(on.round)).toBe(true);
  });

  it('in Free Play turning Helper off with fewer than 3 slips spent keeps the round going on 3 hearts less those spent', () => {
    const e = toTurn(slipNow(toTurn(slipNow(toTurn(createSong3DEngine(FREE, SEED, { helper: true }))))));
    const off = run(e, [PAUSE, helperTo(false), RESUME]).engine;
    expect(off.round).toMatchObject({ phase: 'repeat', lives: { hearts: 1, maxHearts: 3, hit: 2 } });
    expect(off.stage.kind).toBe('turn');
  });

  it('in Free Play turning Helper off with 3 or more slips spent marks the round over while Pause is open, and the 1.2 s ending plays only after Pause closes', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED, { helper: true }));
    e = toTurn(finishSong(e));
    for (let i = 0; i < 3; i++) e = toTurn(slipNow(e));
    const score = e.round.score;
    const off = run(e, [PAUSE, helperTo(false)]);
    expect(off.engine.round).toMatchObject({ phase: 'over', score, lives: { hearts: 0, maxHearts: 3 } });
    expect(validSong3DState(off.engine.round)).toBe(true);
    expect(song3DResult(off.engine)).toMatchObject({ outcome: 'game-over', score, stars: 0, helped: true });
    // Never under a sheet: nothing plays and nothing ends while Pause stays open, however long.
    const waiting = run(off.engine, [step(60_000), ROTATE, step(5000)]);
    expect(waiting.events).toEqual([]);
    expect(waiting.engine.stage).toEqual({ kind: 'ending', phase: 'over', until: null });
    const t = waiting.engine.now, closed = run(waiting.engine, [RESUME, step(1199)]);
    expect(closed.events).toEqual([{ kind: 'ending', at: t, phase: 'over', ms: 1200 }]);
    expect(run(closed.engine, [step(1)]).events).toEqual([{ kind: 'end', at: t + 1200, phase: 'over' }]);
  });

  it('in a world turning Helper off never ends the round, whatever the slips', () => {
    let e = toTurn(createSong3DEngine(W61, SEED, { helper: true }));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    e = finishSong(e);
    e = toTurn(slipNow(toTurn(e)));
    const off = run(e, [PAUSE, helperTo(false), RESUME]).engine;
    expect(off.round).toMatchObject({ phase: 'repeat', slips: 3, helper: false, lives: null });
    expect(off.stage.kind).toBe('turn');
  });

  it('the guide stays on through a Helper switch, and the right shell\'s look after a slip follows Helper', () => {
    let e = toTurn(createSong3DEngine(W61, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    const on = run(e, [PAUSE, helperTo(true), RESUME]).engine;
    expect(on.guide).toBe(true);
    expect(song3DGuided(on)).toBe(on.round.pattern[0]);
    // A slip on the next song shows the right shell 1.5 s.
    const next = slipNow(toTurn(finishSong(on))), r = run(next, [step(2580)]);
    const shown = of(r.events, 'onset')[0], gone = of(r.events, 'fade')[1];
    expect(gone.at - shown.at).toBe(1500);
  });
});

describe('Pause', () => {
  it('stops a held note at once with no fade, and freezes every timer: an hour paused changes nothing', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), a = turn.round.pattern[0];
    const held = run(turn, [down([1, a]), step(100)]).engine;
    const r = run(held, [PAUSE, step(3_600_000), up(1), down([2, a])]);
    expect(r.events).toEqual([{ kind: 'stop', at: held.now, shell: a }]);
    expect(r.engine.now).toBe(held.now);
    expect(r.engine.note).toBeNull();
    // The fingers are forgotten: the sheet covers the shells.
    expect(run(held, [PAUSE]).engine.touches).toEqual([]);
    expect(r.engine.round).toBe(held.round);
    for (const input of [{ type: 'replay' }, { type: 'parts-open' }, { type: 'finish' }, down([3, 0])] as Song3DInput[]) expect(song3DReduce(r.engine, input).engine).toBe(r.engine);
  });

  it('mid-playback: on resume the song starts again after the 1.0 s rest, which isn\'t a Replay', () => {
    const e = createSong3DEngine(W6, SEED), r = run(e, [step(2700), PAUSE, step(9000), RESUME, step(1000)]);
    expect(of(r.events, 'onset').map(o => [o.at, o.dot])).toEqual([[2400, 0], [3700, 0]]);
    expect(r.engine.round.replays).toBe(0);
    expect(r.engine.stage).toMatchObject({ kind: 'play' });
  });

  it('a turn is not idle while Pause is open, and is idle again on resume', () => {
    // The idle glow shows after the turn has been quiet for a while; an hour is more than enough.
    const turn = run(toTurn(createSong3DEngine(W1, SEED)), [step(3_600_000)]).engine;
    expect(song3DIdle(turn)).toBe(true);
    const paused = run(turn, [PAUSE]).engine;
    expect(song3DIdle(paused)).toBe(false);
    expect(song3DIdle(run(paused, [RESUME]).engine)).toBe(true);
  });

  it('mid-guide, a turn the moment a resumed rest begins still takes the slower step, and sends no second rest', () => {
    let e = toTurn(createSong3DEngine(W61, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    expect(e.guide).toBe(true);
    // Pause and resume during a guided Replay's playback: the song starts again after the 1.0 s rest.
    const resumed = run(e, [{ type: 'replay' }, step(900), PAUSE, RESUME]).engine;
    expect(resumed.stage).toMatchObject({ kind: 'rest', why: 'again', slower: 0 });
    for (const lead of [[], [step(1)]]) {
      const r = run(resumed, [...lead, ROTATE]);
      expect(r.engine.stage).toMatchObject({ kind: 'rest', slower: 100 });
      expect(of(r.events, 'rest')).toHaveLength(lead.length);
      const events: Song3DEvent[] = [];
      toTurn(r.engine, events);
      expect(steps(events)).toEqual(Array<number>(e.round.pattern.length - 1).fill(600 + 100));
    }
  });

  it('mid-turn: the place is kept, and so is the guide', () => {
    let e = toTurn(createSong3DEngine(W61, SEED));
    e = toTurn(slipNow(e));
    // The guided tap's note has ended, so nothing is sounding when Pause opens.
    e = run(right(toTurn(slipNow(e)), 1), [step(500)]).engine;
    const r = run(e, [PAUSE, step(5000), RESUME]);
    expect(r.events).toEqual([]);
    expect(r.engine.round).toBe(e.round);
    expect(r.engine.guide).toBe(true);
    expect(song3DGuided(r.engine)).toBe(e.round.pattern[1]);
  });

  it('mid-slip, before the right shell shows: the slip goes on from where it was', () => {
    const slip = slipNow(toTurn(createSong3DEngine(W1, SEED))), t = slip.now;
    const r = run(slip, [step(200), PAUSE, step(5000), RESUME, step(2080 - 200)]);
    // The wrong note is still in its 80 ms fade at 200 ms: Pause stops it there.
    expect(r.events.map(ev => [ev.kind, ev.at - t])).toEqual([['fade', 150], ['dark', 150], ['stop', 200], ['hmm', 230], ['onset', 480], ['fade', 1480], ['dark', 1480], ['onset', 2080]]);
  });

  it('mid-slip, during the right shell\'s show: the show plays again in full, then the slower replay', () => {
    const slip = slipNow(toTurn(createSong3DEngine(W1, SEED))), t = slip.now, expected = slip.round.pattern[0];
    const r = run(slip, [step(900), PAUSE, step(5000), RESUME, step(1600)]);
    expect(r.events.map(ev => [ev.kind, ev.at - t])).toEqual([
      ['fade', 150], ['dark', 150], ['hmm', 230], ['onset', 480], ['stop', 900], ['onset', 900], ['fade', 1900], ['dark', 1900], ['onset', 2500],
    ]);
    expect(of(r.events, 'onset').slice(1, 2)).toEqual([{ kind: 'onset', at: t + 900, shell: expected, by: 'song', dot: 0 }]);
    const events: Song3DEvent[] = [];
    toTurn(r.engine, events);
    expect(steps([...of(r.events, 'onset').slice(2), ...events])).toEqual([700]);
  });

  it('mid-ending: the ending finishes on return', () => {
    const ending = finishSong(toTurn(finishSong(toTurn(createSong3DEngine(W1, SEED)))));
    expect(ending.stage.kind).toBe('ending');
    const at = ending.now, r = run(ending, [step(500), PAUSE, step(10_000), RESUME, step(699)]);
    expect(of(r.events, 'end')).toEqual([]);
    expect(run(r.engine, [step(1)]).events).toEqual([{ kind: 'end', at: at + 1200, phase: 'cleared' }]);
  });

  it('during the hold after a song: the fingers are forgotten, so the rest begins on resume', () => {
    const held = playSong(toTurn(createSong3DEngine(W1, SEED)));
    expect(held.stage.kind).toBe('hold');
    const r = run(held, [step(100), PAUSE, RESUME]);
    expect(of(r.events, 'rest')).toEqual([{ kind: 'rest', at: held.now + 100, ms: 1000 }]);
  });

  it('with "In parts" open: a part that was playing plays again after the 1.0 s rest, and an idle one stays as it was', () => {
    let e = toTurn(createSong3DEngine(W5, SEED));
    e = toTurn(finishSong(toTurn(finishSong(e))));
    const open = run(e, [{ type: 'parts-open' }]).engine;
    expect(run(open, [PAUSE, RESUME]).engine.stage).toEqual(open.stage);
    const playing = run(open, [{ type: 'parts-play' }, step(100)]).engine, t = playing.now;
    const r = run(playing, [PAUSE, RESUME, step(1000)]);
    expect(of(r.events, 'onset')).toEqual([{ kind: 'onset', at: t + 1000, shell: e.round.pattern[0], by: 'song', dot: 0 }]);
    expect(r.engine.stage).toMatchObject({ kind: 'parts', part: 0 });
  });
});

describe('turning the screen', () => {
  it('during playback: the song stops at once and plays again from note 1 after the 1.0 s rest', () => {
    const e = createSong3DEngine(W6, SEED), r = run(e, [step(2700), ROTATE, step(1000)]), a = e.round.pattern[0];
    expect(r.events.filter(ev => ev.at === 2700)).toEqual([{ kind: 'fade', at: 2700, shell: e.round.pattern[0] }, { kind: 'dark', at: 2700, shell: e.round.pattern[0] }, { kind: 'rest', at: 2700, ms: 1000 }]);
    expect(of(r.events, 'onset').map(o => [o.at, o.shell, o.dot])).toEqual([[2400, a, 0], [3700, a, 0]]);
  });

  it('on the child\'s turn: the held note stops, and the child starts again on note 1 after the song plays again', () => {
    const turn = right(toTurn(createSong3DEngine(W61, SEED)), 1), b = turn.round.pattern[1];
    const held = run(turn, [down([90, b]), step(100)]).engine;
    expect(held.round.cursor).toBe(2);
    const r = run(held, [ROTATE]);
    expect(r.events).toEqual([{ kind: 'fade', at: held.now, shell: b }, { kind: 'dark', at: held.now, shell: b }, { kind: 'rest', at: held.now, ms: 1000 }]);
    expect(r.engine.round).toMatchObject({ cursor: 0, phase: 'watch', slips: 0, replays: 0, score: held.round.score });
    expect(r.engine.touches).toEqual([]);
    expect(toTurn(r.engine).round.cursor).toBe(0);
  });

  it('during a rest: the song that plays is the one the rest was leading into', () => {
    const resting = run(finishSong(toTurn(createSong3DEngine(W6, SEED))), [step(400)]).engine;
    expect(resting.round.song).toBe(1);
    const r = run(resting, [ROTATE, step(1000)]);
    expect(of(r.events, 'onset')[0]).toEqual({ kind: 'onset', at: resting.now + 1000, shell: resting.round.pattern[0], by: 'song', dot: 0 });
    expect(r.engine.round.song).toBe(1);
    expect(r.engine.round.pattern.length).toBe(3);
  });

  it('during the opening the first song still starts at 2.4 s, and later in it after a 1.0 s rest', () => {
    const e = createSong3DEngine(W1, SEED);
    expect(run(e, [step(500), ROTATE]).engine).toEqual(run(e, [step(500)]).engine);
    expect(of(run(e, [step(500), ROTATE, step(1900)]).events, 'onset').map(o => o.at)).toEqual([2400]);
    expect(of(run(e, [step(2000), ROTATE, step(1000)]).events, 'onset').map(o => o.at)).toEqual([3000]);
  });

  it('with "In parts" open: it stays open, and the current part plays again after the 1.0 s rest', () => {
    let e = toTurn(createSong3DEngine(W5, SEED));
    e = toTurn(finishSong(toTurn(finishSong(e))));
    const part1 = run(e, [{ type: 'parts-open' }, { type: 'parts-next' }, { type: 'parts-play' }, step(700)]).engine, t = part1.now;
    const r = run(part1, [ROTATE, step(1000)]);
    expect(r.engine.stage).toMatchObject({ kind: 'parts', part: 1 });
    expect(of(r.events, 'onset')).toEqual([{ kind: 'onset', at: t + 1000, shell: e.round.pattern[4], by: 'song', dot: 4 }]);
    expect(r.engine.round.replays).toBe(e.round.replays);
  });

  for (const helper of [false, true]) {
    it(`mid-guide and mid-slip the replay keeps the 100 ms slower step${helper ? ', plus Helper\'s 120 ms' : ''}, and the guide stays on`, () => {
      const slower = (helper ? 720 : 600) + 100;
      // Mid-slip: the show stops, and the slower replay follows after the 1.0 s rest.
      const slip = run(slipNow(toTurn(createSong3DEngine(W61, SEED, { helper }))), [step(700)]).engine;
      const fromSlip: Song3DEvent[] = [];
      const afterSlip = toTurn(run(slip, [ROTATE]).engine, fromSlip);
      const r0 = run(slip, [ROTATE]);
      expect(r0.events.map(ev => ev.kind)).toEqual(['fade', 'dark', 'rest']);
      const gaps = Array<number>(slip.round.pattern.length - 1).fill(slower);
      expect(steps(fromSlip)).toEqual(gaps);
      expect(afterSlip.round.slips).toBe(1);
      // Mid-guide: on the guided turn, after a guided tap.
      let g = slipNow(right(afterSlip, 1));
      g = right(toTurn(g), 1);
      expect(g.guide).toBe(true);
      const fromGuide: Song3DEvent[] = [];
      const again = toTurn(run(g, [ROTATE]).engine, fromGuide);
      expect(steps(fromGuide)).toEqual(gaps);
      expect(again.guide).toBe(true);
      expect(song3DGuided(again)).toBe(again.round.pattern[0]);
      expect(again.round).toMatchObject({ slips: 2, replays: 0 });
    });
  }

  it('on a plain turn (no slip, no guide) the song plays again at its own pace', () => {
    const turn = toTurn(createSong3DEngine(W61, SEED)), events: Song3DEvent[] = [];
    toTurn(run(turn, [ROTATE]).engine, events);
    expect(steps(events)).toEqual([600, 600]);
  });

  it('Free Play\'s last heart: a turn during its slip stops the show, and the ending follows at once', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    e = run(slipNow(e), [step(600)]).engine;
    const r = run(e, [ROTATE]);
    expect(r.events.map(ev => ev.kind)).toEqual(['fade', 'dark', 'ending']);
    expect(r.engine.round).toMatchObject({ phase: 'over', slips: 3 });
  });

  it('during an ending: it finishes as it would have, in the new layout', () => {
    const ending = finishSong(toTurn(finishSong(toTurn(createSong3DEngine(W1, SEED)))));
    expect(song3DReduce(ending, ROTATE).engine).toBe(ending);
    expect(run(ending, [step(300), ROTATE, step(900)]).events).toEqual(run(ending, [step(1200)]).events);
  });

  it('never adds slips, hearts lost, replays or points, and never clears the guide', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(finishSong(e));
    e = toTurn(slipNow(e));
    const before = e.round;
    for (let i = 0; i < 6; i++) e = toTurn(run(e, [ROTATE]).engine);
    expect(e.round).toMatchObject({ slips: before.slips, replays: before.replays, score: before.score, lives: before.lives });
  });

});

describe('a turn while Pause is open: nothing under the sheet, and the turn\'s rule once on resume', () => {
  it('mid-turn: the turn emits nothing and changes nothing but its note; on resume exactly one rest, then the replay', () => {
    const turn = right(toTurn(createSong3DEngine(W6, SEED)), 1), paused = run(turn, [step(500), PAUSE]).engine;
    const r = run(paused, [ROTATE, step(400)]);
    expect(r.events).toEqual([]);
    expect(r.engine).toEqual({ ...paused, turned: true });
    const t = r.engine.now, resumed = run(r.engine, [RESUME, step(1000)]);
    expect(of(resumed.events, 'rest')).toEqual([{ kind: 'rest', at: t, ms: 1000 }]);
    expect(of(resumed.events, 'onset').map(o => [o.at, o.dot])).toEqual([[t + 1000, 0]]);
    expect(resumed.engine.round).toMatchObject({ cursor: 0, replays: 0, slips: 0 });
    expect(resumed.engine.turned).toBe(false);
  });

  it('pause → rotate → rotate → resume: the second turn adds nothing, and resume applies one', () => {
    const turn = right(toTurn(createSong3DEngine(W6, SEED)), 1), once = run(turn, [step(500), PAUSE, ROTATE]).engine;
    expect(song3DReduce(once, ROTATE).engine).toBe(once);
    const r = run(once, [ROTATE, RESUME, step(1000)]);
    expect(of(r.events, 'rest')).toHaveLength(1);
    expect(r.events.map(ev => ev.kind)).toEqual(['rest', 'onset']);
  });

  it('during Free Play\'s last-heart slip: no ending under the sheet, then exactly one ending at resume', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    e = run(slipNow(e), [step(600)]).engine;
    const paused = run(e, [PAUSE, ROTATE, step(60_000)]);
    expect(paused.events.map(ev => ev.kind)).toEqual(['stop']);
    expect(paused.engine.stage.kind).toBe('slip');
    const t = paused.engine.now, r = run(paused.engine, [RESUME, step(1199)]);
    expect(of(r.events, 'ending')).toEqual([{ kind: 'ending', at: t, phase: 'over', ms: 1200 }]);
    expect(of(r.events, 'rest')).toEqual([]);
    const ended = run(r.engine, [step(5000)]);
    expect(ended.events).toEqual([{ kind: 'end', at: t + 1200, phase: 'over' }]);
  });

  it('with "In parts" open, idle or playing: it stays open, exactly one rest at resume, then its part plays', () => {
    let e = toTurn(createSong3DEngine(W5, SEED));
    e = toTurn(finishSong(toTurn(finishSong(e))));
    const idle = run(e, [{ type: 'parts-open' }, { type: 'parts-next' }]).engine;
    const playing = run(idle, [{ type: 'parts-play' }, step(700)]).engine;
    for (const [name, x] of [['idle', idle], ['playing', playing]] as const) {
      const under = run(x, [PAUSE, ROTATE, step(3000)]);
      expect(under.events.filter(ev => ev.kind !== 'stop'), name).toEqual([]);
      const t = under.engine.now, r = run(under.engine, [RESUME, step(1000)]);
      expect(of(r.events, 'rest'), name).toEqual([{ kind: 'rest', at: t, ms: 1000 }]);
      expect(of(r.events, 'onset'), name).toEqual([{ kind: 'onset', at: t + 1000, shell: e.round.pattern[4], by: 'song', dot: 4 }]);
      expect(r.engine.stage, name).toMatchObject({ kind: 'parts', part: 1 });
      expect(r.engine.round.replays, name).toBe(e.round.replays);
    }
  });

  it('mid-guide and mid-slip the replay after resume keeps the 100 ms slower step, and a show isn\'t played again', () => {
    const slip = run(slipNow(toTurn(createSong3DEngine(W61, SEED))), [step(900)]).engine, events: Song3DEvent[] = [];
    const r = run(slip, [PAUSE, ROTATE, RESUME]);
    expect(r.events.map(ev => ev.kind)).toEqual(['stop', 'rest']);
    toTurn(r.engine, events);
    expect(steps(events)).toEqual([700, 700]);
    let g = slipNow(right(toTurn(r.engine), 1));
    g = right(toTurn(g), 1);
    expect(g.guide).toBe(true);
    const resumed = run(g, [step(500), PAUSE, ROTATE, RESUME]), guided: Song3DEvent[] = [], back = toTurn(resumed.engine, guided);
    expect(of(resumed.events, 'rest')).toHaveLength(1);
    expect(of(guided, 'rest')).toEqual([]);
    expect(steps(guided)).toEqual([700, 700]);
    expect(song3DGuided(back)).toBe(back.round.pattern[0]);
  });

  it('during an ending, or one waiting for Pause to close, the turn is nothing and the ending plays once', () => {
    const ending = finishSong(toTurn(finishSong(toTurn(createSong3DEngine(W1, SEED)))));
    const p = run(ending, [step(300), PAUSE]).engine;
    expect(song3DReduce(p, ROTATE).engine).toBe(p);
    expect(of(run(p, [ROTATE, RESUME, step(900)]).events, 'end')).toHaveLength(1);
  });
});
