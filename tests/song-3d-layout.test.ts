/**
 * The 3D Shell Song layout (SS1.06; spec: "Screen layout", rulings H1, H2, J2, nits 5 and 6, round 4
 * K3; Testing Decisions, "View seam"). Every row of the spec's layout table, at 1× and the largest
 * text, with its safe insets and 3, 4, 5 and 6 shells. The table is copied in `helpers/song-3d-windows.ts`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SONG3D_SCREEN_BUTTONS, song3DButtonRows, song3DButtonWidth, song3DLayout, song3DLineHeight,
  type Song3DButton, type Song3DLayout, type Song3DRect, type Song3DScreen,
} from '../src/arcade/games/shell-song/play/layout';
import { SONG3D_SHELL_COUNTS, SONG3D_TEXT_SIZES, SONG3D_WINDOWS, type Song3DWindowRow } from './helpers/song-3d-windows';

const SCREENS: readonly Song3DScreen[] = ['world', 'world-parts', 'free', 'free-parts', 'parts-open', 'word'];
const lay = (w: Song3DWindowRow, text: number, shells: number, screen: Song3DScreen) => song3DLayout(w.width, w.height, w.insets, text, shells, screen);
const bottom = (r: Song3DRect) => r.y + r.height;
const right = (r: Song3DRect) => r.x + r.width;
const overlap = (a: Song3DRect, b: Song3DRect) => Math.max(0, Math.min(right(a), right(b)) - Math.max(a.x, b.x)) * Math.max(0, Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y));
const name = (w: Song3DWindowRow) => w.name;

/** Every rectangle a layout gives, the shells' and the picture screen's included. */
function rects(l: Song3DLayout): Song3DRect[] {
  const out = [l.bar, l.middle, l.hud.line, l.scene, l.field, l.controls, ...l.shells.flatMap(s => [s.area, s.hit])];
  const p = l.picture;
  if (p?.kind === 'stacked') out.push(...p.pictures, p.band);
  if (p?.kind === 'side') out.push(...p.pictures, p.region, p.column, ...p.buttons.map(b => b.rect));
  return out;
}

describe('the button widths (spec: "Button widths (model)")', () => {
  const SPEC: Record<Song3DButton, [number, number]> = {
    replay: [101, 116], 'in-parts': [92, 112], finish: [75, 90], 'this-part': [100, 123],
    'next-part': [100, 123], 'whole-song': [108, 134], 'hear-word': [201, 254], 'show-picture': [218, 276],
  };
  it.each(Object.entries(SPEC))('%s is %j at 1× and the largest text', (button, [one, largest]) => {
    expect(song3DButtonWidth(button as Song3DButton, 1)).toBe(one);
    expect(song3DButtonWidth(button as Song3DButton, 1.3)).toBe(largest);
    // The board's text stops growing at 1.3×.
    expect(song3DButtonWidth(button as Song3DButton, 2)).toBe(largest);
  });
  it('a line is 21 pt at 1× and 27 pt at the 1.3× cap', () => {
    expect([song3DLineHeight(1), song3DLineHeight(1.3), song3DLineHeight(3)]).toEqual([21, 27, 27]);
  });
});

describe.each(SONG3D_WINDOWS.map(w => [name(w), w] as const))('%s', (_, w) => {
  it.each(SONG3D_TEXT_SIZES)('matches the table at %s× text', text => {
    for (const shells of SONG3D_SHELL_COUNTS) for (const screen of [...SCREENS, 'picture' as const]) {
      const l = lay(w, text, shells, screen);
      expect({
        hud: l.hud.place, reserve: l.reserve, floor: l.sceneFloor, oneRow: l.candidates.oneRow, twoRows: l.candidates.twoRows,
        rows: l.rows, d: l.size, t: l.touch, scene: l.tableScene,
      }, `${shells} shells, ${screen}`).toEqual({
        hud: w.hud, reserve: w.reserve, floor: w.floor, oneRow: w.oneRow, twoRows: w.twoRows, rows: w.rows, d: w.d, t: w.t, scene: w.scene,
      });
      for (const s of l.shells) expect([s.area.width, s.area.height]).toEqual([w.d, w.t]);
    }
  });

  it('D, T, the reserve and the scene are the same at 1× and the largest text', () => {
    const pick = (l: Song3DLayout) => ({ d: l.size, t: l.touch, reserve: l.reserve, scene: l.tableScene, floor: l.sceneFloor });
    for (const shells of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) expect(pick(lay(w, 1.3, shells, screen))).toEqual(pick(lay(w, 1, shells, screen)));
  });

  it('the reserve is the most rows Free Play, "In parts" open or the picture screen needs at the largest text', () => {
    const room = w.width - w.insets.left - w.insets.right - 24;
    const most = Math.max(...(['free-parts', 'parts-open', 'picture'] as const).map(s => song3DButtonRows(SONG3D_SCREEN_BUTTONS[s], room, 1.3).length));
    expect(w.reserve).toBe(most > 1 ? 128 : 68);
    // It covers every screen at both text sizes.
    for (const text of SONG3D_TEXT_SIZES) for (const screen of SCREENS) expect(lay(w, text, 6, screen).controls.height).toBeLessThanOrEqual(w.reserve);
  });

  it.each(SONG3D_TEXT_SIZES)('every column adds up to the window at %s× text, and nothing sits outside the safe arena', text => {
    for (const shells of SONG3D_SHELL_COUNTS) for (const screen of [...SCREENS, 'picture' as const]) {
      const l = lay(w, text, shells, screen);
      const hud = w.hud === 'band' ? 28 : 0;
      // Top to bottom: inset, bar, HUD band, 8, scene, 8, field, 8, band, 8, inset.
      expect(w.insets.top + 48 + hud + 8 + l.scene.height + 8 + l.field.height + 8 + l.controls.height + 8 + w.insets.bottom).toBe(w.height);
      expect([l.scene.y, l.field.y, l.controls.y]).toEqual([w.insets.top + 48 + hud + 8, bottom(l.scene) + 8, bottom(l.field) + 8]);
      expect(w.insets.left + l.arena.width + w.insets.right).toBe(w.width);
      expect(l.scene.height).toBeGreaterThanOrEqual(w.floor);
      for (const r of rects(l)) {
        expect(r.y).toBeGreaterThanOrEqual(w.insets.top);
        // Nothing under the home indicator, and nothing under a side inset.
        expect(bottom(r)).toBeLessThanOrEqual(w.height - w.insets.bottom);
        expect(r.x).toBeGreaterThanOrEqual(w.insets.left);
        expect(right(r)).toBeLessThanOrEqual(w.width - w.insets.right);
      }
    }
  });

  it.each(SONG3D_TEXT_SIZES)('every shell row is centred with 8 pt gaps, at least 12 pt in, at %s× text', text => {
    for (const shells of SONG3D_SHELL_COUNTS) {
      const l = lay(w, text, shells, 'world');
      const byRow = new Map<number, Song3DRect[]>();
      for (const s of l.shells) byRow.set(s.area.y, [...(byRow.get(s.area.y) ?? []), s.area]);
      const counts = [...byRow.values()].map(r => r.length);
      expect(counts).toEqual(w.rows === 1 ? [shells] : ({ 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3] } as Record<number, number[]>)[shells]);
      for (const row of byRow.values()) {
        const span = right(row[row.length - 1]) - row[0].x;
        expect(span).toBe(row.length * w.d + (row.length - 1) * 8);
        expect(row[0].x - l.arena.x).toBeCloseTo(right(l.arena) - right(row[row.length - 1]), 9);
        expect(row[0].x - l.arena.x).toBeGreaterThanOrEqual(12);
        row.forEach((r, i) => i > 0 && expect(r.x - right(row[i - 1])).toBe(8));
      }
      const tops = [...byRow.keys()];
      if (tops.length === 2) expect(tops[1] - tops[0]).toBe(w.t + 12);
    }
  });

  it('the smallest touch area is at least 84 × 95 pt, and no two touch areas overlap', () => {
    for (const text of SONG3D_TEXT_SIZES) for (const shells of SONG3D_SHELL_COUNTS) {
      const l = lay(w, text, shells, 'world');
      for (const s of l.shells) {
        expect(s.area.width).toBeGreaterThanOrEqual(84);
        expect(s.area.height).toBeGreaterThanOrEqual(95);
      }
      l.shells.forEach((a, i) => l.shells.forEach((b, j) => i < j && expect(overlap(a.hit, b.hit)).toBe(0)));
    }
  });

  it('touch rectangles reach 4 pt into each gap beside them and 6 pt between rows, leaving no dead strip', () => {
    for (const text of SONG3D_TEXT_SIZES) for (const shells of SONG3D_SHELL_COUNTS) {
      const l = lay(w, text, shells, 'world');
      const rows = [...new Set(l.shells.map(s => s.area.y))];
      for (const s of l.shells) {
        const row = l.shells.filter(o => o.area.y === s.area.y);
        const i = row.indexOf(s), r = rows.indexOf(s.area.y);
        expect(s.area.x - s.hit.x).toBe(i > 0 ? 4 : 0);
        expect(right(s.hit) - right(s.area)).toBe(i < row.length - 1 ? 4 : 0);
        expect(s.area.y - s.hit.y).toBe(r > 0 ? 6 : 0);
        expect(bottom(s.hit) - bottom(s.area)).toBe(r < rows.length - 1 ? 6 : 0);
        // A neighbour's hit rectangle starts exactly where this one ends.
        if (i < row.length - 1) expect(row[i + 1].hit.x).toBe(right(s.hit));
      }
      // Within a row the hits tile the row's span; two rows' hits meet at the middle of the row gap.
      for (const top of rows) {
        const row = l.shells.filter(o => o.area.y === top);
        expect(row.reduce((sum, s) => sum + s.hit.width, 0)).toBe(right(row[row.length - 1].hit) - row[0].hit.x);
      }
      if (rows.length === 2) {
        const back = l.shells.filter(o => o.area.y === rows[0]), front = l.shells.filter(o => o.area.y === rows[1]);
        expect(bottom(back[0].hit)).toBe(front[0].hit.y);
      }
    }
  });

  it('a screen with fewer button rows than the reserve gives the spare 60 pt to its scene, and the shells sit just above its buttons', () => {
    for (const text of SONG3D_TEXT_SIZES) for (const shells of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const l = lay(w, text, shells, screen);
      const fewerShells = w.rows === 2 && shells === 3 ? w.t + 12 : 0;
      // Sound a Word keeps the table's scene on two-row windows (the lead's decision on PR #636).
      const keeps = screen === 'word' && w.rows === 2;
      expect(l.scene.height, `${shells} shells, ${screen}`).toBe(keeps ? w.scene : w.scene + (w.reserve - l.controls.height) + fewerShells);
      expect(Math.max(...l.shells.map(s => bottom(s.area)))).toBe(l.controls.y - 8);
    }
  });

  it('the dots and the HUD line sit in the bar\'s open middle, or the HUD line in its own band below the bar', () => {
    const l = lay(w, 1.3, 6, 'world');
    expect(l.middle.width).toBe(w.width - w.insets.left - w.insets.right - 132);
    expect(l.middle.x).toBe(w.insets.left + 66);
    expect(l.bar.height).toBe(48);
    if (w.hud === 'bar') {
      expect(l.middle.width).toBeGreaterThanOrEqual(360);
      // The 27 pt HUD line, 4 pt and one row of dots fit the 48 pt bar; a row of 24 dots fits the middle.
      expect(l.text.lineHeight + 4 + 10).toBeLessThanOrEqual(48);
      expect(l.dotRows).toBe(1);
      expect(24 * 10 + 23 * 5).toBeLessThanOrEqual(l.middle.width);
    } else {
      expect(l.middle.width).toBeLessThan(360);
      expect(l.hud.line).toEqual({ x: w.insets.left + 12, y: w.insets.top + 48, width: w.width - w.insets.left - w.insets.right - 24, height: 28 });
      expect(l.text.lineHeight).toBeLessThanOrEqual(28);
      expect(l.dotRows).toBe(2);
      expect(12 * 10 + 11 * 5).toBeLessThanOrEqual(l.middle.width);
    }
    // "Which picture?" beside the letter tiles takes 268 pt at the largest text.
    expect(l.hud.line.width).toBeGreaterThanOrEqual(268);
  });
});

describe('Sound a Word\'s scene is one height for the whole level (the lead\'s decision on PR #636)', () => {
  it.each(SONG3D_TEXT_SIZES)('on every two-row window its shell screen and picture screen share the table\'s scene, at %s× text', text => {
    for (const w of SONG3D_WINDOWS.filter(r => r.rows === 2)) {
      const shellScreen = lay(w, text, 3, 'word'), pictureScreen = lay(w, text, 3, 'picture');
      expect(shellScreen.scene, w.name).toEqual(pictureScreen.scene);
      expect(shellScreen.scene.height, w.name).toBe(w.scene);
      // The height left over stays in the field, and the shells sit just above Replay.
      expect(shellScreen.buttonRows).toEqual([['replay']]);
      expect(bottom(shellScreen.field)).toBe(shellScreen.controls.y - 8);
      expect(Math.max(...shellScreen.shells.map(s => bottom(s.area)))).toBe(shellScreen.controls.y - 8);
      expect([shellScreen.size, shellScreen.touch]).toEqual([w.d, w.t]);
    }
  });
  it.each(SONG3D_TEXT_SIZES)('a 3-shell world still gains T + 12 on two-row windows, and one-row windows lay Sound a Word out as a world, at %s× text', text => {
    for (const w of SONG3D_WINDOWS) {
      const world = lay(w, text, 3, 'world'), word = lay(w, text, 3, 'word');
      if (w.rows === 2) expect(world.scene.height, w.name).toBe(w.scene + w.t + 12 + (w.reserve - world.controls.height));
      else {
        expect(word, w.name).toEqual(world);
        expect(word.scene).toEqual(lay(w, text, 3, 'picture').scene);
      }
    }
  });
});

describe('the fullest screens on the two smallest windows, at the largest text', () => {
  const small = SONG3D_WINDOWS.find(w => w.width === 320)!, sideways = SONG3D_WINDOWS.find(w => w.width === 568)!;
  it('Free Play and "In parts" open take two rows on 320×568 and one on 568×320', () => {
    expect(lay(small, 1.3, 4, 'free-parts').buttonRows).toEqual([['replay', 'in-parts'], ['finish']]);
    expect(lay(small, 1.3, 4, 'parts-open').buttonRows).toEqual([['this-part', 'next-part'], ['whole-song']]);
    expect(lay(small, 1.3, 4, 'free-parts').controls.height).toBe(128);
    expect(lay(sideways, 1.3, 4, 'free-parts').buttonRows).toEqual([['replay', 'in-parts', 'finish']]);
    expect(lay(sideways, 1.3, 4, 'parts-open').buttonRows).toEqual([['this-part', 'next-part', 'whole-song']]);
    expect(lay(sideways, 1.3, 4, 'parts-open').controls.height).toBe(68);
  });
  it('the picture screen\'s buttons need two rows on the upright phones even at 1×, which is why their reserve is 128', () => {
    for (const w of SONG3D_WINDOWS.filter(r => r.hud === 'band')) {
      expect(song3DButtonRows(SONG3D_SCREEN_BUTTONS.picture, w.width - 24, 1)).toEqual([['hear-word'], ['show-picture']]);
    }
  });
});

describe('Sound a Word\'s picture screen (ruling J2, round 4 K3)', () => {
  it('stacks on 320×568: three 93 × 93 pictures in one row, the scene kept at 110', () => {
    const w = SONG3D_WINDOWS.find(r => r.width === 320)!;
    for (const text of SONG3D_TEXT_SIZES) {
      const l = lay(w, text, 3, 'picture');
      const p = l.picture!;
      expect(p.kind).toBe('stacked');
      if (p.kind !== 'stacked') return;
      expect(p.size).toBe(93);
      expect(p.pictures.map(r => [r.width, r.height])).toEqual([[93, 93], [93, 93], [93, 93]]);
      expect(right(p.pictures[2]) - p.pictures[0].x).toBe(3 * 93 + 16);
      expect(p.rows).toEqual([['hear-word'], ['show-picture']]);
      expect(p.band.height).toBe(128);
      expect(l.scene.height).toBe(110);
      expect(bottom(p.pictures[0])).toBeLessThanOrEqual(p.band.y - 8);
    }
  });

  it('a wrapped label takes 27 pt from the field, never the scene: both wrapped on 320×568 leave 148 ≥ 93', () => {
    const w = SONG3D_WINDOWS.find(r => r.width === 320)!;
    // Real labels wider than the 296 pt room.
    const wide = (b: Song3DButton, s: number) => (b === 'hear-word' || b === 'show-picture' ? 300 : song3DButtonWidth(b, s));
    const l = song3DLayout(w.width, w.height, w.insets, 1.3, 3, 'picture', { measure: wide });
    const p = l.picture!;
    if (p.kind !== 'stacked') throw new Error('not stacked');
    expect(p.wrapped).toEqual(['hear-word', 'show-picture']);
    expect(p.band.height).toBe(182);
    // field + 8 + band − 8 − word-button band = 202 + 8 + 128 − 8 − 182.
    expect(p.band.y - 8 - l.field.y).toBe(148);
    expect(p.size).toBe(93);
    expect(l.scene.height).toBe(110);
    const one = song3DLayout(w.width, w.height, w.insets, 1.3, 3, 'picture', { measure: (b, s) => (b === 'show-picture' ? 300 : song3DButtonWidth(b, s)) });
    if (one.picture?.kind !== 'stacked') throw new Error('not stacked');
    expect([one.picture.wrapped, one.picture.band.height]).toEqual([['show-picture'], 155]);
  });

  it('every two-row window stacks, with pictures of at least 88 pt and its scene unchanged', () => {
    for (const w of SONG3D_WINDOWS.filter(r => r.rows === 2)) for (const text of SONG3D_TEXT_SIZES) {
      const l = lay(w, text, 3, 'picture');
      const p = l.picture!;
      expect(p.kind, w.name).toBe('stacked');
      if (p.kind !== 'stacked') continue;
      const room = l.arena.width - 24;
      const region = l.field.height + 8 + w.reserve - 8 - p.band.height;
      expect(p.size, w.name).toBe(Math.min(Math.floor((room - 16) / 3), region, 196));
      expect(p.size).toBeGreaterThanOrEqual(88);
      expect(l.scene.height).toBe(w.scene);
      expect(l.size).toBe(w.d);
    }
  });

  // Pictures at 1× / the largest text (spec: "The other one-row windows").
  const SIDE: [number, number, number, number][] = [[568, 320, 131, 121], [667, 375, 164, 154], [844, 390, 192, 182], [932, 430, 196, 196], [900, 500, 196, 196], [800, 500, 196, 196]];
  it.each(SIDE)('%s×%s uses the side layout: pictures %s at 1× and %s at the largest text', (width, height, one, largest) => {
    const w = SONG3D_WINDOWS.find(r => r.width === width && r.height === height)!;
    for (const [text, size, column, button] of [[1, one, 125, 67], [1.3, largest, 156, 79]] as const) {
      const l = lay(w, text, 3, 'picture');
      const p = l.picture!;
      expect(p.kind).toBe('side');
      if (p.kind !== 'side') return;
      expect(p.size).toBe(size);
      expect(p.size).toBeGreaterThanOrEqual(88);
      expect(p.region.height).toBe(w.t + 8 + 68);
      expect(p.column.width).toBe(column);
      expect(p.buttons.map(b => [b.button, b.rect.width, b.rect.height])).toEqual([['hear-word', column, button], ['show-picture', column, button]]);
      expect(p.column.height).toBe(2 * button + 8);
      expect(p.column.height).toBeLessThanOrEqual(p.region.height);
      // Pictures, 8 pt apart, then 8 pt and the column, inside the 12 pt margins and side by side.
      expect(p.column.x - right(p.pictures[2])).toBe(8);
      expect(right(p.column) - p.pictures[0].x).toBe(3 * size + 16 + 8 + column);
      expect(p.pictures[0].x).toBeGreaterThanOrEqual(l.arena.x + 12);
      expect(right(p.column)).toBeLessThanOrEqual(right(l.arena) - 12);
      for (const r of [...p.pictures, p.column]) {
        expect(r.y).toBeGreaterThanOrEqual(bottom(l.scene) + 8);
        expect(bottom(r)).toBeLessThanOrEqual(bottom(p.region));
      }
      expect(bottom(p.region)).toBe(bottom(l.arena) - 8);
      expect(l.scene.height).toBe(w.scene);
      expect(l.size).toBe(w.d);
    }
  });

  it('568×320 adds up both ways: 48 + 8 + 67 + 8 + 181 + 8 = 320, and 12 + 3 × 131 + 16 + 8 + 125 + 12 = 566', () => {
    const w = SONG3D_WINDOWS.find(r => r.width === 568)!;
    const l = lay(w, 1, 3, 'picture');
    if (l.picture?.kind !== 'side') throw new Error('not side');
    expect([l.scene.height, l.picture.region.height]).toEqual([67, 181]);
    expect(48 + 8 + l.scene.height + 8 + l.picture.region.height + 8).toBe(320);
    expect(12 + right(l.picture.column) - l.picture.pictures[0].x + 12).toBe(566);
  });
});

describe('the shell-rectangle fixture (tests/fixtures/song-3d-layout-shells.json)', () => {
  const file = join('tests', 'fixtures', 'song-3d-layout-shells.json');
  const r = (q: Song3DRect) => [q.x, q.y, q.width, q.height];
  /** Each window's shell areas and hits on a world screen, which are the same at 1× and the largest text. */
  const build = () => ({
    note: 'Shell Song 3D layout (SS1.06): each window of the spec table, world screen (Replay), 1x and 1.3x alike. Rect = [x, y, width, height] in pt from the window top-left. Shells by slot: back row first, left to right.',
    windows: SONG3D_WINDOWS.map(w => ({
      window: `${w.width}x${w.height}`, insets: w.insets, d: w.d, t: w.t, rows: w.rows,
      shells: Object.fromEntries(SONG3D_SHELL_COUNTS.map(n => [n, lay(w, 1, n, 'world').shells.map(s => ({ area: r(s.area), hit: r(s.hit) }))])),
    })),
  });

  it('holds the layout\'s rectangles, the same at both text sizes', () => {
    for (const w of SONG3D_WINDOWS) for (const n of SONG3D_SHELL_COUNTS) expect(lay(w, 1.3, n, 'world').shells).toEqual(lay(w, 1, n, 'world').shells);
    // One line per window's shell count, so the file stays small and reads as a table.
    const { note, windows } = build();
    const text = `{"note": ${JSON.stringify(note)},\n"windows": [\n${windows.map(({ shells, ...head }) => `${JSON.stringify(head).slice(0, -1)}, "shells": {\n${Object.entries(shells).map(([n, list]) => `  "${n}": ${JSON.stringify(list)}`).join(',\n')}}}`).join(',\n')}\n]}\n`;
    expect(JSON.parse(text)).toEqual(build());
    if (process.env.LITTLE_ISLAND_WRITE_SONG_LAYOUT === '1') writeFileSync(file, text);
    expect(readFileSync(file, 'utf8')).toBe(text);
  });
});

describe('the layout\'s own limits', () => {
  it('on a tie in D the pick takes the larger T, then two rows (spec: "the larger D, then the larger T, then two rows")', () => {
    // No table window ties, so these are made up: 2400 pt wide caps both candidates' D at 180, and the height
    // decides T. Below 720 pt the two-row T is under 225 (one row's is 225), so one row; from 720 both are 225, so two.
    const none = { top: 0, bottom: 0, left: 0, right: 0 };
    const at = (height: number) => song3DLayout(2400, height, none, 1, 6, 'world');
    for (const [height, rows, touch] of [[670, 1, 225], [719, 1, 225], [720, 2, 225], [1200, 2, 225]] as const) {
      const l = at(height);
      expect({ height, rows: l.rows, d: l.size, t: l.touch }).toEqual({ height, rows, d: 180, t: touch });
    }
  });

  it('throws on a shell count outside 3–6', () => {
    const w = SONG3D_WINDOWS[0];
    for (const n of [2, 7, 4.5]) expect(() => lay(w, 1, n, 'world')).toThrow(RangeError);
  });
});
