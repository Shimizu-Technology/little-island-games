/**
 * SS1.12 (issue #611): the rendered layout view test for the 3D Shell Song board, Worlds 1–6 and Free Play (spec:
 * "Screen layout"; Testing Decisions, "View seam"; the SS1.06 lead note on #611). The real board is mounted on every one
 * of the 17 layout rows, inside its safe areas, at 1× and at the 1.3× cap, with 3, 4, 5 and 6 shells, and on the
 * fullest screens on 320×568 and 568×320 (Free Play's Replay, "In parts" and Finish, and "In parts" open). Every label
 * is laid out with the app's real Nunito ExtraBold, as on the device, and goes to the layout through `options.measure`.
 *
 * What is checked is what the board drew: its buttons, dots, HUD line, hearts, score and shell field, against the
 * 48 pt bar and its Back and Pause, the controls band and each other. No label is clipped, nothing overlaps, and `D × T`
 * is the same at both text sizes. Sound a Word's picture screen is SS1.20's board; its layout (`pictureLayout`) is
 * checked here at the layout seam with the same real measurement, as the lead note asks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { useLayoutEffect } from 'react';
import { act } from 'react-test-renderer';
import { wait } from './helpers/song-3d-audio';
import { hostsById, inside, measureArena, measureText, mountBoard, overlaps, rectOf, runtime, styleOf, textOf, type Mounted } from './helpers/song-3d-mounted';
import { nunitoWidth } from './helpers/nunito';
import { SONG3D_SHELL_COUNTS, SONG3D_TEXT_SIZES, SONG3D_WINDOWS, type Song3DWindowRow } from './helpers/song-3d-windows';
import type { Song3DLayout, Song3DRect } from '../src/arcade/games/shell-song/play/layout';
import type { Stage3DProps } from '../src/arcade/games/shell-song/scene/Stage3D';

type BoardStageProps = Omit<Stage3DProps, 'layout'> & { layout: Song3DLayout };
const stage = vi.hoisted(() => ({
  ready: true, real: false, last: null as BoardStageProps | null,
}));
vi.mock('react-native', async () => (await import('./helpers/song-3d-mounted')).reactNative);
vi.mock('react-native-svg', async () => (await import('./helpers/song-3d-mounted')).svg);
vi.mock('../src/components/Text', async () => (await import('./helpers/song-3d-mounted')).text);
vi.mock('../src/components/motion', async () => (await import('./helpers/song-3d-mounted')).motion);
vi.mock('../src/components/screenReader', async () => (await import('./helpers/song-3d-mounted')).screenReader);
vi.mock('../src/islander/active', async () => (await import('./helpers/song-3d-mounted')).islander);
vi.mock('../src/ui/fonts', async () => (await import('./helpers/song-3d-mounted')).fonts);
vi.mock('expo-haptics', async () => (await import('./helpers/song-3d-mounted')).haptics);
vi.mock('../src/components/feel', async original => (await import('./helpers/song-3d-mounted')).feelModule(original as () => Promise<object>));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (props: NonNullable<typeof runtime.gl>) => {
    runtime.gl = props;
    return null;
  },
}));
vi.mock('../src/arcade/games/shell-song/scene/Stage3D', async importOriginal => {
  const { Stage3D } = await importOriginal<typeof import('../src/arcade/games/shell-song/scene/Stage3D')>();
  return {
    Stage3D: (props: BoardStageProps) => {
      stage.last = props;
      const { onFirstDraw } = props;
      useLayoutEffect(() => { if (!stage.real && stage.ready) onFirstDraw?.(); }, [onFirstDraw]);
      return stage.real ? <Stage3D {...props}/> : null;
    },
  };
});
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));

const { song3DLevel } = await import('../src/arcade/games/shell-song/song/levels3d');
const { SONG3D_BUTTON_LABELS, SONG3D_SIDE_LINES, song3DLayout, song3DLineHeight } = await import('../src/arcade/games/shell-song/play/layout');
const { SONG3D_HEART, SONG3D_HEART_GAP } = await import('../src/arcade/games/shell-song/play/Board3D');
const { Song3DRun } = await import('../src/arcade/games/shell-song/play/run');

const LEVEL_OF: Record<number, string> = { 3: 'w1-1', 4: 'w2-1', 5: 'w3-1', 6: 'w3-5' };
const ExtraBold = (text: string, scale: number) => nunitoWidth(text, 15 * Math.min(scale, 1.3), '800ExtraBold');
const arenaOf = (row: Song3DWindowRow) => ({ width: row.width - row.insets.left - row.insets.right, height: row.height - row.insets.top - row.insets.bottom });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  Object.assign(runtime, { os: 'web', reader: false, reduced: false, fontScale: 1, nunito: true, felt: [], gl: null });
  stage.ready = true;
  stage.real = false;
  stage.last = null;
});
let board: Mounted | null = null;
afterEach(() => { board?.unmount(); board = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

async function mount(level: Parameters<typeof mountBoard>[0]['level'], row: Song3DWindowRow, scale: number, seed = 3, web = false) {
  runtime.fontScale = scale;
  board = await mountBoard({ level, seed, ...arenaOf(row) });
  measureText(board.tree, web);
  return board;
}
const tree = () => board!.tree;
const all = (id: string | RegExp) => hostsById(tree(), id);

/** Back and Pause, 44 pt each, 14 pt in from each edge of the 48 pt bar, as `ArcadeScreen.tsx` draws "controls". */
const barButtons = (l: Song3DLayout): Song3DRect[] => [
  { x: l.arena.x + 14, y: l.bar.y + 2, width: 44, height: 44 },
  { x: l.arena.x + l.arena.width - 58, y: l.bar.y + 2, width: 44, height: 44 },
];

/** Everything the board drew, checked against the bar, the band, the dots and each other. */
function checkDrawn(tag: string, scale: number): { faults: string[]; layout: Song3DLayout } {
  const faults: string[] = [];
  const l = stage.last!.layout;
  const fault = (m: string) => faults.push(`${tag}: ${m}`);
  const sides = barButtons(l);
  // The board's text size is the system's, capped at 1.3×.
  if (Math.abs(l.text.scale - Math.min(scale, 1.3)) > 1e-9) fault(`text scale ${l.text.scale}`);
  const line = song3DLineHeight(scale);

  const buttons = all(/^song3d-button-/).map(n => ({ id: String(n.props.testID).slice('song3d-button-'.length), rect: rectOf(n) }));
  if (!buttons.length) fault('no buttons drawn');
  for (const b of buttons) {
    if (!inside(b.rect, l.controls)) fault(`${b.id} ${JSON.stringify(b.rect)} outside the band ${JSON.stringify(l.controls)}`);
    // The label at the drawn size, its 12 pt each side and Replay's 20 + 6 pt icon, all inside the button.
    const label = SONG3D_BUTTON_LABELS[b.id as keyof typeof SONG3D_BUTTON_LABELS];
    const need = ExtraBold(label, scale) + 24 + (b.id === 'replay' ? 26 : 0);
    if (need > b.rect.width + 1e-6) fault(`"${label}" clipped: needs ${need.toFixed(1)} pt in ${b.rect.width}`);
    if (line > b.rect.height - 4) fault(`"${label}" ${line} pt line in a ${b.rect.height} pt button`);
    for (const c of buttons) if (c !== b && overlaps(b.rect, c.rect)) fault(`${b.id} overlaps ${c.id}`);
    for (const [i, s] of l.shells.entries()) if (overlaps(b.rect, s.hit)) fault(`${b.id} over shell ${i}`);
  }
  const labels = all(/^song3d-label-/).map(n => textOf(n));
  if (labels.length !== buttons.length) fault(`labels ${labels}`);

  const dots = all(/^song3d-dot-/).map(rectOf);
  for (const [i, d] of dots.entries()) {
    if (!inside(d, l.middle) || !inside(d, l.bar)) fault(`dot ${i} ${JSON.stringify(d)} outside the bar's middle`);
    for (const s of sides) if (overlaps(d, s)) fault(`dot ${i} under Back or Pause`);
    for (const [j, e] of dots.entries()) if (j > i && overlaps(d, e)) fault(`dots ${i} and ${j} overlap`);
  }

  const hud = rectOf(all('song3d-hud')[0]);
  if (l.hud.place === 'bar') { if (!inside(hud, l.middle)) fault(`HUD ${JSON.stringify(hud)} outside the bar's middle`); }
  else if (!inside(hud, l.hud.line) || hud.y < l.bar.y + l.bar.height) fault(`HUD ${JSON.stringify(hud)} outside its band`);
  if (line > hud.height) fault(`HUD line ${line} pt in ${hud.height}`);
  for (const d of dots) if (overlaps(d, hud)) fault('a dot under the HUD line');
  for (const s of sides) if (overlaps(hud, s)) fault('HUD under Back or Pause');
  // What the HUD line holds, at the drawn size, side by side: hearts on the left, the line in the middle, the score on the right.
  const pieces: Song3DRect[] = [];
  const hearts = all(/^song3d-heart-(on|off)$/).length;
  if (hearts) pieces.push({ x: hud.x, y: hud.y, width: hearts * (SONG3D_HEART + SONG3D_HEART_GAP), height: SONG3D_HEART });
  const text = all('song3d-hud-line')[0];
  if (text) { const w = ExtraBold(textOf(text), scale); pieces.push({ x: hud.x + (hud.width - w) / 2, y: hud.y, width: w, height: line }); }
  const score = all('song3d-score')[0];
  if (score) { const w = ExtraBold(textOf(score), scale); pieces.push({ x: hud.x + hud.width - w, y: hud.y, width: w, height: line }); }
  for (const [i, p] of pieces.entries()) {
    if (!inside({ ...p, height: Math.min(p.height, hud.height) }, hud)) fault(`HUD piece ${i} (${p.width.toFixed(1)} pt) clipped in ${hud.width}`);
    for (const [j, q] of pieces.entries()) if (j > i && overlaps(p, q)) fault(`HUD pieces ${i} and ${j} overlap`);
  }

  // The shells: the gesture surface sits on the field, every touch area inside it, above the band and below the scene.
  const field = rectOf(all('song3d-field')[0]);
  if (JSON.stringify(field) !== JSON.stringify(l.field)) fault(`field drawn at ${JSON.stringify(field)}, laid out at ${JSON.stringify(l.field)}`);
  for (const [i, s] of l.shells.entries()) {
    if (!inside(s.area, field)) fault(`shell ${i} outside its field`);
    if (s.area.y < l.scene.y + l.scene.height + 8 - 1e-6) fault(`shell ${i} in the scene`);
    if (overlaps(s.area, l.controls)) fault(`shell ${i} over the band`);
    if (overlaps(s.hit, l.bar) || (l.hud.place === 'band' && overlaps(s.hit, l.hud.line))) fault(`shell ${i} under the bar or HUD band`);
  }
  if (l.scene.height < l.sceneFloor) fault(`scene ${l.scene.height} below its floor ${l.sceneFloor}`);
  // Everything inside the arena, so nothing sits under the home indicator.
  for (const r of [...buttons.map(b => b.rect), ...dots, hud, field]) if (!inside(r, l.arena)) fault(`${JSON.stringify(r)} outside the arena`);
  return { faults, layout: l };
}

describe('the 17 layout rows, at 1× and 1.3×, with 3, 4, 5 and 6 shells', () => {
  it('draws every world with no clipped label, no overlap, and the same D × T at both text sizes', async () => {
    const faults: string[] = [];
    for (const row of SONG3D_WINDOWS) {
      for (const shells of SONG3D_SHELL_COUNTS) {
        const sizes: string[] = [];
        for (const scale of SONG3D_TEXT_SIZES) {
          await mount(song3DLevel(LEVEL_OF[shells] as never), row, scale);
          const { faults: f, layout } = checkDrawn(`${row.name} ${shells} shells ${scale}×`, scale);
          faults.push(...f);
          sizes.push(`${layout.size}×${layout.touch} scene ${layout.tableScene}`);
          // The spec's own figures for this row.
          if (layout.size !== row.d || layout.touch !== row.t || layout.reserve !== row.reserve) faults.push(`${row.name} ${shells} ${scale}×: D×T ${layout.size}×${layout.touch} reserve ${layout.reserve}, table ${row.d}×${row.t} ${row.reserve}`);
          board!.unmount(); board = null;
        }
        if (new Set(sizes).size !== 1) faults.push(`${row.name} ${shells}: D × T changes with the text size: ${sizes}`);
      }
    }
    expect(faults).toEqual([]);
  });

  it('draws Free Play\'s hearts, score, Replay and Finish on every row at both text sizes', async () => {
    const faults: string[] = [];
    for (const row of SONG3D_WINDOWS) for (const scale of SONG3D_TEXT_SIZES) {
      await mount('endless', row, scale);
      faults.push(...checkDrawn(`${row.name} Free Play ${scale}×`, scale).faults);
      expect(all(/^song3d-button-/).map(n => n.props.testID)).toEqual(['song3d-button-replay', 'song3d-button-finish']);
      board!.unmount(); board = null;
    }
    expect(faults).toEqual([]);
  });
});

/** Free Play played up to its first 7-tap song, the child's turn on it: Replay, "In parts" and Finish. */
async function freePlayAtSeven() {
  const pass = (ms: number) => act(async () => { await wait(ms); });
  const phase = () => stage.last!.read().phase;
  let id = 1;
  for (let guard = 0; guard < 40; guard++) {
    const seen: number[] = [];
    let last = -1;
    for (let t = 0; t < 20_000 && phase() !== 'turn'; t += 10) {
      const lit = stage.last!.read().shells?.findIndex(s => s?.light === 'lit') ?? -1;
      if (phase() === 'playback' && lit >= 0 && lit !== last) seen.push(lit);
      last = lit;
      await pass(10);
    }
    if (seen.length >= 7) return;
    for (const shell of seen) {
      const a = stage.last!.layout.shells[shell].area, field = stage.last!.layout.field, surface = all('song3d-touch')[0];
      const e = (kind: string) => ({ pointerId: id, clientX: a.x + a.width / 2, clientY: a.y + a.height / 2, button: 0, preventDefault() {}, currentTarget: { getBoundingClientRect: () => ({ left: field.x, top: field.y }), setPointerCapture() {} }, kind });
      act(() => surface.props.onPointerDown(e('down')));
      await pass(200);
      act(() => all('song3d-touch')[0].props.onPointerUp(e('up')));
      id++;
      await pass(120);
    }
  }
  throw new Error('Free Play never reached 7 taps');
}

describe('the fullest screens on 320×568 and 568×320, with real text', () => {
  const rows = SONG3D_WINDOWS.filter(r => (r.width === 320 && r.height === 568) || (r.width === 568 && r.height === 320));
  // `web`: the labels' widths come back as the web reports them, in whole points, rounded to the nearest. "Finish"
  // (42.4 pt) then reads 42, and without the measurer's half-point slack it was cut to "Fini…" at 1.3× on 568×320.
  it('fits Free Play\'s three buttons and "In parts" open, unclipped and apart, at 1× and 1.3×, with exact and whole-point widths', async () => {
    const faults: string[] = [];
    const sizes: Record<string, Set<string>> = {};
    for (const web of [false, true]) for (const row of rows) for (const scale of SONG3D_TEXT_SIZES) {
      await mount('endless', row, scale, 11, web);
      await freePlayAtSeven();
      expect(all(/^song3d-button-/).map(n => n.props.testID)).toEqual(['song3d-button-replay', 'song3d-button-in-parts', 'song3d-button-finish']);
      const free = checkDrawn(`${row.name} Free Play 3 buttons ${scale}×${web ? ' (web widths)' : ''}`, scale);
      faults.push(...free.faults);
      (sizes[row.name] ??= new Set()).add(`${free.layout.size}×${free.layout.touch}`);
      // 568×320 keeps them in one row; 320×568 wraps Finish below at the largest text, in the reserved band.
      if (row.width === 568 && free.layout.buttonRows.length !== 1) faults.push(`${row.name} ${scale}×: Free Play wrapped`);
      act(() => all('song3d-button-in-parts')[0].props.onPress());
      expect(all(/^song3d-button-/).map(n => n.props.testID)).toEqual(['song3d-button-this-part', 'song3d-button-next-part', 'song3d-button-whole-song']);
      const open = checkDrawn(`${row.name} "In parts" open ${scale}×${web ? ' (web widths)' : ''}`, scale);
      faults.push(...open.faults);
      expect(textOf(all('song3d-hud-line')[0])).toBe('Part 1 of 3');
      (sizes[row.name] ??= new Set()).add(`${open.layout.size}×${open.layout.touch}`);
      board!.unmount(); board = null;
    }
    expect(faults).toEqual([]);
    for (const [name, s] of Object.entries(sizes)) expect([...s], name).toHaveLength(1);
  });
});

describe('Sound a Word\'s picture screen layout on 568×320 with real measurement (SS1.06 lead note)', () => {
  const row = SONG3D_WINDOWS.find(r => r.width === 568 && r.height === 320)!;
  const measure = (b: keyof typeof SONG3D_BUTTON_LABELS, s: number) => Math.ceil(ExtraBold(SONG3D_BUTTON_LABELS[b], s) - 1e-9) + 24 + (b === 'replay' ? 26 : 0);
  const measureLine = (t: string, s: number) => ExtraBold(t, s);
  it.each(SONG3D_TEXT_SIZES)('keeps D at 84 and the reserve at 68, and sizes the side column and region from the measured text and band, at %s×', scale => {
    const l = song3DLayout(row.width, row.height, row.insets, scale, 3, 'picture', { measure, measureLine });
    // The two word buttons measure 486 pt at 1.3× together, inside the 544 pt room, so the reserve doesn't flip.
    expect(measure('hear-word', 1.3) + 8 + measure('show-picture', 1.3)).toBeLessThanOrEqual(544);
    expect([l.size, l.touch, l.reserve]).toEqual([84, 105, 68]);
    const p = l.picture!;
    if (p.kind !== 'side') throw new Error('568×320 uses the side layout');
    // The region is the field, the gap and the measured band; the column is the widest measured line plus 24 pt.
    expect(p.region.height).toBe(l.touch + 8 + l.controls.height);
    const widest = Math.max(...SONG3D_SIDE_LINES.map(t => measureLine(t, scale)));
    expect(p.column.width).toBe(Math.ceil(widest - 1e-9) + 24);
    for (const t of SONG3D_SIDE_LINES) expect(measureLine(t, scale) + 24, t).toBeLessThanOrEqual(p.column.width);
    for (const b of p.buttons) {
      expect(inside(b.rect, p.column)).toBe(true);
      expect(2 * song3DLineHeight(scale) + 25).toBeLessThanOrEqual(b.rect.height);
    }
    expect(p.size).toBeGreaterThanOrEqual(88);
    for (const r of [...p.pictures, p.column]) { expect(inside(r, p.region)).toBe(true); expect(inside(r, l.arena)).toBe(true); }
    for (const pic of p.pictures) expect(overlaps(pic, p.column)).toBe(false);
    expect(l.scene.height).toBeGreaterThanOrEqual(64);
  });

  it('makes the region follow the measured band when the band is taller', () => {
    // Labels measured far wider than the model's: the pair no longer fits one 544 pt row, so the band is 128.
    const wide = (b: keyof typeof SONG3D_BUTTON_LABELS, s: number) => (b === 'hear-word' || b === 'show-picture' ? 300 : measure(b, s));
    const letters = song3DLayout(row.width, row.height, row.insets, 1, 3, 'word', { measure: wide, measureLine });
    const l = song3DLayout(row.width, row.height, row.insets, 1, 3, 'picture', { measure: wide, measureLine });
    expect(l.reserve).toBe(128);
    expect(l.scene).toEqual(letters.scene);
    const p = l.picture!;
    if (p.kind !== 'side') throw new Error('side layout');
    expect(p.region.height).toBe(l.touch + 8 + 128);
  });
});

describe('rendered Sound a Word pictures and controls', () => {
  const level = song3DLevel('learn-1');
  const word = level.word!;
  const pass = (ms: number) => act(async () => { await wait(ms); });
  async function reachPictures() {
    await pass(12000);
    for (const slot of [0, 1, 2]) {
      act(() => all(`song3d-reader-shell-${slot}`)[0].props.onPress());
      await pass(300);
    }
  }

  it('fits the pictures and HUD on all supported windows, measuring the four compact layouts in real text', async () => {
    runtime.reader = true;
    for (const row of SONG3D_WINDOWS) for (const scale of SONG3D_TEXT_SIZES) {
      await mount(level, row, scale);
      const initial = stage.last!.layout;
      await reachPictures();
      const layout = stage.last!.layout;
      const picture = layout.picture!;
      expect(picture.kind, row.name).toBe(layout.rows === 1 ? 'side' : 'stacked');
      expect(layout.scene, row.name).toEqual(initial.scene);
      expect(layout.scene.height, row.name).toBeGreaterThanOrEqual(64);
      expect([layout.size, layout.touch], row.name).toEqual([initial.size, initial.touch]);
      const cards = all(/^song3d-picture-\d$/).map(rectOf), controls = all(/^song3d-button-/).map(rectOf);
      expect(cards).toHaveLength(3);
      expect(controls).toHaveLength(2);
      for (const card of cards) {
        expect(card.width, row.name).toBeGreaterThanOrEqual(88);
        expect(card.height).toBe(card.width);
      }
      if (picture.kind === 'stacked') for (const [slot, card] of cards.entries()) {
        expect(card.y + card.height + 8, row.name).toBe(picture.band.y);
        const shell = initial.shells[slot].area;
        const centreShift = Math.abs(card.y + card.height / 2 - (shell.y + shell.height / 2));
        expect(centreShift, row.name).toBeLessThanOrEqual((initial.touch - card.height) / 2 + 60);
      }
      for (const [i, r] of [...cards, ...controls].entries()) {
        expect(inside(r, layout.arena)).toBe(true);
        expect(overlaps(r, layout.scene)).toBe(false);
        for (const rest of [...cards, ...controls].slice(i + 1)) expect(overlaps(r, rest)).toBe(false);
      }
      const labels = all(/^song3d-label-/);
      for (const [i, label] of labels.entries()) {
        const lines = textOf(label).split('\n');
        if (picture.kind === 'side') expect(lines).toHaveLength(2);
        for (const t of lines) expect(ExtraBold(t, scale) + 24).toBeLessThanOrEqual(controls[i].width);
      }
      const hud = rectOf(all('song3d-hud')[0]);
      const tiles = textOf(all('song3d-letter-tiles')[0]);
      expect(tiles).toBe(word.split('').join(' · '));
      expect(ExtraBold(tiles, scale) + tiles.length * 2 + 16 + ExtraBold('Which picture?', scale)).toBeLessThanOrEqual(hud.width);
      expect(all(/^song3d-dot-/)).toHaveLength(0);
      if (row.width === 320 && row.height === 568) expect(cards[0].width).toBe(93);
      if (row.width === 568 && row.height === 320) expect(layout.scene.height).toBe(67);
      board!.unmount();
      board = null;
    }
  });

  it('fades a wrong picture, keeps it faded on turn and lets the keyboard choose a remaining picture', async () => {
    runtime.reader = true;
    const keys = new EventTarget();
    vi.stubGlobal('window', keys);
    const portrait = SONG3D_WINDOWS.find(r => r.width === 320)!;
    await mount(level, portrait, 1.3);
    await reachPictures();
    const cards = () => all(/^song3d-picture-\d$/);
    const wrong = cards().findIndex(p => p.props.accessibilityLabel !== `Word picture: ${word}`);
    act(() => cards()[wrong].props.onPress());
    expect(styleOf(cards()[wrong]).opacity).toBeLessThan(1);
    expect(textOf(all('song3d-hud-line')[0])).toBe('Hear it again.');
    expect(cards().some(n => n.props.accessibilityState.selected)).toBe(false);
    const eventsBeforeTurn = board!.audio.calls.length;
    board!.update({ width: 568, height: 320 });
    expect(stage.last!.layout.picture?.kind).toBe('side');
    expect(styleOf(cards()[wrong]).opacity).toBeLessThan(1);
    expect(textOf(all('song3d-hud-line')[0])).toBe('Hear it again.');
    await pass(12000);
    expect(board!.audio.calls).toHaveLength(eventsBeforeTurn);

    act(() => all('song3d-button-show-picture')[0].props.onPress());
    expect(textOf(all('song3d-hud-line')[0])).toBe(`Blend it: ${word}.`);
    const right = cards().findIndex(p => p.props.accessibilityState.selected);
    expect(cards()[right].props.accessibilityLabel).toBe(`Word picture: ${word}`);
    const key = String(right + 1);
    act(() => { keys.dispatchEvent(Object.assign(new Event('keydown'), { key, code: `Digit${key}` })); });
    await pass(1200);
    expect(board!.results).toEqual([[expect.objectContaining({ stars: 3 }), true]]);
  });
});

describe('the hidden label measurer, as the web lays it out', () => {
  // react-native-web gives a one-line Text `max-width: 100%`: inside a box narrower than the words, the label is
  // measured at the box's width, not its own. A measurer with no width measured every label as 0 in the web export,
  // and the band drew Replay as a bare 50 pt icon. Its box must be wider than every measured text.
  it('lays every measured text out in a box wider than the text, so the band gets each label\'s real width', async () => {
    await mount(song3DLevel('w1-1'), SONG3D_WINDOWS.find(r => r.width === 390)!, 1);
    const [box] = all('song3d-measurer');
    const style = styleOf(box) as { width?: number };
    const texts = all(/^song3d-measure-/);
    expect(texts.length).toBe(new Set([...Object.values(SONG3D_BUTTON_LABELS), ...SONG3D_SIDE_LINES]).size);
    const widest = Math.max(...texts.map(t => ExtraBold(textOf(t), 1)));
    expect(widest).toBeGreaterThan(160);
    for (const t of texts) expect(t.props.numberOfLines).toBe(1);
    expect(style.width ?? 0).toBeGreaterThan(widest * 2);
  });
});

describe('the labels and the font they are drawn in', () => {
  // A round keeps its measured fallback if Nunito loads after it opens.
  const opacity = (id: string) => (styleOf(all(id)[0]) as { opacity?: number }).opacity ?? 1;
  const labels = () => all(/^song3d-label-/).map(n => n.props.testID as string);
  it('measures the opening font before play and keeps it when Nunito loads mid-round', async () => {
    const row = SONG3D_WINDOWS.find(r => r.width === 568 && r.height === 320)!;
    runtime.fontScale = 1.3;
    runtime.nunito = false;
    board = await mountBoard({ level: 'endless', seed: 11, ...arenaOf(row) });
    expect(labels()).toEqual([]);
    measureText(board.tree, false, 0.9);
    for (const id of labels()) expect(opacity(id), `${id} measured in the system font`).toBe(1);
    await freePlayAtSeven();
    expect(labels()).toEqual(['song3d-label-replay', 'song3d-label-in-parts', 'song3d-label-finish']);
    const before = all(/^song3d-button-/).map(rectOf);
    runtime.nunito = true;
    board.update({});
    expect(all(/^song3d-button-/).map(rectOf)).toEqual(before);
    for (const id of labels()) expect(opacity(id), `${id} keeps the measured fallback`).toBe(1);
  });

  it('takes a 0-wide layout pass as no measurement: the labels stay invisible until real widths come in', async () => {
    const row = SONG3D_WINDOWS.find(r => r.width === 568 && r.height === 320)!;
    runtime.fontScale = 1.3;
    board = await mountBoard({ level: 'endless', seed: 11, ...arenaOf(row) });
    act(() => {
      for (const n of all(/^song3d-measure-/)) n.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 0 } } });
    });
    expect(labels()).toEqual([]);
    measureText(board.tree);
    for (const id of labels()) expect(opacity(id), `${id} measured`).toBe(1);
    expect(checkDrawn('568×320 after a 0-wide pass 1.3×', 1.3).faults).toEqual([]);
  });
});

it('starts the opening clock after the measured shore draws, without a rotate on the first size', async () => {
  const apply = vi.spyOn(Song3DRun.prototype, 'apply');
  try {
    stage.ready = false;
    const width = 393, height = 759;
    board = await mountBoard({ level: song3DLevel('w1-1'), width, height: height - 62 });
    await wait(2500);
    expect(board.audio.calls).toEqual([]);
    measureArena(board.tree, { width, height });
    expect(stage.last).toBeNull();
    await wait(2500);
    expect(board.audio.calls).toEqual([]);
    measureText(board.tree, false, 1, false);
    expect(stage.last!.layout.window).toEqual({ width, height });
    await wait(1900);
    expect(board.audio.calls).toEqual([]);
    act(() => stage.last!.onFirstDraw!());
    const readyAt = Date.now();
    await wait(2399);
    expect(board.audio.calls).toEqual([]);
    await wait(1);
    expect(board.audio.calls.find(call => call.key.startsWith('song3d-voice-'))?.t).toBe(readyAt + 2400);
    expect(apply).not.toHaveBeenCalledWith({ type: 'rotate' });
  } finally {
    apply.mockRestore();
  }
});

it('waits through the first iOS presentation report before showing controls or starting Song 1', async () => {
  runtime.os = 'ios';
  stage.real = true;
  let presented = 0;
  const getPresentedFrames = vi.fn(() => ({ presented, times: [] }));
  vi.stubGlobal('expo', { modules: { ExpoGL: { getFramesDrawn: () => 2, getPresentedFrames } } });
  await mount(song3DLevel('w1-1'), SONG3D_WINDOWS.find(row => row.width === 390)!, 1);
  const renderer = { render() {}, getContext: () => ({ contextId: 7 }) } as unknown as WebGLRenderer;
  const draw = () => act(() => runtime.gl!.onFrame(renderer, 390, 763, 1 / 60));
  draw();
  draw();
  await act(async () => { await wait(3999); });
  expect(all('song3d-hud')).toEqual([]);
  expect(all('song3d-button-replay')).toEqual([]);
  expect(stage.last!.read().clock).toBe(0);
  expect(board!.audio.calls).toEqual([]);

  await wait(1);
  // Expo has handed one full frame to the native layer, but the recording still shows the shared beach.
  presented = 1;
  draw();
  await wait(950);
  expect(all('song3d-hud')).toEqual([]);
  expect(all('song3d-button-replay')).toEqual([]);
  expect(stage.last!.read().clock).toBe(0);
  expect(board!.audio.calls).toEqual([]);

  presented = 2;
  const readyAt = Date.now();
  draw();
  expect(all('song3d-hud')).toHaveLength(1);
  expect(all('song3d-button-replay')).toHaveLength(1);
  expect(getPresentedFrames.mock.calls).toEqual([[7], [7], [7], [7]]);
  draw();
  expect(getPresentedFrames).toHaveBeenCalledTimes(4);
  await wait(2399);
  expect(board!.audio.calls).toEqual([]);
  await wait(1);
  expect(board!.audio.calls.find(call => call.key.startsWith('song3d-voice-'))?.t).toBe(readyAt + 2400);
});

it('keeps Finish and the reader shells out of reach before presentation', async () => {
  stage.ready = false;
  runtime.reader = true;
  await mount('endless', SONG3D_WINDOWS.find(row => row.width === 390)!, 1);
  expect(all(/^song3d-(button-|reader-shell-)/)).toHaveLength(0);
  expect(board!.ends).toEqual([]);
  act(() => stage.last!.onFirstDraw!());
  const [finish] = all('song3d-button-finish');
  expect(finish.props.disabled).toBe(false);
  expect(all(/^song3d-reader-shell-/)).toHaveLength(4);
  act(() => finish.props.onPress());
  expect(board!.ends).toHaveLength(1);
});

it('opens a measured board after 2 s when the shore has no GL context', async () => {
  stage.real = true;
  const row = SONG3D_WINDOWS.find(row => row.width === 390)!;
  board = await mountBoard({ level: song3DLevel('w1-1'), ...arenaOf(row) });
  await wait(2500);
  expect(all('song3d-button-replay')).toEqual([]);
  measureText(board.tree);
  const measuredAt = Date.now();
  await wait(1999);
  expect(all('song3d-button-replay')).toEqual([]);
  await act(async () => { await wait(1); });
  expect(all('song3d-button-replay')).toHaveLength(1);
  // A first GL callback that arrives late does not restart the round after the fallback.
  await wait(700);
  const renderer = { render() {} } as unknown as WebGLRenderer;
  act(() => runtime.gl!.onFrame(renderer, 390, 763, 1 / 60));
  act(() => runtime.gl!.onFrame(renderer, 390, 763, 1 / 60));
  await wait(1700);
  expect(board.audio.calls.find(call => call.key.startsWith('song3d-voice-'))?.t).toBe(measuredAt + 4400);
});

it('opens the measured board at 10 s if a GL context never presents', async () => {
  stage.real = true;
  const row = SONG3D_WINDOWS.find(row => row.width === 390)!;
  await mount(song3DLevel('w1-1'), row, 1);
  const measuredAt = Date.now();
  const renderer = { render() {} } as unknown as WebGLRenderer;
  act(() => runtime.gl!.onFrame(renderer, 390, 763, 1 / 60));
  await act(async () => { await wait(9999); });
  expect(all('song3d-hud')).toHaveLength(0);
  expect(all('song3d-button-replay')).toHaveLength(0);
  expect(board!.audio.calls).toEqual([]);
  await act(async () => { await wait(1); });
  expect(all('song3d-hud')).toHaveLength(1);
  expect(all('song3d-button-replay')).toHaveLength(1);
  await wait(2400);
  expect(board!.audio.calls.find(call => call.key.startsWith('song3d-voice-'))?.t).toBe(measuredAt + 12400);
});

it('uses a second measured arena before the first draw without rotating the round', async () => {
  const apply = vi.spyOn(Song3DRun.prototype, 'apply');
  stage.ready = false;
  const row = SONG3D_WINDOWS.find(row => row.width === 390)!;
  const { width, height } = arenaOf(row);
  try {
    await mount(song3DLevel('w1-1'), row, 1);
    expect(stage.last!.layout.window).toEqual({ width, height });
    measureArena(tree(), { width, height: height + 37 });
    expect(stage.last!.layout.window).toEqual({ width, height: height + 37 });
    expect(all('song3d-hud')).toEqual([]);
    expect(apply).not.toHaveBeenCalledWith({ type: 'rotate' });
    act(() => stage.last!.onFirstDraw!());
    expect(all('song3d-hud')).toHaveLength(1);
    expect(apply).not.toHaveBeenCalledWith({ type: 'rotate' });
  } finally {
    apply.mockRestore();
  }
});
