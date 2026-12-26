/**
 * The pure 3D Shell Song engine, part 2 (SS1.04): a slip's timeline, the guide after two slips in
 * Worlds 1–6, stars, Free Play's hearts and endings, and the last song's win sweep (spec: "A slip, and
 * the guide after two", "Replay and \"In parts\"", "Free Play", "Score, stars, saves and dares";
 * Testing Decisions 3, 4 and 7). Every test drives the engine as a player does and reads its state,
 * events and result.
 */
import { describe, expect, it } from 'vitest';
import {
  createSong3DEngine, song3DCanOpenParts, song3DCanReplay, song3DGuided, song3DReduce, song3DResult, song3DStars,
  type Song3DEngine, type Song3DEvent,
} from '../src/arcade/games/shell-song/song/engine';
import { song3DLevel, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { validSong3DState } from '../src/arcade/games/shell-song/song/state';
import { song3DPace, song3DSlipMs } from '../src/arcade/games/shell-song/song/timing';
import { down, playSong, run, step, toTurn, up } from './helpers/song-3d-drive';

/** The spec's slip timeline, copied literally: ms from the wrong tap's touch-down. */
const SLIP = { answer: 0, release: 150, fade: 80, hmm: 230, hmmMs: 250, show: 480, showMs: 1000, helperShowMs: 1500, quiet: 600, total: 2080, helperTotal: 2580, slower: 100 } as const;

const W1 = song3DRules(song3DLevel('w1-1'));
const W15 = song3DRules(song3DLevel('w1-5'));
const W5 = song3DRules(song3DLevel('w5-8'));
const W6 = song3DRules(song3DLevel('w6-1'));
const FREE = song3DRules('endless');
const SEED = 4242;

const of = <K extends Song3DEvent['kind']>(events: readonly Song3DEvent[], kind: K) => events.filter((e): e is Extract<Song3DEvent, { kind: K }> => e.kind === kind);
/** A shell that isn't the next one. */
const wrongFor = (e: Song3DEngine) => (e.round.pattern[e.round.cursor] + 1) % e.round.rules.shells;
let ids = 5000;
/** A wrong tap now, its finger left down. */
const slipNow = (e: Song3DEngine, events: Song3DEvent[] = []) => {
  const r = run(e, [down([ids++, wrongFor(e)])]);
  events.push(...r.events);
  return r.engine;
};
/** Taps the next `n` notes right, each 60 ms down and 60 ms apart. */
function right(e: Song3DEngine, n: number, events: Song3DEvent[] = []): Song3DEngine {
  let x = e;
  for (let i = 0; i < n; i++) {
    const id = ids++, r = run(x, [down([id, x.round.pattern[x.round.cursor]]), step(60), up(id), step(60)]);
    x = r.engine;
    events.push(...r.events);
  }
  return x;
}
/** Plays the song through and lifts, then lets the hold end: the next song's turn, or the ending. */
function finishSong(e: Song3DEngine, events: Song3DEvent[] = []): Song3DEngine {
  const x = playSong(e, events, ids);
  ids += 100;
  const r = run(x, [up(...x.touches.map(t => t.id))]);
  events.push(...r.events);
  return r.engine;
}
/** Lets everything run until the child's turn, the end of the ending, or nothing more is due. */
function settle(e: Song3DEngine, events: Song3DEvent[] = []): Song3DEngine {
  let x = e;
  for (let guard = 0; guard < 40 && x.stage.kind !== 'turn' && x.stage.kind !== 'ended'; guard++) {
    const s = x.stage, ms = s.kind === 'rest' || s.kind === 'slip' ? s.until - x.now : s.kind === 'ending' && s.until !== null ? s.until - x.now : s.kind === 'play' ? s.play.start + s.play.notes.length * s.play.pace.step - x.now : null;
    if (ms === null) break;
    const r = run(x, [step(ms)]);
    x = r.engine;
    events.push(...r.events);
  }
  return x;
}

describe('a slip runs its sounds one at a time (literal timeline)', () => {
  for (const helper of [false, true]) {
    it(`0 / 150 (+80 fade) / 230 "hmm" 250 / 480 right shell ${helper ? 1.5 : 1.0} s / 600 quiet / replay 100 ms slower, Helper ${helper ? 'on' : 'off'}`, () => {
      const turn = toTurn(createSong3DEngine(W1, SEED, { helper })), [a, b] = turn.round.pattern;
      // The first note is held, then a wrong tap on the second: the held note is cut, the wrong one answers.
      // The wrong shell is the third one: neither the held one nor the right one.
      const held = run(turn, [down([1, a]), step(300)]).engine, t = held.now, wrong = [0, 1, 2].find(x => x !== a && x !== b)!;
      const show = helper ? SLIP.helperShowMs : SLIP.showMs, total = helper ? SLIP.helperTotal : SLIP.total;
      expect(SLIP.show + show + SLIP.quiet).toBe(total);
      expect(SLIP.release + SLIP.fade).toBe(SLIP.hmm);
      expect(SLIP.hmm + SLIP.hmmMs).toBe(SLIP.show);
      expect(song3DSlipMs(helper)).toBe(total);
      // The finger stays down the whole time; the held wrong note fades anyway.
      const r = run(held, [down([2, wrong]), step(total - 1), step(1)]), events = r.events;
      const pace = song3DPace('level', 2, helper, SLIP.slower);
      expect(pace.step).toBe((helper ? 720 : 600) + 100);
      expect(events).toEqual([
        { kind: 'cut', at: t, shell: a },
        { kind: 'onset', at: t + SLIP.answer, shell: wrong, by: 'child', dot: null },
        { kind: 'slip', at: t, shell: wrong, expected: b },
        { kind: 'fade', at: t + SLIP.release, shell: wrong },
        { kind: 'dark', at: t + SLIP.release, shell: wrong },
        { kind: 'hmm', at: t + SLIP.hmm, ms: SLIP.hmmMs },
        { kind: 'onset', at: t + SLIP.show, shell: b, by: 'song', dot: 1 },
        { kind: 'fade', at: t + SLIP.show + show, shell: b },
        { kind: 'dark', at: t + SLIP.show + show, shell: b },
        { kind: 'onset', at: t + total, shell: a, by: 'song', dot: 0 },
      ]);
      // The slower replay: the same song from note 1, 100 ms slower a step, then the child starts on note 1.
      const rest: Song3DEvent[] = [];
      const back = toTurn(r.engine, rest);
      expect(of(rest, 'onset')).toEqual([{ kind: 'onset', at: t + total + pace.step, shell: b, by: 'song', dot: 1 }]);
      expect(of(rest, 'turn')).toEqual([{ kind: 'turn', at: t + total + 2 * pace.step }]);
      expect(of(rest, 'fade').map(f => f.at)).toEqual([t + total + pace.lit, t + total + pace.step + pace.lit]);
      expect(back.round).toMatchObject({ cursor: 0, phase: 'repeat', slips: 1, replays: 0, song: 0, score: 0 });
      // Lifting the wrong tap's finger later changes nothing.
      expect(run(back, [up(2)]).events).toEqual([]);
    });
  }

  it('a slip with the finger lifted early keeps the same timeline: the note still lets go at 150 ms, not at the 180 ms minimum', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), t = turn.now, wrong = wrongFor(turn);
    const r = run(turn, [down([1, wrong]), step(20), up(1), step(300)]);
    expect(r.events.map(e => [e.kind, e.at])).toEqual([['onset', t], ['slip', t], ['fade', t + 150], ['dark', t + 150], ['hmm', t + 230]]);
  });

  it('during the slip the shells don\'t answer, and Replay and "In parts" are off', () => {
    const e = slipNow(toTurn(createSong3DEngine(W5, SEED)));
    for (const at of [0, 200, 400, 1000, 2000]) {
      const x = run(e, [step(at)]).engine;
      expect(x.stage.kind).toBe('slip');
      expect(song3DCanReplay(x)).toBe(false);
      expect(song3DCanOpenParts(x)).toBe(false);
      const touched = song3DReduce(x, down([77, x.round.pattern[0]]));
      expect(touched.engine).toBe(x);
      expect(song3DReduce(x, { type: 'replay' }).engine).toBe(x);
    }
  });

  it('a slip on the last note replays the song and does not clear it, even on a level\'s last song', () => {
    // Song 1 of W1-1 (2 notes), and the last song (3 notes).
    let e = toTurn(createSong3DEngine(W1, SEED));
    const events: Song3DEvent[] = [];
    e = slipNow(right(e, 1), events);
    expect(of(events, 'wave')).toEqual([]);
    e = toTurn(e);
    expect(e.round).toMatchObject({ song: 0, cursor: 0, score: 0, slips: 1 });
    e = toTurn(finishSong(e));
    expect(e.round.song).toBe(1);
    const last: Song3DEvent[] = [];
    e = slipNow(right(e, 2), last);
    expect(of(last, 'wave')).toEqual([]);
    expect(of(last, 'ending')).toEqual([]);
    expect(e.round.phase).toBe('repeat');
    e = toTurn(e, last);
    expect(e.round).toMatchObject({ song: 1, cursor: 0, phase: 'repeat', slips: 2 });
    expect(of(last, 'end')).toEqual([]);
    expect(validSong3DState(e.round)).toBe(true);
  });

  it('automatic replays never count in replays: after slips, before the guide and during it', () => {
    let e = toTurn(createSong3DEngine(W6, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(right(e, 1)));
    expect(e.guide).toBe(true);
    expect(e.round.replays).toBe(0);
    e = finishSong(e);
    expect(e.round).toMatchObject({ replays: 0, slips: 2, song: 1 });
  });

  it('every state through a slip passes the validator', () => {
    for (const rules of [W1, W5, FREE]) {
      let e = toTurn(createSong3DEngine(rules, SEED));
      e = slipNow(right(e, 1));
      for (let ms = 0; ms <= 2600; ms += 10) expect(validSong3DState(run(e, [step(ms)]).engine.round), `${rules.mode} ${ms}`).toBe(true);
    }
  });
});

describe('the guide after two slips on one song, in Worlds 1–6', () => {
  /** W6-1's first song (3 notes): two slips, then the slower replay, to the guided turn. */
  function guided(events: Song3DEvent[] = []) {
    let e = toTurn(createSong3DEngine(W6, SEED));
    e = toTurn(slipNow(e, events), events);
    expect(e.guide).toBe(false);
    expect(of(events, 'guide')).toEqual([]);
    e = slipNow(right(e, 1), events);
    expect(e.guide).toBe(true);
    return toTurn(e, events);
  }

  it('comes after the second slip and not after the first, following a replay 100 ms slower', () => {
    const events: Song3DEvent[] = [], e = guided(events), turns = of(events, 'turn');
    // The replay before the guide is 100 ms slower a step: 3 notes at 700 ms.
    const slip2 = of(events, 'slip')[1].at, replay = slip2 + SLIP.total;
    expect(of(events, 'onset').filter(o => o.at >= replay).map(o => o.at)).toEqual([replay, replay + 700, replay + 1400]);
    expect(of(events, 'guide')).toEqual([{ kind: 'guide', at: turns[turns.length - 1].at }]);
    expect(song3DGuided(e)).toBe(e.round.pattern[0]);
    expect(e.round).toMatchObject({ slips: 2, helped: true, replays: 0, cursor: 0 });
  });

  it('the next shell lights gently before each tap, and a tap on any other shell does nothing at all', () => {
    let e = guided();
    for (let i = 0; i < e.round.pattern.length - 1; i++) {
      expect(song3DGuided(e)).toBe(e.round.pattern[i]);
      for (let shell = 0; shell < e.round.rules.shells; shell++) {
        if (shell === e.round.pattern[i]) continue;
        // No sound, no slip, no replay: the engine is untouched, and the finger isn't even tracked.
        const r = song3DReduce(e, down([900 + shell, shell]));
        expect(r.events, `shell ${shell}`).toEqual([]);
        expect(r.engine, `shell ${shell}`).toBe(e);
      }
      e = right(e, 1);
    }
    expect(song3DGuided(e)).toBe(e.round.pattern[e.round.pattern.length - 1]);
    expect(e.round.slips).toBe(2);
  });

  it('a wrong shell in the same event as the right one does nothing, and the right one counts', () => {
    const e = guided(), next = e.round.pattern[0], other = (next + 1) % 6;
    const r = song3DReduce(e, down([1, other], [2, next]));
    expect(r.events).toEqual([{ kind: 'onset', at: e.now, shell: next, by: 'child', dot: 0 }]);
    expect(r.engine.touches).toEqual([{ id: 2, shell: next }]);
  });

  it('the idle glow never shows while the guide is on', () => {
    const e = guided(), r = run(e, [step(60_000)]);
    expect(of(r.events, 'idle')).toEqual([]);
  });

  it('the song always ends, and the next song starts unguided with its own two slips before the guide comes back', () => {
    let e = guided();
    const events: Song3DEvent[] = [];
    e = finishSong(e, events);
    expect(of(events, 'wave')).toHaveLength(1);
    expect(e.guide).toBe(false);
    e = toTurn(e);
    expect(song3DGuided(e)).toBeNull();
    e = toTurn(slipNow(e));
    expect(e.guide).toBe(false);
    expect(song3DGuided(e)).toBeNull();
    // A wrong tap is a slip again on the next song.
    e = slipNow(e);
    expect(e.round.slips).toBe(4);
    expect(toTurn(e).guide).toBe(true);
  });

  it('Replay during the guide counts once, plays at the song\'s own pace, and the gentle light comes back on note 1', () => {
    let e = right(guided(), 1);
    const events: Song3DEvent[] = [];
    e = run(e, [{ type: 'replay' }]).engine;
    expect(e.round.replays).toBe(1);
    e = toTurn(e, events);
    const onsets = of(events, 'onset').map(o => o.at);
    expect(onsets[1] - onsets[0]).toBe(600);
    expect(of(events, 'guide')).toHaveLength(1);
    expect(e.guide).toBe(true);
    expect(song3DGuided(e)).toBe(e.round.pattern[0]);
  });

  it('"In parts" during the guide stays offered, counts as a Replay on closing, and the guide picks up from note 1', () => {
    // W5-8's third song is 8 taps: play two songs, then slip twice on the third.
    let e = toTurn(createSong3DEngine(W5, SEED));
    e = toTurn(finishSong(e));
    e = toTurn(finishSong(e));
    expect(e.round.pattern.length).toBe(8);
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(right(e, 2)));
    expect(e.guide).toBe(true);
    e = right(e, 3);
    expect(song3DCanOpenParts(e)).toBe(true);
    e = run(e, [{ type: 'parts-open' }, { type: 'parts-play' }, step(4000), { type: 'parts-next' }, { type: 'parts-play' }, step(4000)]).engine;
    expect(e.stage.kind).toBe('parts');
    expect(e.guide).toBe(true);
    expect(song3DGuided(e)).toBeNull();
    e = run(e, [{ type: 'parts-close' }]).engine;
    expect(e.round.replays).toBe(1);
    e = toTurn(e);
    expect(e.round.cursor).toBe(0);
    expect(song3DGuided(e)).toBe(e.round.pattern[0]);
    e = finishSong(e);
    expect(e.guide).toBe(false);
  });

  it('is never active in Free Play: every wrong tap is a slip that spends a heart', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    expect(e.guide).toBe(false);
    expect(song3DGuided(e)).toBeNull();
    expect(e.round.lives?.hearts).toBe(1);
    e = slipNow(e);
    expect(e.round).toMatchObject({ slips: 3, phase: 'over' });
  });

  it('a guided level reports helped: true, and a dare chosen with it is still earned with replays === 0', () => {
    let e = toTurn(createSong3DEngine(W6, SEED, { listenOnly: true }));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    e = finishSong(e);
    while (e.round.phase !== 'cleared') e = finishSong(toTurn(e));
    e = settle(e);
    expect(e.stage.kind).toBe('ended');
    expect(song3DResult(e)).toEqual({ cleared: true, outcome: 'cleared', stars: 1, score: 10 * (3 + 4 + 5 + 6), helped: true, facts: { replays: 0 } });
  });
});

describe('stars in the worlds: 3, 2 or 1, never 0 and never "So close!"', () => {
  /** W1-5 (songs of 2, 3, 4) with `slips[k]` slips on song k (2 or more brings the guide, after which wrong taps do nothing). */
  function level(slips: readonly number[]) {
    let e = createSong3DEngine(W15, SEED);
    for (let song = 0; song < 3; song++) {
      e = toTurn(e);
      for (let s = 0; s < slips[song]; s++) {
        if (e.guide) {
          // The guide is on: the wrong tap does nothing.
          expect(song3DReduce(e, down([ids++, wrongFor(e)])).engine).toBe(e);
          continue;
        }
        e = toTurn(slipNow(e));
      }
      e = finishSong(e);
    }
    return settle(e);
  }

  it.each([
    [[0, 0, 0], 3, false], [[1, 0, 0], 2, false], [[0, 0, 1], 2, false], [[1, 1, 0], 1, false], [[2, 0, 0], 1, true],
    [[0, 2, 0], 1, true], [[1, 1, 1], 1, false], [[2, 2, 2], 1, true], [[5, 0, 9], 1, true],
  ] as const)('slips per song %j → %i stars (helped %s)', (slips, stars, helped) => {
    const e = level(slips), result = song3DResult(e);
    expect(e.stage.kind).toBe('ended');
    expect(result).toMatchObject({ cleared: true, outcome: 'cleared', stars, helped });
    expect(result?.stars).toBeGreaterThan(0);
    expect(song3DStars(e.round)).toBe(stars);
    expect(validSong3DState(e.round)).toBe(true);
  });

  it('a level running gives no result and no stars yet', () => {
    const e = toTurn(createSong3DEngine(W15, SEED));
    expect(song3DResult(e)).toBeNull();
    expect(song3DStars(e.round)).toBe(0);
  });
});

describe('the last song: the win sweep replaces the wave, then the calm 1.2 s ending', () => {
  it('earlier songs get the wave and no ending; the last song gets the ending and no wave; `end` comes 1.2 s later', () => {
    let e = toTurn(createSong3DEngine(W1, SEED));
    const first: Song3DEvent[] = [];
    e = toTurn(finishSong(e, first));
    expect(of(first, 'wave')).toHaveLength(1);
    expect(of(first, 'ending')).toEqual([]);
    const last: Song3DEvent[] = [];
    const tapped = playSong(e, last, 7000), at = tapped.now;
    expect(last.slice(-2)).toEqual([{ kind: 'onset', at, shell: e.round.pattern[2], by: 'child', dot: 2 }, { kind: 'ending', at, phase: 'cleared', ms: 1200 }]);
    expect(of(last, 'wave')).toEqual([]);
    expect(tapped.round.phase).toBe('cleared');
    expect(song3DResult(tapped)).toMatchObject({ cleared: true, stars: 3 });
    const before = run(tapped, [up(7002), step(1199)]);
    expect(of(before.events, 'end')).toEqual([]);
    const after = run(before.engine, [step(1)]);
    expect(after.events).toEqual([{ kind: 'end', at: at + 1200, phase: 'cleared' }]);
    expect(after.engine.stage.kind).toBe('ended');
  });
});

describe('Free Play: hearts and endings', () => {
  it('3 hearts, or 5 with Helper; each slip spends one, shows the right shell and replays 100 ms slower', () => {
    for (const [helper, hearts] of [[false, 3], [true, 5]] as const) {
      let e = toTurn(createSong3DEngine(FREE, SEED, { helper }));
      expect(e.round.lives).toMatchObject({ hearts, maxHearts: hearts, hit: 0 });
      const events: Song3DEvent[] = [];
      e = slipNow(e, events);
      const t = of(events, 'slip')[0].at;
      expect(e.round.lives).toMatchObject({ hearts: hearts - 1, hit: 1 });
      e = toTurn(e, events);
      const total = helper ? SLIP.helperTotal : SLIP.total, step2 = (helper ? 720 : 600) + 100;
      expect(of(events, 'onset').filter(o => o.by === 'song').map(o => o.at)).toEqual([t + SLIP.show, t + total, t + total + step2]);
      expect(validSong3DState(e.round)).toBe(true);
    }
  });

  for (const helper of [false, true]) {
    it(`losing the last heart: the slip's show, then the calm 1.2 s ending → over, "So close!", score kept, 0 stars (Helper ${helper ? 'on' : 'off'})`, () => {
      let e = toTurn(createSong3DEngine(FREE, SEED, { helper }));
      e = toTurn(finishSong(e));
      e = toTurn(finishSong(e));
      const score = e.round.score, hearts = helper ? 5 : 3;
      expect(score).toBe(helper ? 40 : 50);
      for (let i = 0; i < hearts - 1; i++) e = toTurn(slipNow(e));
      const events: Song3DEvent[] = [];
      e = slipNow(right(e, 1), events);
      const t = e.now, total = helper ? SLIP.helperTotal : SLIP.total;
      expect(e.round).toMatchObject({ phase: 'over', slips: hearts, score });
      expect(e.round.lives?.hearts).toBe(0);
      expect(validSong3DState(e.round)).toBe(true);
      // The result is fixed from the last heart on, so leaving during the ending reads it.
      expect(song3DResult(e)).toEqual({ cleared: false, outcome: 'game-over', stars: 0, score, helped: false, facts: { replays: 0 } });
      const r = run(e, [step(total + 1199)]);
      expect(of(r.events, 'ending')).toEqual([{ kind: 'ending', at: t + total, phase: 'over', ms: 1200 }]);
      expect(of(r.events, 'end')).toEqual([]);
      const ended = run(r.engine, [step(1)]);
      expect(ended.events).toEqual([{ kind: 'end', at: t + total + 1200, phase: 'over' }]);
      e = ended.engine;
      expect(e.stage.kind).toBe('ended');
      expect(song3DResult(e)).toMatchObject({ outcome: 'game-over', score, stars: 0 });
      expect(of(events, 'slip')).toHaveLength(1);
    });
  }

  it('the out-of-hearts timeline, event by event: the show, 600 ms quiet, the ending, then end(over)', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    const events: Song3DEvent[] = [];
    e = slipNow(e, events);
    const t = e.now, r = run(e, [step(SLIP.total + 1200)]);
    events.push(...r.events);
    e = r.engine;
    expect(events.map(ev => [ev.kind, ev.at - t])).toEqual([
      ['onset', 0], ['slip', 0], ['fade', 150], ['dark', 150], ['hmm', 230], ['onset', 480], ['fade', 1480], ['dark', 1480], ['ending', 2080], ['end', 3280],
    ]);
    expect(of(events, 'ending')).toEqual([{ kind: 'ending', at: t + 2080, phase: 'over', ms: 1200 }]);
    expect(of(events, 'end')).toEqual([{ kind: 'end', at: t + 3280, phase: 'over' }]);
    expect(e.stage.kind).toBe('ended');
  });

  it('Finish ends at once keeping the score: "A lovely place to stop", 0 stars', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(finishSong(e));
    e = toTurn(slipNow(e));
    const r = song3DReduce(e, { type: 'finish' });
    expect(r.events).toEqual([{ kind: 'end', at: e.now, phase: 'stopped' }]);
    expect(song3DResult(r.engine)).toEqual({ cleared: false, outcome: 'stopped', stars: 0, score: 20, helped: false, facts: { replays: 0 } });
    expect(validSong3DState(r.engine.round)).toBe(true);
  });

  it('Finish is refused once the last heart has gone, during the ending, and while Pause is open', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    e = toTurn(slipNow(e));
    e = toTurn(slipNow(e));
    e = slipNow(e);
    expect(song3DReduce(e, { type: 'finish' }).engine).toBe(e);
    const ending = run(e, [step(SLIP.total + 10)]).engine;
    expect(ending.stage.kind).toBe('ending');
    expect(song3DReduce(ending, { type: 'finish' }).engine).toBe(ending);
    const paused = run(toTurn(createSong3DEngine(FREE, SEED)), [{ type: 'pause' }]).engine;
    expect(song3DReduce(paused, { type: 'finish' }).engine).toBe(paused);
  });
});
