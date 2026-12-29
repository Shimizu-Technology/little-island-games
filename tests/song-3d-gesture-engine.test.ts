/**
 * The 3D Shell Song touch math end to end (SS1.06; spec: "The child's turn", round 5 nit 4; Testing
 * Decisions, "Gesture seam"). Raw touch points go through `play/gesture.ts` against the layout's
 * rectangles, and its output goes into the real song engine (SS1.03). Each of the two-finger rules is
 * the engine's; these tests check that what the gesture sends lets each one hold, on a two-row and a
 * one-row window: the 30 ms double contact, the first in an event, a new shell ending the held note, a
 * second finger on the held shell, a slide, a system cancel, and a touch outside every shell.
 */
import { describe, expect, it } from 'vitest';
import { SONG3D_NO_FINGERS, song3DGesture, type Song3DFingers, type Song3DRawTouch } from '../src/arcade/games/shell-song/play/gesture';
import { song3DLayout } from '../src/arcade/games/shell-song/play/layout';
import { createSong3DEngine, song3DReduce, type Song3DEngine, type Song3DEvent } from '../src/arcade/games/shell-song/song/engine';
import { song3DLevel, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { toTurn } from './helpers/song-3d-drive';
import { SONG3D_WINDOWS } from './helpers/song-3d-windows';

/** W6-1: six shells, opening on a 3-note song, so two taps never finish it. */
const RULES = song3DRules(song3DLevel('w6-1'));
const SEED = 4242;
const kinds = (events: readonly Song3DEvent[]) => events.map(e => e.kind);
const onsets = (events: readonly Song3DEvent[]) => events.filter(e => e.kind === 'onset');

/** A raw event, or a number of milliseconds passing. */
type Beat = Song3DRawTouch | number;
type Board = { engine: Song3DEngine; fingers: Song3DFingers };

describe.each(SONG3D_WINDOWS.filter(w => w.width === 320 || w.width === 568).map(w => [w.name, w] as const))('%s', (_, w) => {
  const layout = song3DLayout(w.width, w.height, w.insets, 1, 6, 'world');
  const hits = layout.shells.map(s => s.hit);
  /** The middle of a shell's touch area, or a point near its top-left corner, inside the same area. */
  const on = (shell: number, corner = false): [number, number] => {
    const a = layout.shells[shell].area;
    return corner ? [a.x + 2, a.y + 2] : [a.x + a.width / 2, a.y + a.height / 2];
  };
  const touch = (kind: Song3DRawTouch['kind'], ...points: [id: number, at: [number, number]][]): Song3DRawTouch => ({ kind, points: points.map(([id, [x, y]]) => ({ id, x, y })) });

  /** Plays beats through the gesture into the engine, collecting the engine's events and what the gesture sent. */
  function play(board: Board, beats: readonly Beat[]) {
    let { engine, fingers } = board;
    const events: Song3DEvent[] = [], sent: unknown[] = [];
    for (const beat of beats) {
      if (typeof beat === 'number') {
        const r = song3DReduce(engine, { type: 'step', ms: beat });
        engine = r.engine;
        events.push(...r.events);
        continue;
      }
      const g = song3DGesture(fingers, hits, beat);
      fingers = g.fingers;
      sent.push(g.input);
      if (!g.input) continue;
      const r = song3DReduce(engine, g.input);
      engine = r.engine;
      events.push(...r.events);
    }
    return { engine, fingers, events, sent };
  }

  const turn = toTurn(createSong3DEngine(RULES, SEED));
  const start: Board = { engine: turn, fingers: SONG3D_NO_FINGERS };
  const [a, b] = turn.round.pattern;
  const t = turn.now;

  it('the song opens on two different shells', () => expect(a).not.toBe(b));

  it('the 30 ms double contact: a second shell within 30 ms of the last counted touch-down is ignored', () => {
    for (const gap of [0, 1, 29, 30]) {
      const r = play(start, [touch('down', [1, on(a)]), gap, touch('down', [2, on(b)])]);
      expect(r.engine.round.cursor, `${gap} ms`).toBe(1);
      expect(onsets(r.events), `${gap} ms`).toHaveLength(1);
    }
    const r = play(start, [touch('down', [1, on(a)]), 31, touch('down', [2, on(b)])]);
    expect(r.engine.round.cursor).toBe(2);
    expect(kinds(r.events)).toEqual(['onset', 'cut', 'onset']);
  });

  it('first in the event\'s order: of two touch-downs in one event the first counts, the other is the ignored double contact', () => {
    const r = play(start, [touch('down', [1, on(a)], [2, on(b)])]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }]);
    expect(r.engine.round.cursor).toBe(1);
    // The other way round the first is the shell that isn't next, and that is the one the engine answers.
    const flipped = play(start, [touch('down', [2, on(b)], [1, on(a)])]);
    expect(onsets(flipped.events)).toEqual([{ kind: 'onset', at: t, shell: b, by: 'child', dot: null }]);
    expect(flipped.engine.round.cursor).toBe(0);
  });

  it('a new shell while one is held ends the held note at once and counts as the next tap', () => {
    const r = play(start, [touch('down', [1, on(a)]), 300, touch('down', [2, on(b)])]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }, { kind: 'cut', at: t + 300, shell: a }, { kind: 'onset', at: t + 300, shell: b, by: 'child', dot: 1 }]);
    expect(r.engine.round.cursor).toBe(2);
  });

  it('a second finger on the held shell is ignored, and the note goes on until the last finger on it lifts', () => {
    const r = play(start, [touch('down', [1, on(a)]), 200, touch('down', [2, on(a, true)]), 200, touch('up', [1, on(a)]), 300]);
    expect(kinds(r.events)).toEqual(['onset']);
    expect(r.engine.round.cursor).toBe(1);
    expect(play(r, [touch('up', [2, on(a, true)])]).events).toEqual([{ kind: 'fade', at: t + 700, shell: a }]);
  });

  it('a finger sliding onto another shell does nothing, and its note lets go when it lifts', () => {
    const held = play(start, [touch('down', [1, on(a)]), 200]);
    const slid = play(held, [touch('move', [1, on(b)])]);
    expect(slid.sent).toEqual([{ type: 'move', touches: [{ id: 1, shell: a }] }]);
    expect(slid.engine).toBe(held.engine);
    expect(slid.events).toEqual([]);
    // Lifting over the other shell lets go of the note it came down on.
    expect(play(slid, [100, touch('up', [1, on(b)])]).events).toEqual([{ kind: 'fade', at: t + 300, shell: a }]);
  });

  it('a touch the system cancels ends its note as a lift does', () => {
    const r = play(start, [touch('down', [1, on(a)]), 250, touch('cancel', [1, on(a)]), 200]);
    expect(r.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }, { kind: 'fade', at: t + 250, shell: a }, { kind: 'dark', at: t + 370, shell: a }]);
    expect(r.engine.touches).toEqual([]);
    expect(r.fingers).toEqual([]);
  });

  it('a touch outside every shell is dropped: it never reaches the engine, and never blocks a real tap', () => {
    const outside: [number, number] = [layout.scene.x + layout.scene.width / 2, layout.scene.y + layout.scene.height / 2];
    const r = play(start, [touch('down', [1, outside]), touch('move', [1, on(a)]), touch('up', [1, on(a)])]);
    expect(r.sent).toEqual([null, null, null]);
    expect(r.engine).toBe(turn);
    // First in its event's order, it still isn't the double contact: the shell touch after it counts.
    const both = play(start, [touch('down', [1, outside], [2, on(a)])]);
    expect(both.events).toEqual([{ kind: 'onset', at: t, shell: a, by: 'child', dot: 0 }]);
  });

  it('a touch-down in the gap between two shells plays the nearer one', () => {
    // Shells 0 and 1 sit side by side in the first row of both layouts, 8 pt apart.
    const left = layout.shells[0].area, right = layout.shells[1].area;
    expect([right.y, right.x - (left.x + left.width)]).toEqual([left.y, 8]);
    const y = left.y + left.height / 2;
    for (const [x, shell] of [[left.x + left.width + 3, 0], [left.x + left.width + 5, 1]] as const) {
      const r = play(start, [touch('down', [1, [x, y]])]);
      expect(onsets(r.events).map(e => e.kind === 'onset' && e.shell)).toEqual([shell]);
    }
  });

  it('a finger that came down outside the turn is ignored by the engine, whatever the gesture sends for it later', () => {
    const fresh: Board = { engine: createSong3DEngine(RULES, SEED), fingers: SONG3D_NO_FINGERS };
    // Down during the opening, before the song: the gesture tracks it, the engine ignores it.
    const early = play(fresh, [touch('down', [9, on(a)])]);
    expect(early.fingers).toEqual([{ id: 9, shell: a }]);
    expect(early.events).toEqual([]);
    const atTurn = toTurn(early.engine);
    expect(atTurn.touches).toEqual([]);
    const later = play({ engine: atTurn, fingers: early.fingers }, [touch('move', [9, on(b)]), touch('up', [9, on(b)]), touch('down', [1, on(a)])]);
    expect(later.events).toEqual([{ kind: 'onset', at: atTurn.now, shell: a, by: 'child', dot: 0 }]);
  });
});
