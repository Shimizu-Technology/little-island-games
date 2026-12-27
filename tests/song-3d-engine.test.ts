/**
 * The pure 3D Shell Song engine, part 1 (SS1.03; the few lines SS1.04 changed say so): playback, the child's turn, holds, two fingers,
 * Replay, "In parts", the idle glow and the score (spec: "Playback: pace, light and rest", "The
 * child's turn", "Replay and \"In parts\"", "Free Play", Testing Decisions 1, 2, 5 and 7). Every test
 * drives the engine as a player does, with touches, buttons and time, and reads its state and events.
 */
import { describe, expect, it } from 'vitest';
import {
  createSong3DEngine, song3DAddScore, song3DCanOpenParts, song3DCanReplay, song3DIdle, song3DIdleAllowed, song3DLit, song3DParts, song3DReduce, song3DStep,
  type Song3DEngine, type Song3DEvent,
} from '../src/arcade/games/shell-song/song/engine';
import { song3DLevel, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { validSong3DState } from '../src/arcade/games/shell-song/song/state';
import { cancel, down, playSong, run, step, toTurn, untilNext, up } from './helpers/song-3d-drive';

const W1 = song3DRules(song3DLevel('w1-1'));
const W5 = song3DRules(song3DLevel('w5-8'));
const W6 = song3DRules(song3DLevel('w6-8'));
/** W6-1 opens on a 3-note song, so two taps never finish it. */
const W6S = song3DRules(song3DLevel('w6-1'));
const FREE = song3DRules('endless');
const SEED = 4242;

const kinds = (events: readonly Song3DEvent[]) => events.map(e => e.kind);
const of = <K extends Song3DEvent['kind']>(events: readonly Song3DEvent[], kind: K) => events.filter((e): e is Extract<Song3DEvent, { kind: K }> => e.kind === kind);
/** A shell that isn't `shell`. */
const other = (e: Song3DEngine, shell: number) => (shell + 1) % e.round.rules.shells;
/** Lifts every finger and lets the 1.0 s rest run. */
const rested = (e: Song3DEngine) => run(e, [up(...e.touches.map(t => t.id)), step(1000)]).engine;
/** Plays songs until the current song has at least `taps` taps (Free Play grows one note a song). */
function toLength(e: Song3DEngine, taps: number): Song3DEngine {
  let x = e;
  while (x.round.pattern.length < taps) x = rested(playSong(toTurn(x)));
  return toTurn(x);
}

describe('playback', () => {
  it('Song 1 starts 2.4 s after the level card closes, with Helper, a dare or neither', () => {
    for (const rules of [W1, W5, FREE])
      for (const options of [{}, { helper: true }, { listenOnly: true }]) {
        const e = createSong3DEngine(rules, SEED, options), early = run(e, [step(2399)]);
        expect(of(early.events, 'onset'), `${rules.mode}`).toEqual([]);
        const r = run(early.engine, [step(1)]);
        expect(r.events).toEqual([{ kind: 'onset', at: 2400, shell: e.round.pattern[0], by: 'song', dot: 0 }]);
      }
  });

  it('each note is one onset tied to its glow: lit, then dark, one step apart, then the child\'s turn', () => {
    for (const [rules, helper] of [[W1, false], [W1, true], [W5, false], [FREE, true]] as const) {
      const e = createSong3DEngine(rules, SEED, { helper }), events: Song3DEvent[] = [], turn = toTurn(e, events), n = e.round.pattern.length;
      const step = helper ? 720 : 600, lit = step - (helper ? 108 : 90);
      const expected: Song3DEvent[] = [];
      e.round.pattern.forEach((shell, i) => {
        const at = 2400 + i * step;
        expected.push({ kind: 'onset', at, shell, by: 'song', dot: i }, { kind: 'fade', at: at + lit, shell }, { kind: 'dark', at: at + lit, shell });
      });
      expected.push({ kind: 'turn', at: 2400 + n * step });
      expect(events, `${rules.mode} Helper ${helper}`).toEqual(expected);
      expect(turn.round.phase).toBe('repeat');
      expect(turn.note).toBeNull();
    }
  });

  it('while a note is lit its shell glows, and in the dark gap nothing does', () => {
    const e = createSong3DEngine(W1, SEED);
    expect(song3DLit(run(e, [step(2400)]).engine)).toBe(e.round.pattern[0]);
    expect(song3DLit(run(e, [step(2909)]).engine)).toBe(e.round.pattern[0]);
    expect(song3DLit(run(e, [step(2910)]).engine)).toBeNull();
    expect(song3DLit(run(e, [step(3000)]).engine)).toBe(e.round.pattern[1]);
  });

  it('a tap during the opening, playback, the rest after a song and the ending makes no sound, no glow and no count, and Replay is off', () => {
    const quiet = (e: Song3DEngine, where: string) => {
      expect(song3DCanReplay(e), where).toBe(false);
      for (let shell = 0; shell < e.round.rules.shells; shell++) {
        const r = run(e, [down([77, shell]), step(10), up(77)]);
        expect(of(r.events, 'onset'), `${where} shell ${shell}`).toEqual([]);
        expect(r.engine.round, where).toBe(e.round);
        expect(song3DReduce(e, { type: 'replay' }).engine, where).toBe(e);
      }
    };
    const e = createSong3DEngine(W1, SEED);
    quiet(run(e, [step(100)]).engine, 'opening');
    quiet(run(e, [step(2500)]).engine, 'playback, lit');
    quiet(run(e, [step(2950)]).engine, 'playback, dark gap');
    const held = playSong(toTurn(e));
    quiet(held, 'after the last tap, finger down');
    const rest = run(held, [up(1001), step(10)]).engine;
    expect(rest.stage.kind).toBe('rest');
    quiet(rest, 'the rest');
    let last = toTurn(rest);
    last = playSong(last);
    // The level's calm 1.2 s ending (SS1.04), then the end.
    expect(last.stage.kind).toBe('ending');
    quiet(last, 'the ending');
    const ended = run(last, [up(...last.touches.map(t => t.id)), step(1200)]).engine;
    expect(ended.stage.kind).toBe('ended');
    quiet(ended, 'after the ending');
  });

  it('a song\'s 1.0 s rest counts from the last finger lifting, and a tap during the rest changes nothing', () => {
    const turn = toTurn(createSong3DEngine(FREE, SEED)), held = playSong(turn), tapAt = held.now;
    const r = run(held, [step(700), up(1001), step(400), down([5, 0]), step(50), up(5), step(549)]);
    expect(kinds(r.events)).toEqual(['fade', 'rest', 'dark']);
    expect(of(r.events, 'rest')).toEqual([{ kind: 'rest', at: tapAt + 700, ms: 1000 }]);
    const next = run(r.engine, [step(1)]);
    expect(next.events).toEqual([{ kind: 'onset', at: tapAt + 1700, shell: held.round.pattern[0], by: 'song', dot: 0 }]);
    expect(next.engine.round.song).toBe(1);
  });

  it('a soft wave ends each finished song before its rest', () => {
    const events: Song3DEvent[] = [];
    const held = playSong(toTurn(createSong3DEngine(W1, SEED)), events);
    expect(kinds(events).slice(-2)).toEqual(['onset', 'wave']);
    expect(of(events, 'wave')).toEqual([{ kind: 'wave', at: held.now }]);
    expect(held.stage.kind).toBe('hold');
  });

  it('with a finger left down, the rest starts 3 s after the song\'s last tap', () => {
    const held = playSong(toTurn(createSong3DEngine(W1, SEED))), at = held.now;
    const r = run(held, [step(2999)]);
    expect(of(r.events, 'rest')).toEqual([]);
    const begun = run(r.engine, [step(1)]);
    expect(begun.events).toEqual([{ kind: 'rest', at: at + 3000, ms: 1000 }]);
    // A finger still down when the rest begins doesn't hold the song back.
    const played = run(begun.engine, [step(1000)]);
    expect(of(played.events, 'onset')).toEqual([{ kind: 'onset', at: at + 4000, shell: held.round.pattern[0], by: 'song', dot: 0 }]);
  });

  it('a turn finger still down when the song ends holds the rest until it lifts too', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), [a, b] = turn.round.pattern;
    const r = run(turn, [down([1, a]), step(100), down([2, b]), step(100), up(2), step(500)]), at = turn.now + 100;
    expect(of(r.events, 'rest')).toEqual([]);
    expect(of(run(r.engine, [up(1)]).events, 'rest')).toEqual([{ kind: 'rest', at: at + 600, ms: 1000 }]);
  });
});

describe('touches outside the child\'s turn are ignored completely', () => {
  it('a touch-down outside the turn is never tracked, and its lift changes nothing', () => {
    const e = createSong3DEngine(W1, SEED);
    for (const at of [100, 2500, 2950]) {
      const x = run(e, [step(at)]).engine, r = song3DReduce(x, down([9, 0]));
      expect(r.engine, `${at} ms`).toBe(x);
      expect(song3DReduce(r.engine, up(9)).engine, `${at} ms`).toBe(x);
      expect(song3DReduce(r.engine, cancel(9)).engine, `${at} ms`).toBe(x);
    }
  });

  it('a thumb resting from playback doesn\'t stop a turn note\'s release', () => {
    const e = createSong3DEngine(W1, SEED), a = e.round.pattern[0];
    const thumb = run(e, [step(2500), down([9, a])]).engine, turn = toTurn(thumb), t = turn.now;
    expect(turn.touches).toEqual([]);
    const r = run(turn, [down([1, a]), step(300), up(1)]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }, { kind: 'fade', at: t + 300, shell: a }]);
  });

  it('a thumb resting from playback doesn\'t stretch the rest', () => {
    const e = createSong3DEngine(W1, SEED), turn = toTurn(run(e, [step(2500), down([9, 2])]).engine), held = playSong(turn), at = held.now;
    expect(of(run(held, [step(200), up(1001)]).events, 'rest')).toEqual([{ kind: 'rest', at: at + 200, ms: 1000 }]);
  });

  it('a turn finger still down into the next song isn\'t carried into its turn', () => {
    // Free Play, so a third song always follows.
    const held = playSong(toTurn(createSong3DEngine(FREE, SEED))), stale = held.touches;
    expect(stale.length).toBeGreaterThan(0);
    const next = toTurn(run(held, [step(3000)]).engine), shell = stale[0].shell;
    expect(next.touches).toEqual([]);
    // Another finger on that shell counts, and the old finger's lift changes nothing.
    expect(of(song3DReduce(next, down([77, shell])).events, 'onset')).toMatchObject([{ kind: 'onset', at: next.now, shell, by: 'child' }]);
    expect(song3DReduce(next, up(...stale.map(t => t.id))).engine).toBe(next);
    // And the next song's rest isn't stretched to the 3 s fallback by it.
    const again = playSong(next), at = again.now;
    expect(of(run(again, [step(200), up(...again.touches.map(t => t.id))]).events, 'rest')).toEqual([{ kind: 'rest', at: at + 200, ms: 1000 }]);
  });

  it('a stray tap during the hold after a song doesn\'t delay the rest', () => {
    const held = playSong(toTurn(createSong3DEngine(W1, SEED))), at = held.now;
    const r = run(held, [step(100), down([9, 2]), step(100), up(1001)]);
    expect(of(r.events, 'rest')).toEqual([{ kind: 'rest', at: at + 200, ms: 1000 }]);
    expect(song3DReduce(r.engine, up(9)).engine).toBe(r.engine);
  });
});

describe('the child\'s turn', () => {
  it('a tap counts on touch-down and fills its dot in the same event', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), shell = turn.round.pattern[0];
    const r = song3DReduce(turn, down([1, shell]));
    expect(r.events).toEqual([{ kind: 'onset', at: turn.now, shell, by: 'child', dot: 0 }]);
    expect(r.engine.round.cursor).toBe(1);
    expect(song3DLit(r.engine)).toBe(shell);
  });

  it('there is no clock: an hour on the turn changes nothing but the idle glow', () => {
    const turn = toTurn(createSong3DEngine(W6, SEED)), later = run(turn, [step(3_600_000)]);
    expect(later.events).toEqual([{ kind: 'idle', at: turn.now + 10_000 }]);
    expect(later.engine.round).toBe(turn.round);
    expect(later.engine.stage.kind).toBe('turn');
  });

  it('a touch shorter than 180 ms still sounds and glows 180 ms, then fades over 80 ms and goes dark 120 ms later', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), shell = turn.round.pattern[0], t = turn.now;
    const r = run(turn, [down([1, shell]), step(20), up(1), step(159)]);
    expect(kinds(r.events)).toEqual(['onset']);
    const rest = run(r.engine, [step(1), step(119)]);
    expect(rest.events).toEqual([{ kind: 'fade', at: t + 180, shell }]);
    const out = run(rest.engine, [step(1)]);
    expect(out.events).toEqual([{ kind: 'dark', at: t + 300, shell }]);
    expect(out.engine.note).toBeNull();
  });

  it('a held shell sings while held, fades over 80 ms on release and goes dark 120 ms after', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), shell = turn.round.pattern[0], t = turn.now;
    const r = run(turn, [down([1, shell]), step(700), up(1), step(79)]);
    expect(of(r.events, 'fade')).toEqual([{ kind: 'fade', at: t + 700, shell }]);
    expect(r.engine.note?.faded).toBe(true);
    expect(song3DLit(r.engine)).toBe(shell);
    const later = run(r.engine, [step(41)]);
    expect(later.events).toEqual([{ kind: 'dark', at: t + 820, shell }]);
    expect(later.engine.note).toBeNull();
  });

  it('a held shell sustains at most 1.5 s, and lifting later does nothing more', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), shell = turn.round.pattern[0], t = turn.now;
    const early = run(turn, [down([1, shell]), step(1499)]);
    expect(kinds(early.events)).toEqual(['onset']);
    const r = run(early.engine, [step(1), step(2000), up(1), step(1000)]);
    expect(r.events).toEqual([{ kind: 'fade', at: t + 1500, shell }, { kind: 'dark', at: t + 1620, shell }]);
  });

  it('a tap held across the next tap ends at once, and the new tap counts', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), [a, b] = turn.round.pattern, t = turn.now;
    const r = run(turn, [down([1, a]), step(300), down([2, b])]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }, { kind: 'cut', at: t + 300, shell: a }, { kind: 'onset', at: t + 300, shell: b, by: 'child', dot: 1 }, { kind: 'wave', at: t + 300 }]);
    // The song's last tap: the round moves to its next song, and lifting the first finger lets nothing go.
    expect(r.engine.round.song).toBe(1);
    expect(of(run(r.engine, [up(1), step(10)]).events, 'fade')).toEqual([]);
  });
});

describe('two hands and two fingers', () => {
  it('the 30 ms double contact: a touch-down on another shell within 30 ms of the last counted one is ignored', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), [a, b] = turn.round.pattern;
    for (const gap of [0, 1, 29, 30]) {
      const r = run(turn, [down([1, a]), step(gap), down([2, b])]);
      expect(r.engine.round.cursor, `${gap} ms`).toBe(1);
      expect(of(r.events, 'onset'), `${gap} ms`).toHaveLength(1);
    }
    const r = run(turn, [down([1, a]), step(31), down([2, b])]);
    expect(r.engine.round.cursor).toBe(2);
    expect(kinds(r.events)).toEqual(['onset', 'cut', 'onset']);
  });

  it('same-event order: of two touch-downs in one event, the first in its order counts and the other is ignored', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), [a, b] = turn.round.pattern;
    const r = song3DReduce(turn, down([1, a], [2, b]));
    expect(r.events).toEqual([{ kind: 'onset', at: turn.now, shell: a, by: 'child', dot: 0 }]);
    expect(r.engine.round.cursor).toBe(1);
    expect(r.engine.touches).toEqual([{ id: 1, shell: a }, { id: 2, shell: b }]);
    // The other way round, the first is the shell that isn't next, and that is the touch the engine answers.
    const flipped = song3DReduce(turn, down([2, b], [1, a]));
    expect(of(flipped.events, 'onset')).toEqual([{ kind: 'onset', at: turn.now, shell: b, by: 'child', dot: null }]);
    expect(flipped.engine.round.cursor).toBe(0);
  });

  it('the second finger on the held shell: ignored, and the note goes on until the last finger on that shell lifts', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), a = turn.round.pattern[0], t = turn.now;
    const r = run(turn, [down([1, a]), step(200), down([2, a]), step(200), up(1), step(300)]);
    expect(kinds(r.events)).toEqual(['onset']);
    expect(r.engine.round.cursor).toBe(1);
    expect(run(r.engine, [up(2)]).events).toEqual([{ kind: 'fade', at: t + 700, shell: a }]);
  });

  it('the second finger on a shell a turn finger still holds stays ignored after the 1.5 s sustain', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), a = turn.round.pattern[0];
    for (const at of [1499, 1500, 1700]) {
      const held = run(turn, [down([1, a]), step(at)]).engine, r = song3DReduce(held, down([2, a]));
      expect(r.events, `${at} ms`).toEqual([]);
      expect(r.engine.round, `${at} ms`).toBe(held.round);
      expect(r.engine.stage.kind, `${at} ms`).toBe('turn');
      expect(r.engine.touches, `${at} ms`).toEqual([{ id: 1, shell: a }, { id: 2, shell: a }]);
    }
    // Once every finger on it has lifted, the shell counts again.
    const lifted = run(turn, [down([1, a]), step(1700), up(1), step(100)]).engine;
    expect(of(song3DReduce(lifted, down([2, a])).events, 'onset')).toHaveLength(1);
  });

  it('slides: a finger sliding onto another shell does nothing, and its note lets go when it lifts', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), [a, b] = turn.round.pattern, t = turn.now;
    const held = run(turn, [down([1, a]), step(200)]).engine;
    const slid = song3DReduce(held, { type: 'move', touches: [{ id: 1, shell: b }] });
    expect(slid.engine).toBe(held);
    expect(slid.events).toEqual([]);
    expect(run(slid.engine, [step(100), up(1)]).events).toEqual([{ kind: 'fade', at: t + 300, shell: a }]);
  });

  it('a cancelled touch ends its note as a lift does', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), a = turn.round.pattern[0], t = turn.now;
    const r = run(turn, [down([1, a]), step(250), cancel(1), step(200)]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }, { kind: 'fade', at: t + 250, shell: a }, { kind: 'dark', at: t + 370, shell: a }]);
    expect(r.engine.touches).toEqual([]);
  });

  it('at most one note sounds: every onset ends the note before it, whatever is still sounding or glowing', () => {
    const turn = toTurn(createSong3DEngine(W6S, SEED)), [a, b] = turn.round.pattern;
    // b's touch-down lands while a's note is fading out after its release.
    const r = run(turn, [down([1, a]), step(200), up(1), step(40), down([2, b])]);
    expect(kinds(r.events)).toEqual(['onset', 'fade', 'cut', 'onset']);
    expect(r.engine.note?.shell).toBe(b);
  });

  it('touches the engine never saw, or shells off the beach, are ignored', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED));
    expect(song3DReduce(turn, up(55)).engine).toBe(turn);
    expect(song3DReduce(turn, down([1, 3])).engine).toBe(turn);
    expect(song3DReduce(turn, down([1, -1])).engine).toBe(turn);
    expect(song3DReduce(turn, down([1.5, 0])).engine).toBe(turn);
    const once = song3DReduce(turn, down([1, turn.round.pattern[0]])).engine;
    expect(song3DReduce(once, down([1, turn.round.pattern[1]])).engine).toBe(once);
  });
});

describe('Replay', () => {
  it('on the child\'s turn: the song again from note 1 after 0.5 s, counted once', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), shell = turn.round.pattern[0];
    const r = run(turn, [down([1, shell]), step(100), up(1), step(200), { type: 'replay' }]);
    expect(r.engine.round).toMatchObject({ phase: 'watch', cursor: 0, replays: 1, score: 0 });
    expect(validSong3DState(r.engine.round)).toBe(true);
    expect(song3DCanReplay(r.engine)).toBe(false);
    const t = r.engine.now, played = run(r.engine, [step(499)]);
    expect(of(played.events, 'onset')).toEqual([]);
    expect(run(played.engine, [step(1)]).events).toEqual([{ kind: 'onset', at: t + 500, shell, by: 'song', dot: 0 }]);
    const again = toTurn(played.engine);
    expect(again.round).toMatchObject({ phase: 'repeat', cursor: 0, replays: 1 });
  });

  it('a note still held when the replay starts is ended by Mina\'s first note', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), shell = turn.round.pattern[0];
    const r = run(turn, [down([1, shell]), { type: 'replay' }, step(500)]);
    expect(kinds(r.events)).toEqual(['onset', 'cut', 'onset']);
  });
});

describe('"In parts"', () => {
  it('is offered from 7 taps: World 5\'s longer tunes and Free Play, and nowhere else in the levels', () => {
    const w5 = createSong3DEngine(W5, SEED);
    const lengths: [number, boolean][] = [];
    let e = w5;
    for (let song = 0; song < song3DLevel('w5-8').units.length; song++) {
      e = toTurn(e);
      lengths.push([e.round.pattern.length, song3DCanOpenParts(e)]);
      e = rested(playSong(e));
    }
    expect(lengths).toEqual([[4, false], [6, false], [8, true], [10, true]]);
    let w6 = createSong3DEngine(W6, SEED);
    for (let song = 0; song < song3DLevel('w6-8').units.length; song++) {
      w6 = toTurn(w6);
      expect(song3DCanOpenParts(w6)).toBe(false);
      w6 = rested(playSong(w6));
    }
    expect(song3DCanOpenParts(toLength(createSong3DEngine(FREE, SEED), 6))).toBe(false);
    expect(song3DCanOpenParts(toLength(createSong3DEngine(FREE, SEED), 7))).toBe(true);
  });

  it('never opens by itself, and opens only on the child\'s turn', () => {
    const e = createSong3DEngine(W5, SEED), events: Song3DEvent[] = [];
    let x = e;
    for (let song = 0; song < song3DLevel('w5-8').units.length; song++) {
      x = toTurn(x, events);
      x = run(x, [step(20_000)]).engine;
      expect(x.stage.kind).toBe('turn');
      x = rested(playSong(x, events));
      expect(['rest', 'play', 'ending']).toContain(x.stage.kind);
    }
    expect(song3DReduce(createSong3DEngine(W5, SEED), { type: 'parts-open' }).engine.stage.kind).toBe('rest');
  });

  it('plays World 5\'s song one tune copy at a time, and Free Play three notes at a time', () => {
    let w5 = createSong3DEngine(W5, SEED);
    while (w5.round.pattern.length < 8) w5 = rested(playSong(toTurn(w5)));
    const tune = w5.round.pattern.slice(0, 4);
    expect(song3DParts(w5.round)).toEqual([tune, tune]);
    const free = toLength(createSong3DEngine(FREE, SEED), 8), p = free.round.pattern;
    expect(song3DParts(free.round)).toEqual([p.slice(0, 3), p.slice(3, 6), p.slice(6, 8)]);
  });

  it('plays the open part at the song\'s pace, lighting its own dots, and Next moves on and wraps', () => {
    const turn = toLength(createSong3DEngine(FREE, SEED), 8), p = turn.round.pattern;
    const opened = run(turn, [{ type: 'parts-open' }, { type: 'parts-next' }]).engine, t = opened.now;
    expect(opened.stage).toEqual({ kind: 'parts', part: 1, play: null });
    const r = run(opened, [{ type: 'parts-play' }]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: p[3], by: 'song', dot: 3 }]);
    // While a part plays, Next and Play wait; a tap does nothing.
    expect(song3DReduce(r.engine, { type: 'parts-next' }).engine).toBe(r.engine);
    const tapped = run(r.engine, [step(600), down([1, p[4]]), step(10), up(1)]);
    expect(of(tapped.events, 'onset')).toEqual([{ kind: 'onset', at: t + 500, shell: p[4], by: 'song', dot: 4 }]);
    const done = run(tapped.engine, [step(untilNext(tapped.engine)!)]).engine;
    expect(done.stage).toEqual({ kind: 'parts', part: 1, play: null });
    expect(done.round).toMatchObject({ phase: 'repeat', cursor: 0, replays: 0 });
    const wrapped = run(done, [{ type: 'parts-next' }, { type: 'parts-next' }]).engine;
    expect(wrapped.stage).toEqual({ kind: 'parts', part: 0, play: null });
  });

  it('closing it lets a playing part note go at once, so the pause before the replay is dark and quiet (Helper, 527 ms lit)', () => {
    const turn = toLength(createSong3DEngine(FREE, SEED, { helper: true }), 7), p = turn.round.pattern;
    const playing = run(turn, [{ type: 'parts-open' }, { type: 'parts-play' }]), t = turn.now;
    expect(playing.engine.stage.kind === 'parts' && playing.engine.stage.play?.pace).toEqual({ step: 620, lit: 527, dark: 93 });
    const lit = run(playing.engine, [step(200)]).engine;
    expect(song3DLit(lit)).toBe(p[0]);
    const closed = song3DReduce(lit, { type: 'parts-close' });
    expect(closed.events).toEqual([{ kind: 'fade', at: t + 200, shell: p[0] }, { kind: 'dark', at: t + 200, shell: p[0] }]);
    expect(song3DLit(closed.engine)).toBeNull();
    let x = closed.engine;
    for (let ms = 0; ms < 499; ms++) {
      const r = song3DReduce(x, step(1));
      expect(r.events, `${ms + 1} ms after closing`).toEqual([]);
      expect(song3DLit(r.engine)).toBeNull();
      x = r.engine;
    }
    expect(x.note).toBeNull();
    expect(song3DReduce(x, step(1)).events).toEqual([{ kind: 'onset', at: t + 700, shell: p[0], by: 'song', dot: 0 }]);
  });

  it('Finish is refused while it is open', () => {
    const open = run(toLength(createSong3DEngine(FREE, SEED), 7), [{ type: 'parts-open' }]).engine;
    expect(song3DReduce(open, { type: 'finish' }).engine).toBe(open);
    const playing = run(open, [{ type: 'parts-play' }, step(100)]).engine;
    expect(song3DReduce(playing, { type: 'finish' }).engine).toBe(playing);
  });

  it('closing it replays the whole song after 0.5 s, counting one Replay; opening counts nothing', () => {
    const turn = toLength(createSong3DEngine(FREE, SEED), 7), shell = turn.round.pattern[0];
    const tapped = run(turn, [down([1, shell]), step(50), up(1), step(500)]).engine;
    const opened = run(tapped, [{ type: 'parts-open' }, { type: 'parts-play' }, step(700)]).engine;
    expect(opened.round.replays).toBe(0);
    const closed = run(opened, [{ type: 'parts-close' }]).engine, t = closed.now;
    expect(closed.round).toMatchObject({ phase: 'watch', cursor: 0, replays: 1 });
    expect(validSong3DState(closed.round)).toBe(true);
    const r = run(closed, [step(500)]);
    expect(of(r.events, 'onset')).toEqual([{ kind: 'onset', at: t + 500, shell, by: 'song', dot: 0 }]);
    const again = toTurn(r.engine);
    expect(again.round).toMatchObject({ phase: 'repeat', cursor: 0, replays: 1 });
  });
});

describe('the idle glow', () => {
  it('glows Replay after 10 s on the child\'s turn with no tap', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), t = turn.now;
    const before = run(turn, [step(9_999)]).engine;
    expect(song3DIdle(before)).toBe(false);
    const r = run(before, [step(1)]);
    expect(r.events).toEqual([{ kind: 'idle', at: t + 10_000 }]);
    expect(song3DIdle(r.engine)).toBe(true);
  });

  it('a tap clears it, and the 10 s count again from that tap', () => {
    const turn = toTurn(createSong3DEngine(W6, SEED)), [a] = turn.round.pattern;
    const idle = run(turn, [step(12_000)]).engine, t = idle.now;
    const tapped = run(idle, [down([1, a]), step(50), up(1)]).engine;
    expect(song3DIdle(tapped)).toBe(false);
    const r = run(tapped, [step(9_949)]);
    expect(of(r.events, 'idle')).toEqual([]);
    expect(of(run(r.engine, [step(1)]).events, 'idle')).toEqual([{ kind: 'idle', at: t + 10_000 }]);
  });

  it('a touch that doesn\'t count leaves the count running', () => {
    const turn = toTurn(createSong3DEngine(W6, SEED)), [a, b] = turn.round.pattern, t = turn.now;
    const r = run(turn, [step(5_000), down([1, a]), step(5), down([2, b]), step(5), up(1, 2), step(4990)]);
    expect(of(r.events, 'idle')).toEqual([]);
    expect(r.engine.stage).toMatchObject({ kind: 'turn', quiet: t + 5_000 });
  });

  it('Replay and "In parts" end it, and the next turn counts afresh', () => {
    const turn = toLength(createSong3DEngine(FREE, SEED), 7);
    for (const leave of [[{ type: 'replay' }], [{ type: 'parts-open' }, { type: 'parts-close' }]] as const) {
      const idle = run(turn, [step(10_000)]).engine;
      expect(song3DIdle(idle)).toBe(true);
      const left = run(idle, [...leave]).engine;
      expect(song3DIdle(left)).toBe(false);
      const again = toTurn(left), r = run(again, [step(10_000)]);
      expect(r.events).toEqual([{ kind: 'idle', at: again.now + 10_000 }]);
    }
  });

  it('is suppressed with a listen-only dare chosen', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED, { listenOnly: true })), r = run(turn, [step(60_000)]);
    expect(r.events).toEqual([]);
    expect(song3DIdle(r.engine)).toBe(false);
  });

  it('is suppressed in Sound a Word and while the guide is on, and allowed otherwise', () => {
    expect(song3DIdleAllowed({ mode: 'level', listenOnly: false, guide: false })).toBe(true);
    expect(song3DIdleAllowed({ mode: 'free', listenOnly: false, guide: false })).toBe(true);
    expect(song3DIdleAllowed({ mode: 'word', listenOnly: false, guide: false })).toBe(false);
    expect(song3DIdleAllowed({ mode: 'level', listenOnly: false, guide: true })).toBe(false);
    expect(song3DIdleAllowed({ mode: 'level', listenOnly: true, guide: false })).toBe(false);
  });
});

describe('the score: +10 a tap, once, when a song finishes', () => {
  it('nothing while a song is played, then 10 for each of its taps when it finishes', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED)), [a, b] = turn.round.pattern;
    const one = run(turn, [down([1, a]), step(50), up(1), step(50)]).engine;
    expect(one.round.score).toBe(0);
    expect(run(one, [down([2, b])]).engine.round.score).toBe(20);
  });

  it('a cleared level holds every finished song\'s taps × 10', () => {
    let e = createSong3DEngine(W6, SEED);
    const taps: number[] = [];
    while (e.round.phase !== 'cleared') {
      e = toTurn(e);
      taps.push(e.round.pattern.length);
      e = playSong(e);
      if (e.round.phase !== 'cleared') e = rested(e);
    }
    expect(e.round.phase).toBe('cleared');
    expect(taps).toEqual([2, 3, 4, 5, 6]);
    expect(e.round.score).toBe(200);
    expect(validSong3DState(e.round)).toBe(true);
  });

  it('stops at 99,999,999', () => {
    expect(song3DAddScore(0, 24)).toBe(240);
    expect(song3DAddScore(99_999_000, 99)).toBe(99_999_990);
    expect(song3DAddScore(99_999_990, 1)).toBe(99_999_999);
    expect(song3DAddScore(99_999_990, 24)).toBe(99_999_999);
    expect(song3DAddScore(99_999_999, 24)).toBe(99_999_999);
  });

  const straight = () => run(playSong(toTurn(createSong3DEngine(FREE, SEED))), [up(1001)]).engine.round.score;

  it('Replay adds 0', () => {
    const turn = toTurn(createSong3DEngine(FREE, SEED)), a = turn.round.pattern[0];
    const r = run(turn, [down([1, a]), step(50), up(1), { type: 'replay' }]).engine;
    expect(r.round.score).toBe(0);
    expect(run(playSong(toTurn(r)), [up(1001)]).engine.round.score).toBe(straight());
  });

  it('a restart (Replay after part of the song) adds 0, and the song pays once when it finishes', () => {
    let e = toTurn(createSong3DEngine(FREE, SEED));
    for (let i = 0; i < 3; i++) e = toTurn(run(e, [down([1, e.round.pattern[0]]), step(50), up(1), { type: 'replay' }]).engine);
    expect(e.round.score).toBe(0);
    expect(e.round.replays).toBe(3);
    expect(run(playSong(e), [up(1001)]).engine.round.score).toBe(straight());
  });

  it('"In parts" adds 0', () => {
    const turn = toLength(createSong3DEngine(FREE, SEED), 7), score = turn.round.score;
    const r = run(turn, [{ type: 'parts-open' }, { type: 'parts-play' }, step(2000), { type: 'parts-next' }, { type: 'parts-play' }, step(2000), { type: 'parts-close' }]).engine;
    expect(r.round.score).toBe(score);
    expect(run(playSong(toTurn(r)), [up(1006)]).engine.round.score).toBe(score + 70);
  });

  it('an unfinished last song adds 0, and Free Play\'s Finish adds 0', () => {
    const turn = toLength(createSong3DEngine(FREE, SEED), 4), score = turn.round.score, [a, b] = turn.round.pattern;
    expect(score).toBe(50);
    const partway = run(turn, [down([1, a]), step(50), up(1), step(50), down([2, b]), step(50), up(2)]).engine;
    const r = song3DReduce(partway, { type: 'finish' });
    expect(r.events).toEqual([{ kind: 'end', at: partway.now, phase: 'stopped' }]);
    expect(r.engine.round).toMatchObject({ phase: 'stopped', score, cursor: 2 });
    expect(validSong3DState(r.engine.round)).toBe(true);
    // Finish during a rest keeps the finished songs, and nothing more.
    const resting = run(playSong(turn), [up(1003), step(10)]).engine;
    expect(resting.stage.kind).toBe('rest');
    const stopped = song3DReduce(resting, { type: 'finish' }).engine.round;
    expect(stopped).toMatchObject({ phase: 'stopped', score: score + 40, cursor: 0 });
    expect(validSong3DState(stopped)).toBe(true);
  });

  it('Free Play\'s Finish from every stage gives a valid stopped round, Helper off and on, however time is cut', () => {
    for (const helper of [false, true]) {
      const e = createSong3DEngine(FREE, SEED, { helper }), turn = toTurn(e), a = turn.round.pattern[0];
      const stages: [string, Song3DEngine][] = [
        ['opening', run(e, [step(100)]).engine],
        ['play', run(e, [step(2500)]).engine],
        ['turn', turn],
        ['hold', playSong(turn)],
        ['slip', run(turn, [down([1, other(turn, a)])]).engine],
      ];
      for (const [name, x] of stages) {
        const r = song3DReduce(x, { type: 'finish' });
        expect(r.engine.round.phase, `${name} Helper ${helper}`).toBe('stopped');
        expect(validSong3DState(r.engine.round), `${name} Helper ${helper}`).toBe(true);
      }
      // A Finish mid-playback reaches the same round whether the time before it came as one step or many.
      const whole = run(e, [step(2500), { type: 'finish' }, step(3000)]).engine;
      const cut = run(e, [step(1), step(1249), step(1250), { type: 'finish' }, step(1500), step(1500)]).engine;
      expect(cut).toEqual(whole);
    }
  });

  it('Finish is Free Play\'s alone, and does nothing once the round has ended', () => {
    const turn = toTurn(createSong3DEngine(W1, SEED));
    expect(song3DReduce(turn, { type: 'finish' }).engine).toBe(turn);
    const stopped = song3DReduce(toTurn(createSong3DEngine(FREE, SEED)), { type: 'finish' }).engine;
    expect(song3DReduce(stopped, { type: 'finish' }).engine).toBe(stopped);
  });
});

describe('the seams the engine\'s second part (SS1.04) fills', () => {
  it('a wrong tap answers like any tap and publishes the slip, which starts its timeline (tests/song-3d-slip.test.ts)', () => {
    const turn = toTurn(createSong3DEngine(FREE, SEED)), wrong = other(turn, turn.round.pattern[0]);
    const r = song3DReduce(turn, down([1, wrong]));
    expect(r.events).toEqual([{ kind: 'onset', at: turn.now, shell: wrong, by: 'child', dot: null }, { kind: 'slip', at: turn.now, shell: wrong, expected: turn.round.pattern[0] }]);
    expect(r.engine.stage).toMatchObject({ kind: 'slip', at: turn.now, shell: wrong, expected: turn.round.pattern[0] });
    expect(r.engine.round).toMatchObject({ slips: 1, replays: 0, score: turn.round.score });
    expect(validSong3DState(r.engine.round)).toBe(true);
    // The held wrong note lets go at 150 ms with the finger still down, and its glow goes out with it.
    expect(run(r.engine, [step(300), up(1), step(200)]).events.slice(0, 2)).toEqual([{ kind: 'fade', at: turn.now + 150, shell: wrong }, { kind: 'dark', at: turn.now + 150, shell: wrong }]);
  });

  it('Sound a Word is refused: it plays by its own rules', () => {
    expect(() => createSong3DEngine(song3DRules(song3DLevel('learn-1')), SEED)).toThrow(RangeError);
  });

  it('song3DStep is a time step', () => {
    const e = createSong3DEngine(W1, SEED);
    expect(song3DStep(e, 2400)).toEqual(song3DReduce(e, step(2400)));
    expect(song3DStep(e, 2400).events).toEqual([{ kind: 'onset', at: 2400, shell: e.round.pattern[0], by: 'song', dot: 0 }]);
    expect(song3DStep(e, -5).engine).toBe(e);
  });

  it('a step that isn\'t a whole number of milliseconds is ignored', () => {
    const e = createSong3DEngine(W1, SEED);
    for (const ms of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(song3DReduce(e, step(ms)).engine).toBe(e);
    expect(song3DReduce(e, step(0)).engine).toBe(e);
  });
});
