/**
 * The 3D Shell Song touch math (SS1.06; spec: "The 3D scene follows the layout", round 4 K1, "The
 * child's turn"; Testing Decisions, "Gesture seam"). Touch-downs are hit-tested against the layout's
 * rectangles on every row of the layout table with 3, 4, 5 and 6 shells: each shell, each gap
 * between shells, and touches outside every shell. Each finger keeps the shell it came down on, and
 * a raw event becomes one engine input in the event's order. The timing rules are the engine's.
 */
import { describe, expect, it } from 'vitest';
import { SONG3D_NO_FINGERS, song3DGesture, song3DGestureCancelAll, song3DShellAt, type Song3DFingers, type Song3DRawTouch } from '../src/arcade/games/shell-song/play/gesture';
import { song3DLayout, type Song3DRect } from '../src/arcade/games/shell-song/play/layout';
import { SONG3D_SHELL_COUNTS, SONG3D_TEXT_SIZES, SONG3D_WINDOWS } from './helpers/song-3d-windows';

const centre = (r: Song3DRect) => [r.x + r.width / 2, r.y + r.height / 2] as const;
const STEP = 0.5;

describe.each(SONG3D_WINDOWS.map(w => [w.name, w] as const))('%s', (_, w) => {
  it.each(SONG3D_TEXT_SIZES)('every shell, every gap and every outside touch resolves at %s× text', text => {
    for (const shells of SONG3D_SHELL_COUNTS) {
      const l = song3DLayout(w.width, w.height, w.insets, text, shells, 'world');
      const hits = l.shells.map(s => s.hit);
      // Each shell: its centre and every corner of its own touch area.
      l.shells.forEach((s, i) => {
        expect(song3DShellAt(hits, ...centre(s.area))).toBe(i);
        const { x, y, width, height } = s.area;
        for (const [px, py] of [[x, y], [x + width - STEP, y], [x, y + height - STEP], [x + width - STEP, y + height - STEP]]) expect(song3DShellAt(hits, px, py)).toBe(i);
      });
      // Each 8 pt gap beside a shell: its left half belongs to the left shell, its right half to the right.
      const tops = [...new Set(l.shells.map(s => s.area.y))];
      for (const top of tops) {
        const row = l.shells.map((s, i) => ({ s, i })).filter(o => o.s.area.y === top);
        for (let k = 0; k + 1 < row.length; k++) {
          const a = row[k], b = row[k + 1], from = a.s.area.x + a.s.area.width, y = centre(a.s.area)[1];
          for (let x = from; x < b.s.area.x; x += STEP) expect(song3DShellAt(hits, x, y), `${shells} shells, x ${x}`).toBe(x < from + 4 ? a.i : b.i);
        }
      }
      // The 12 pt gap between two rows: the upper half to the back row's shell above, the lower half to the front row's.
      if (tops.length === 2) {
        const gapTop = tops[0] + w.t;
        for (const front of l.shells.map((s, i) => ({ s, i })).filter(o => o.s.area.y === tops[1])) {
          const x = centre(front.s.area)[0];
          const back = l.shells.findIndex(s => s.area.y === tops[0] && s.hit.x <= x && x < s.hit.x + s.hit.width);
          for (let y = gapTop; y < tops[1]; y += STEP) expect(song3DShellAt(hits, x, y)).toBe(y < gapTop + 6 ? (back === -1 ? null : back) : front.i);
        }
        // Across the whole band of the two rows, every point under a hit is one shell's, with no dead strip.
        const fieldBottom = tops[1] + w.t;
        for (let y = tops[0]; y < fieldBottom; y += 3) {
          const rowHits = hits.filter(h => h.y <= y && y < h.y + h.height);
          const lo = Math.min(...rowHits.map(h => h.x)), hi = Math.max(...rowHits.map(h => h.x + h.width));
          // Fail on the first miss only: one expect per point made this grid take over a minute.
          for (let x = lo; x < hi; x += 1) if (song3DShellAt(hits, x, y) === null) expect.fail(`${shells} shells: a dead point at ${x}, ${y}`);
        }
      }
      // Outside every shell: the margins, the scene, the bar, the controls band and past the field's edges.
      const first = hits[0], last = hits[hits.length - 1];
      const fieldTop = Math.min(...hits.map(h => h.y)), fieldBottom = Math.max(...hits.map(h => h.y + h.height));
      const outside: [number, number][] = [
        [l.arena.x + 1, centre(l.shells[0].area)[1]],
        [l.arena.x + l.arena.width - 1, centre(l.shells[0].area)[1]],
        [first.x - STEP, centre(first)[1]],
        [last.x + last.width, centre(last)[1]],
        [centre(l.scene)[0], centre(l.scene)[1]],
        [centre(l.scene)[0], fieldTop - STEP],
        [centre(l.scene)[0], fieldBottom],
        [centre(l.bar)[0], centre(l.bar)[1]],
        [centre(l.controls)[0], centre(l.controls)[1]],
        [-10, -10],
      ];
      for (const [x, y] of outside) expect(song3DShellAt(hits, x, y), `${shells} shells at ${x}, ${y}`).toBeNull();
    }
  });
});

describe('a raw event becomes one engine input, in the event\'s order', () => {
  const w = SONG3D_WINDOWS.find(r => r.width === 375)!;
  const l = song3DLayout(w.width, w.height, w.insets, 1, 6, 'world');
  const hits = l.shells.map(s => s.hit);
  const at = (shell: number) => centre(l.shells[shell].area);
  const ev = (kind: Song3DRawTouch['kind'], ...points: [id: number, x: number, y: number][]): Song3DRawTouch => ({ kind, points: points.map(([id, x, y]) => ({ id, x, y })) });
  const run = (events: Song3DRawTouch[], start: Song3DFingers = SONG3D_NO_FINGERS) => {
    let fingers = start;
    const inputs = events.map(e => {
      const out = song3DGesture(fingers, hits, e);
      fingers = out.fingers;
      return out.input;
    });
    return { fingers, inputs };
  };

  it('a touch-down on a shell sends that finger and its shell', () => {
    const { fingers, inputs } = run([ev('down', [7, ...at(4)])]);
    expect(inputs).toEqual([{ type: 'down', touches: [{ id: 7, shell: 4 }] }]);
    expect(fingers).toEqual([{ id: 7, shell: 4 }]);
  });

  it('two touch-downs in one event go to the engine together, in the event\'s order', () => {
    expect(run([ev('down', [2, ...at(5)], [1, ...at(0)])]).inputs).toEqual([{ type: 'down', touches: [{ id: 2, shell: 5 }, { id: 1, shell: 0 }] }]);
  });

  it('a touch outside every shell is dropped, with everything that finger does later', () => {
    const scene = centre(l.scene);
    const { fingers, inputs } = run([ev('down', [3, ...scene]), ev('move', [3, ...at(1)]), ev('up', [3, 0, 0])]);
    expect(inputs).toEqual([null, null, null]);
    expect(fingers).toEqual([]);
    // In an event with a finger on a shell, only that one is sent.
    expect(run([ev('down', [3, ...scene], [4, ...at(2)])]).inputs).toEqual([{ type: 'down', touches: [{ id: 4, shell: 2 }] }]);
  });

  it('a finger keeps the shell it came down on, wherever it slides', () => {
    const { inputs } = run([ev('down', [1, ...at(0)]), ev('move', [1, ...at(3)]), ev('move', [1, ...centre(l.scene)])]);
    expect(inputs.slice(1)).toEqual([{ type: 'move', touches: [{ id: 1, shell: 0 }] }, { type: 'move', touches: [{ id: 1, shell: 0 }] }]);
  });

  it('a lift and a system cancel send the known fingers\' ids, and those fingers leave', () => {
    const down = run([ev('down', [1, ...at(0)], [2, ...at(1)], [3, ...at(2)])]);
    const lifted = run([ev('up', [2, 0, 0], [9, 0, 0])], down.fingers);
    expect(lifted.inputs).toEqual([{ type: 'up', ids: [2] }]);
    expect(lifted.fingers).toEqual([{ id: 1, shell: 0 }, { id: 3, shell: 2 }]);
    const cancelled = run([ev('cancel', [3, 0, 0])], lifted.fingers);
    expect(cancelled.inputs).toEqual([{ type: 'cancel', ids: [3] }]);
    expect(song3DGestureCancelAll(cancelled.fingers)).toEqual({ fingers: [], input: { type: 'cancel', ids: [1] } });
    expect(song3DGestureCancelAll(SONG3D_NO_FINGERS)).toEqual({ fingers: [], input: null });
  });

  it('a second touch-down from a finger already down keeps its first shell and is not sent again', () => {
    const { fingers, inputs } = run([ev('down', [1, ...at(0)]), ev('down', [1, ...at(5)], [1, ...at(4)])]);
    expect(inputs[1]).toBeNull();
    expect(fingers).toEqual([{ id: 1, shell: 0 }]);
    expect(run([ev('down', [1, ...at(0)], [1, ...at(5)])]).inputs).toEqual([{ type: 'down', touches: [{ id: 1, shell: 0 }] }]);
  });

  it('a second finger on the held shell is sent like any finger: the engine decides what it does', () => {
    const { fingers, inputs } = run([ev('down', [1, ...at(2)]), ev('down', [2, ...at(2)]), ev('up', [1, 0, 0])]);
    expect(inputs).toEqual([{ type: 'down', touches: [{ id: 1, shell: 2 }] }, { type: 'down', touches: [{ id: 2, shell: 2 }] }, { type: 'up', ids: [1] }]);
    expect(fingers).toEqual([{ id: 2, shell: 2 }]);
  });
});
