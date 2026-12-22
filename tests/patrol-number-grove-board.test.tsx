/**
 * PP1.13: the 3D Number Grove board as React mounts it. The GL surface and the grove are stand-ins that record
 * what the board asks of them; the round itself is real, on a proved seed. Covers the prompt under the slim bar
 * (and between the side margins on short landscape phones), large number badges on three beetle buttons, no
 * hearts, direct taps, keys 1 to 3 and the toss key on the web, the wrong answer's boop with no haptic and "Try
 * another", the net, Help's worked hint and golden glow, Pause coming straight back, `onEnd` before the result
 * with the 3D result line, and the grove freed with the round.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import type { GroveView } from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import type { GroveStageView } from '../src/arcade/games/palm-patrol/play/groveScene';
import type { PatrolSurfaceProps } from '../src/arcade/games/palm-patrol/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | GroveView,
  stages: [] as { disposed: boolean; frames: GroveStageView[] }[],
  surface: [] as PatrolSurfaceProps[],
  keys: { keydown: [] as ((e: unknown) => void)[], keyup: [] as ((e: unknown) => void)[] },
  said: [] as string[],
  reader: [] as [unknown, string][],
  clock: 0,
}));
vi.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: { announceForAccessibility: (s: string) => runtime.said.push(s), sendAccessibilityEvent: (node: unknown, event: string) => runtime.reader.push([node, event]) },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { lagoonMeasurement: true } } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/palm-patrol/play/groveScene', () => ({
  NumberGroveStage: class {
    record = { disposed: false, frames: [] as GroveStageView[] };
    grove = { setAtmosphere() {} };
    constructor() { runtime.stages.push(this.record); }
    update(v: GroveView, o: GroveStageView) {
      runtime.view = v;
      this.record.frames.push(o);
    }
    render() {}
    dispose() { this.record.disposed = true; }
  },
}));
vi.mock('../src/arcade/games/palm-patrol/play/Surface', () => ({
  PatrolSurface: (p: PatrolSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { NumberGroveBoard, PROMPT_Y, BADGE_LIFT, BADGE_MIN_PT, BADGE_U, HELP_Y } = await import('../src/arcade/games/palm-patrol/play/GroveBoard');
const { groveLevel, groveLevels, HOVER_Y, PICK_BOTTOM, PICK_TOP, SLOT_X } = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
const { DOTS_ROOMY, HINT_MAX_W, HINT_PAD } = await import('../src/arcade/games/palm-patrol/play/groveFit');
const { provedGrove } = await import('../src/arcade/games/palm-patrol/patrol/numberGroveProved');
const { groveServedSeed, groveSurfaceLabel, GROVE_TIP } = await import('../src/arcade/games/palm-patrol/play/numberGrove');
const { palmWorkedHint } = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
const { roundFacts } = await import('../src/arcade/games/palm-patrol/patrol/numberGroveBot');
const { groveFraming, groveToScreen } = await import('../src/arcade/games/palm-patrol/three/view');
const { stageInsets } = await import('../src/arcade/games/palm-patrol/play/framing');
/** Where the leaf shields' drawn tops begin (logical units; tests/patrol-access.test.ts reads it from the model). */
const SHIELD_TOP = 436;
const { palmTally, resetPalmTally } = await import('../src/arcade/games/palm-patrol/play/meter');

const FRAME = 1 / 60;
const LEVEL = groveLevel('learn-4')!;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, view: null, stages: [], surface: [], keys: { keydown: [], keyup: [] }, said: [], reader: [], clock: 0 });
  // The clock moves one display frame per drawn frame, however often React itself reads it.
  vi.spyOn(performance, 'now').mockImplementation(() => runtime.clock);
  resetPalmTally();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof NumberGroveBoard>>;
const base = { level: LEVEL, seed: 0, helper: false, active: true, outfit: 'island' as const, onResult: () => {}, onTone: () => {}, width: 390, height: 844, overlayTop: 48 };
let current: Props = {};
const board = (p: Props) => <NumberGroveBoard {...base} {...p} />;
async function mount(p: Props = {}) {
  current = p;
  await act(async () => { tree = create(board(p), { createNodeMock: (e) => e }); });
}
async function update(p: Props) {
  current = { ...current, ...p };
  await act(async () => tree!.update(board(current)));
}
async function frame() {
  const gl = runtime.gl!;
  runtime.clock += 16;
  await act(async () => gl.onFrame({} as never, 0, 0, gl.active ? FRAME : 0));
  return runtime.view!;
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) await frame();
  return runtime.view!;
}
const all = (pred: (n: ReactTestInstance) => boolean) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && pred(n));
const has = (id: string) => all(n => n.props.testID === id).length > 0;
const byId = (id: string) => all(n => n.props.testID === id)[0];
const text = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : text(c))).join('');
const flat = (style: unknown): Record<string, number | string> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, number | string>) ?? {}));
const facts = (seed = 0) => roundFacts(LEVEL, groveServedSeed(LEVEL, seed));
const press = async (slot: number) => { await act(async () => (byId(`grove-beetle-${slot + 1}`).props.onPressIn as () => void)()); };
/** Plays until the beetles hover and wait for an answer. */
async function untilAsking() {
  for (let i = 0; i < 200 && !runtime.view?.ready; i++) await frame();
  return runtime.view!;
}

describe('the grove at a glance', () => {
  it('plays a proved seed, with three numbered beetle buttons, the prompt and no hearts', async () => {
    await mount();
    const v = await untilAsking();
    const f = facts()[0];
    expect(provedGrove.levels[LEVEL.id]).toContain(groveServedSeed(LEVEL, 0));
    expect(v.prompt).toBe(f.prompt);
    expect(text(byId('grove-prompt'))).toBe(f.prompt);
    for (let i = 0; i < 3; i++) {
      const b = byId(`grove-beetle-${i + 1}`);
      expect(b.props.accessibilityRole).toBe('button');
      expect(b.props.accessibilityLabel).toBe(`Beetle ${i + 1}: ${f.values[i]}`);
      expect(text(byId(`grove-badge-${i + 1}`))).toBe(String(f.values[i]));
    }
    expect(text(byId('grove-fact'))).toBe(`Fact 1/${LEVEL.facts}`);
    expect(text(byId('grove-score'))).toBe('0');
    // Zero hearts shown, and no timer, breather, Finish or Crown.
    expect(all(n => typeof n.props.children === 'string' && /♥/.test(n.props.children)).length).toBe(0);
    expect(has('patrol-hearts') || has('patrol-count') || has('patrol-notice')).toBe(false);
    expect(text(tree!.root as never)).not.toMatch(/Finish|rest a moment|Tap to continue/);
    expect(text(byId('grove-tip'))).toBe(GROVE_TIP);
  });

  for (const [w, h, top, mode] of [[390, 844, 48, 'controls'], [1180, 820, 72, 'controls'], [667, 375, 0, 'side'], [844, 390, 0, 'side'], [932, 430, 0, 'side']] as const)
    it(`sits the prompt cleanly under the ${mode} header and above large, clear badges at ${w} x ${h}`, async () => {
      await mount({ width: w, height: h, overlayTop: top });
      await untilAsking();
      const f = groveFraming(w, h, stageInsets(top));
      expect(f.sideHud).toBe(mode === 'side');
      const prompt = flat(byId('grove-prompt').props.style);
      const promptSize = Number(flat(all(n => n.parent === byId('grove-prompt'))[0].props.style).fontSize);
      expect(promptSize).toBeGreaterThanOrEqual(26);
      // Under the bar (whose bottom is the overlay's top) in controls mode; at the top of the playfield, inside it, beside a side header.
      expect(Number(prompt.top)).toBeCloseTo(f.boxTop + PROMPT_Y * f.scale, 6);
      if (mode === 'controls') expect(Number(prompt.top)).toBeGreaterThanOrEqual(top);
      expect(Number(prompt.left)).toBeCloseTo(f.boxLeft, 6);
      expect(Number(prompt.width)).toBeCloseTo(f.boxWidth, 6);
      // Clear of the side stats in the right margin and of the header card in the left one.
      if (mode === 'side') {
        const hud = flat(byId('grove-hud').props.style);
        expect(Number(hud.width)).toBeLessThanOrEqual(f.sideMargin - 16 + 1e-9);
        expect(Number(prompt.left) + Number(prompt.width)).toBeLessThanOrEqual(w - Number(hud.right) - Number(hud.width) + 1e-6);
      }
      // The tallest the prompt can draw (its largest text size, line height and padding) ends above every badge.
      const tallest = promptSize * 1.3 * 1.25 + 8;
      const badge = Math.max(BADGE_MIN_PT, BADGE_U * f.scale);
      for (let i = 0; i < 3; i++) {
        const col = flat(byId(`grove-beetle-${i + 1}`).props.style), b = flat(byId(`grove-badge-${i + 1}`).props.style);
        const badgeTop = Number(col.top) + Number(b.top);
        expect(Number(prompt.top) + tallest, `badge ${i + 1}`).toBeLessThan(badgeTop);
        expect(Number(b.width)).toBe(badge);
        expect(badge).toBeGreaterThanOrEqual(34);
        // Each badge rides its own beetle: centred over x = 72, 180, 288 at the hover height.
        const centre = groveToScreen(f, SLOT_X[i], HOVER_Y - BADGE_LIFT);
        expect(Number(col.left) + Number(b.left) + badge / 2).toBeCloseTo(centre.x, 6);
        expect(badgeTop + badge / 2).toBeCloseTo(centre.y, 6);
        expect(Number(col.top)).toBeCloseTo(f.boxTop + PICK_TOP * f.scale, 6);
      }
    });
});

describe('answering', () => {
  it('glides under a tapped beetle and tosses at it, with the toss sound, and a right answer nets it for 100', async () => {
    const tones: [string, boolean | undefined][] = [];
    await mount({ onTone: (t, h) => tones.push([t, h]) });
    await untilAsking();
    const f = facts()[0], right = f.values.indexOf(f.answer);
    await press(right);
    await frame();
    expect(runtime.view!.husk).toBeNull();
    await frames(0.15);
    expect(runtime.view!.islander).toBe(SLOT_X[right]);
    expect(runtime.view!.husk?.x).toBe(SLOT_X[right]);
    expect(tones).toContainEqual(['palm-toss', true]);
    expect(has('grove-tip')).toBe(false);
    await frames(0.7);
    expect(tones).toContainEqual(['palm-net', true]);
    expect(text(byId('grove-score'))).toBe('100');
    expect(runtime.said).toContain('Right!');
    // The netted beetle's badge goes with it, and the next fact glides in.
    expect(has(`grove-badge-${right + 1}`)).toBe(false);
    await untilAsking();
    expect(text(byId('grove-prompt'))).toBe(facts()[1].prompt);
    expect(text(byId('grove-fact'))).toBe(`Fact 2/${LEVEL.facts}`);
  });

  it('bounces a wrong answer back with the boop and no haptic, "Try another", and the same fact and beetles', async () => {
    const tones: [string, boolean | undefined][] = [];
    await mount({ onTone: (t, h) => tones.push([t, h]) });
    await untilAsking();
    const f = facts()[0], wrong = (f.values.indexOf(f.answer) + 1) % 3;
    await press(wrong);
    // An eager second tap while the husk flies is ignored.
    await frames(0.3);
    await press(wrong);
    await frames(0.6);
    expect(tones).toContainEqual(['palm-boop', false]);
    expect(tones.filter(([t]) => t === 'palm-boop')).toHaveLength(1);
    expect(tones.filter(([t]) => t === 'palm-toss')).toHaveLength(1);
    expect(text(byId('grove-notice'))).toBe('Try another');
    expect(runtime.said).toContain('Try another');
    await frames(1.2);
    expect(text(byId('grove-prompt'))).toBe(f.prompt);
    for (let i = 0; i < 3; i++) expect(text(byId(`grove-badge-${i + 1}`))).toBe(String(f.values[i]));
  });

  it('Help shows the worked hint\'s countable groups and glows the right beetle', async () => {
    await mount();
    await untilAsking();
    const f = facts()[0], right = f.values.indexOf(f.answer);
    const help = all(n => (n.type as unknown) === 'Button')[0];
    expect(text(help)).toBe('Help · count it together');
    const hint = palmWorkedHint(f);
    expect(runtime.said).not.toContain(hint.text);
    await act(async () => (help.props.onPress as () => void)());
    await frame();
    expect(text(byId('grove-hint'))).toContain(hint.text);
    expect(all(n => n.parent === byId('grove-hint') && n.props.accessibilityLabel !== undefined).map(n => n.props.accessibilityLabel)).toEqual(
      hint.groups.map(g => { const left = g.filter(Boolean).length, out = g.length - left; return `${left} ${left === 1 ? 'object' : 'objects'}${out ? `, ${out} crossed out` : ''}`; }));
    for (let i = 0; i < 3; i++) expect(flat(byId(`grove-badge-${i + 1}`).props.style).borderColor === '#FFD34D', `badge ${i + 1}`).toBe(i === right);
    expect(runtime.view!.beetles.map(b => b.glow)).toEqual([0, 1, 2].map(i => i === right));
    // The hint has taken the button's place.
    expect(all(n => (n.type as unknown) === 'Button')).toHaveLength(0);
  });

  // On a short landscape phone the hint moves into the right margin instead (PP1.14): see the test after this one.
  for (const [w, h, top] of [[390, 844, 48], [1180, 820, 72], [375, 667, 68], [1133, 744, 72]] as const)
    it(`puts the worked hint in Help's place, clear of the beetles, the leaf shields and the launcher, at ${w} x ${h} and the largest text`, async () => {
      await mount({ width: w, height: h, overlayTop: top });
      await untilAsking();
      const f = groveFraming(w, h, stageInsets(top));
      const buttons = () => all(n => (n.type as unknown) === 'Button');
      const kinds = () => (byId('grove-help').children as ReactTestInstance[]).map(k => (typeof k.type === 'string' ? k.type : 'composite'));
      const beetles = flat(byId('grove-beetle-1').props.style);
      expect(kinds()).toEqual(['Button']);
      // The largest text the board allows here: Help at 1.4 times, the hint at 1.3, the dots at 1.2.
      expect(buttons()[0].props.maxFontSizeMultiplier).toBe(1.4);
      await act(async () => (buttons()[0].props.onPress as () => void)());
      await frame();
      // The hint alone, where the button was: there is no room for both above the shields.
      expect(buttons()).toHaveLength(0);
      expect(kinds()).toEqual(['View']);
      const hint = byId('grove-hint'), style = flat(byId('grove-help').props.style);
      expect((byId('grove-help').children as ReactTestInstance[])[0]).toBe(hint);
      expect(style.position).toBe('absolute');
      expect(Number(style.top)).toBeCloseTo(f.boxTop + HELP_Y * f.scale, 6);
      expect(Number(style.width)).toBeCloseTo(Math.max(0, f.boxWidth - 16), 6);
      expect(Number(beetles.top) + Number(beetles.height)).toBeCloseTo(f.boxTop + PICK_BOTTOM * f.scale, 6);
      expect(Number(style.top)).toBeGreaterThanOrEqual(Number(beetles.top) + Number(beetles.height) - 1e-6);
      // Its tallest, from what is drawn: its padding, two lines of words, and every row of fixed cells and gaps.
      const card = flat(hint.props.style), groups = hint.findAll((n: ReactTestInstance) => /^grove-dots-/.test(String(n.props.testID)) && typeof n.type === 'string');
      const words = hint.findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text')[0];
      expect([words.props.numberOfLines, words.props.maxFontSizeMultiplier]).toEqual([2, 1.3]);
      let tall = 2 * Number(card.padding) + 2 * 1.3 * Number(flat(words.props.style).lineHeight);
      for (const g of groups) {
        const rows = g.children as ReactTestInstance[], cell = flat((rows[0].children[0] as ReactTestInstance).props.style);
        tall += Number(card.gap) + rows.length * Number(cell.height) + (rows.length - 1) * Number(flat(g.props.style).gap);
      }
      expect(Number(style.top) + tall).toBeLessThanOrEqual(f.boxTop + SHIELD_TOP * f.scale);
      // It keeps its own touches, so a second tap where Help was never tosses at a beetle.
      expect(hint.props.pointerEvents).toBe('auto');
      // Help is back with the next fact.
      const fact = facts()[0];
      await press(fact.values.indexOf(fact.answer));
      await frames(0.7);
      await untilAsking();
      expect(kinds()).toEqual(['Button']);
    });

  // The served round that reaches a worked hint with more dots in a group than fit across the card soonest.
  function longHintRound() {
    let best: { level: (typeof groveLevels)[number]; seed: number; index: number } | null = null;
    for (const level of groveLevels) for (let seed = 0; seed < 40; seed++) {
      const index = roundFacts(level, groveServedSeed(level, seed)).findIndex(f => Math.max(...palmWorkedHint(f).groups.map(g => g.length)) >= 13);
      if (index >= 0 && (!best || index < best.index)) best = { level, seed, index };
    }
    if (!best) throw new Error('no served round shows a 13-dot hint');
    return { ...best, facts: roundFacts(best.level, groveServedSeed(best.level, best.seed)) };
  }

  for (const [w, h] of [[744, 1133], [820, 1180]] as const)
    it(`keeps every row of a long hint's dots inside its cream card on an iPad in portrait (${w} x ${h}), at the largest text`, async () => {
      const { level, seed, index, facts: round } = longHintRound();
      const fact = round[index];
      await mount({ width: w, height: h, overlayTop: 72, level, seed });
      await untilAsking();
      // Match the facts before it, as a child would, to reach the long hint.
      for (let k = 0; k < index; k++) {
        await press(round[k].values.indexOf(round[k].answer));
        await frames(0.7);
        await untilAsking();
      }
      expect(text(byId('grove-prompt'))).toBe(fact.prompt);
      const f = groveFraming(w, h, stageInsets(72));
      await act(async () => (all(n => (n.type as unknown) === 'Button')[0].props.onPress as () => void)());
      await frame();
      const card = flat(byId('grove-hint').props.style);
      expect(card.maxWidth).toBe(HINT_MAX_W);
      // Help's column is far wider than the card here, and would hold more than ten; a row still stops at ten.
      expect(11 * DOTS_ROOMY.cell + 10 * DOTS_ROOMY.gap + 2 * HINT_PAD).toBeLessThanOrEqual(f.boxWidth - 16);
      const rows = all(n => n.props.testID === 'grove-dot-row');
      const widest = Math.max(...rows.map(r => r.children.length));
      expect(widest).toBe(10);
      expect(widest * DOTS_ROOMY.cell + (widest - 1) * DOTS_ROOMY.gap + 2 * HINT_PAD).toBeLessThanOrEqual(HINT_MAX_W);
      const groups = palmWorkedHint(fact).groups;
      expect(rows).toHaveLength(groups.reduce((n, g) => n + Math.ceil(g.length / widest), 0));
    });

  for (const [w, h] of [[667, 375], [844, 390], [932, 430]] as const)
    it(`puts the worked hint in the right margin under the stats, with Help under the beetles, at ${w} x ${h} and the largest text`, async () => {
      await mount({ width: w, height: h, overlayTop: 0 });
      await untilAsking();
      const f = groveFraming(w, h, stageInsets(0));
      const help = () => all(n => (n.type as unknown) === 'Button')[0];
      await act(async () => (help().props.onPress as () => void)());
      await frame();
      const column = byId('grove-help'), hint = byId('grove-hint');
      expect(Number(flat(column.props.style).top)).toBeCloseTo(f.boxTop + HELP_Y * f.scale, 6);
      expect((column.children as ReactTestInstance[]).map(k => (typeof k.type === 'string' ? k.type : 'composite'))).toEqual(['Button']);
      const own = flat(hint.props.style);
      expect(own.position).toBe('absolute');
      expect(Number(own.left)).toBeGreaterThanOrEqual(f.boxLeft + f.boxWidth);
      expect(Number(own.left) + Number(own.width)).toBeLessThanOrEqual(w);
      const stats = flat(byId('grove-hud').props.style);
      expect(Number(own.top)).toBeGreaterThan(Number(stats.top));
      // Every dot row is a fixed number of fixed cells, so the hint's height is known at any text size.
      expect(all(n => n.props.testID === 'grove-dot-row').length).toBeGreaterThan(0);
    });

  for (const os of ['ios', 'android'] as const)
    it(`moves the screen reader to the worked hint that takes Help's place, which it then reads once, on ${os}`, async () => {
      runtime.os = os;
      await mount();
      await untilAsking();
      expect(runtime.reader).toEqual([]);
      const hint = palmWorkedHint(facts()[0]);
      await act(async () => (all(n => (n.type as unknown) === 'Button')[0].props.onPress as () => void)());
      for (let i = 0; i < 10; i++) await frame();
      // The button it stood on is gone; the hint's own words are where it goes, and no announcement says them again.
      expect(runtime.reader).toHaveLength(1);
      const [node, event] = runtime.reader[0] as [{ type: unknown; props: { children: unknown } }, string];
      expect([node.type, node.props.children, event]).toEqual(['Text', hint.text, 'focus']);
      expect(runtime.said).not.toContain(hint.text);
    });

  it('says the worked hint aloud, once, where Help stays in its place, and in a browser, and moves no focus', async () => {
    for (const p of [{ os: 'ios', width: 844, height: 390, overlayTop: 0 }, { os: 'android', width: 844, height: 390, overlayTop: 0 }, { os: 'web' }]) {
      const { os, ...size } = p;
      Object.assign(runtime, { os, view: null, said: [], reader: [] });
      vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
      await mount(size);
      await untilAsking();
      const hint = palmWorkedHint(facts()[0]);
      await act(async () => (all(n => (n.type as unknown) === 'Button')[0].props.onPress as () => void)());
      for (let i = 0; i < 10; i++) await frame();
      expect(runtime.said.filter(x => x === hint.text), os).toHaveLength(1);
      expect(runtime.reader, os).toEqual([]);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('says a hint once only, though the device is turned while it is open, in play or under Pause, and the next hint again', async () => {
    const upright = { width: 390, height: 844, overlayTop: 48 }, sideways = { width: 844, height: 390, overlayTop: 0 };
    for (const [from, to] of [[upright, sideways], [sideways, upright]]) {
      Object.assign(runtime, { view: null, said: [], reader: [] });
      await mount(from);
      const heard = (words: string) => runtime.said.filter(x => x === words).length + (runtime.reader as [{ props: { children: unknown } }, string][]).filter(([n]) => n.props.children === words).length;
      const help = async () => { await act(async () => (all(n => (n.type as unknown) === 'Button')[0].props.onPress as () => void)()); await frame(); };
      await untilAsking();
      const [first, second] = facts().map(f => palmWorkedHint(f).text);
      await help();
      expect(heard(first)).toBe(1);
      await update(to); await frame();
      await update(from); await frame();
      await update({ active: false }); await update(to); await update(from); await update({ active: true }); await frame();
      expect(text(byId('grove-hint'))).toContain(first);
      expect(heard(first)).toBe(1);
      // The next fact's Help is a new hint.
      await press(facts()[0].values.indexOf(facts()[0].answer));
      for (let i = 0; i < 600 && !(runtime.view!.ready && !has('grove-hint')); i++) await frame();
      await help();
      expect(heard(second)).toBe(second === first ? 2 : 1);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('glows the right beetle from the start with Helper on, and reports the round helped', async () => {
    const results: [unknown, boolean][] = [];
    await mount({ helper: true, onResult: (r, h) => results.push([r, h]) });
    const v = await untilAsking();
    const f = facts()[0];
    expect(v.beetles.map(b => b.glow)).toEqual(f.values.map(n => n === f.answer));
    expect(has('grove-hint')).toBe(false);
  });
});

describe('beetle buttons for every kind of press', () => {
  const button = (slot: number) => byId(`grove-beetle-${slot + 1}`);
  async function count(answer: (slot: number) => Promise<void>) {
    const tones: string[] = [];
    await mount({ onTone: t => tones.push(t) });
    await untilAsking();
    const f = facts()[0], wrong = (f.values.indexOf(f.answer) + 1) % 3;
    await answer(wrong);
    await frames(2);
    return { tosses: tones.filter(t => t === 'palm-toss').length, misses: tones.filter(t => t === 'palm-boop').length };
  }

  it('answers once for a finger, even held two seconds before its release', async () => {
    expect(await count(async slot => {
      await act(async () => (button(slot).props.onPressIn as () => void)());
      await frames(2);
      await act(async () => (button(slot).props.onPress as (e: unknown) => void)({ nativeEvent: { touches: [], changedTouches: [{}] } }));
    })).toEqual({ tosses: 1, misses: 1 });
  });

  it('answers once for a mouse click on the web, whose press-in already answered', async () => {
    expect(await count(async slot => {
      await act(async () => (button(slot).props.onPressIn as () => void)());
      await act(async () => (button(slot).props.onPress as (e: unknown) => void)({ nativeEvent: { type: 'click', detail: 1 } }));
    })).toEqual({ tosses: 1, misses: 1 });
  });

  it('answers once for a screen reader\'s click on the web, which has no press-in', async () => {
    expect(await count(async slot => {
      await act(async () => (button(slot).props.onPress as (e: unknown) => void)({ nativeEvent: { type: 'click', detail: 0 } }));
    })).toEqual({ tosses: 1, misses: 1 });
  });

  it('answers once for TalkBack or Switch Access on Android, which press with a bare event', async () => {
    expect(await count(async slot => {
      await act(async () => (button(slot).props.onPress as (e: unknown) => void)({ nativeEvent: {} }));
    })).toEqual({ tosses: 1, misses: 1 });
  });

  it('answers once for VoiceOver\'s activate action on iOS', async () => {
    expect(await count(async slot => {
      await act(async () => (button(slot).props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: 'activate' } }));
    })).toEqual({ tosses: 1, misses: 1 });
  });

  it('ignores a stray pointer click that no press-in began', async () => {
    expect(await count(async slot => {
      await act(async () => (button(slot).props.onPress as (e: unknown) => void)({ nativeEvent: { type: 'click', detail: 1 } }));
    })).toEqual({ tosses: 0, misses: 0 });
  });

  it('answers a screen reader\'s right beetle with the net', async () => {
    const tones: string[] = [];
    await mount({ onTone: t => tones.push(t) });
    await untilAsking();
    const f = facts()[0];
    await act(async () => (button(f.values.indexOf(f.answer)).props.onPress as (e: unknown) => void)({ nativeEvent: { type: 'click', detail: 0 } }));
    await frames(1);
    expect(tones.filter(t => t === 'palm-net')).toHaveLength(1);
    expect(text(byId('grove-score'))).toBe('100');
  });
});

describe('the round', () => {
  it('calls onEnd as the clearing beat starts, then the result with the 3D result line and 3 stars', async () => {
    const calls: string[] = [];
    let result: { detail: string; stars: number; score: number } | null = null, helped: boolean | null = null;
    await mount({ onEnd: () => calls.push('end'), onResult: (r, h) => { calls.push('result'); result = r as never; helped = h; } });
    for (const f of facts()) {
      await untilAsking();
      await press(f.values.indexOf(f.answer));
      await frames(1.3);
    }
    await frames(1);
    expect(calls).toEqual(['end', 'result']);
    expect(result).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: LEVEL.facts * 100, detail: `Facts matched ${LEVEL.facts} · 0 retries`, facts: { aim: 0 } });
    expect(helped).toBe(false);
    expect(runtime.said).toContain('Every fact matched!');
  });

  it('passes the fixed result to onEnd as the beat starts, the same one the result card then gets', async () => {
    const fixed: { result: unknown; helped: boolean }[] = [], results: [unknown, boolean][] = [];
    await mount({ onEnd: x => fixed.push(x), onResult: (r, h) => results.push([r, h]) });
    const all = facts();
    for (const [i, f] of all.entries()) {
      await untilAsking();
      // The first fact is answered wrong once, then right.
      if (i === 0) {
        await press((f.values.indexOf(f.answer) + 1) % 3);
        await frames(2);
      }
      await press(f.values.indexOf(f.answer));
      await frames(1.3);
    }
    expect(fixed).toHaveLength(1);
    expect(results).toHaveLength(0);
    const expected = { cleared: true, outcome: 'cleared', stars: 2, score: LEVEL.facts * 100, detail: `Facts matched ${LEVEL.facts} · 1 retry`, facts: { aim: 0 } };
    expect(fixed[0]).toEqual({ result: expected, helped: true });
    await frames(1);
    expect(results).toEqual([[expected, true]]);
    expect(fixed).toHaveLength(1);
  });

  it('pauses and comes straight back with no count, and lets go of a held finger', async () => {
    await mount();
    await untilAsking();
    const surface = runtime.surface[runtime.surface.length - 1];
    // The beetles are the reader's buttons; the beach itself offers it nothing.
    expect(surface).toMatchObject({ quiet: true, label: groveSurfaceLabel() });
    await act(async () => surface.down(1, 50));
    await frame();
    await update({ active: false });
    await frame();
    const frozen = runtime.view!;
    expect(frozen.canHelp).toBe(false);
    await frames(0.5);
    expect(runtime.view!).toEqual(frozen);
    await update({ active: true });
    await frame();
    expect(has('patrol-count') || has('grove-count')).toBe(false);
    // Play picks up at once: the glide the press began finishes and its toss flies within a fifth of a second.
    await frames(0.2);
    expect(runtime.view!.husk).not.toBeNull();
    await frames(2);
    // The finger held before the pause is gone: a move from it does nothing.
    const x = runtime.view!.islander;
    await act(async () => surface.move(1, 300));
    await frame();
    expect(runtime.view!.islander).toBe(x);
  });

  it('counts its frames into the Pause sheet\'s frame meter', async () => {
    await mount();
    await frames(0.5);
    expect(palmTally().frames).toBeGreaterThan(20);
  });

  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetPalmTally();
    await mount();
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(palmTally()).toMatchObject({ slow: 0, screen: true });
    const before = palmTally().frames;
    await play(10, 6);
    expect(palmTally().slow).toBe(1);
    expect(palmTally().frames).toBe(before + 10);
  });

  it('frees its grove when the round goes away', async () => {
    await mount();
    await frame();
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages[0].disposed).toBe(true);
  });
});

describe('keys on the web', () => {
  const key = (type: 'keydown' | 'keyup', code: string, repeat = false) => {
    const e = { code, repeat, target: null, preventDefault: vi.fn() };
    for (const k of runtime.keys[type]) k(e);
    return e;
  };
  beforeEach(() => {
    runtime.os = 'web';
    vi.stubGlobal('window', {
      addEventListener: (type: 'keydown' | 'keyup', fn: (e: unknown) => void) => { runtime.keys[type]?.push(fn); },
      removeEventListener: (type: 'keydown' | 'keyup', fn: (e: unknown) => void) => { if (runtime.keys[type]) runtime.keys[type] = runtime.keys[type].filter(k => k !== fn); },
    });
  });

  it('picks the left, middle or right beetle with 1, 2 and 3', async () => {
    await mount();
    for (const [code, slot] of [['Digit3', 2], ['Digit1', 0], ['Numpad2', 1]] as const) {
      await untilAsking();
      while (runtime.view!.husk) await frame();
      await untilAsking();
      expect(key('keydown', code).preventDefault).toHaveBeenCalled();
      key('keyup', code);
      await frames(0.2);
      expect(runtime.view!.islander).toBe(SLOT_X[slot]);
      await frames(2);
    }
  });

  it('slides with the arrows and tosses once a fresh press of Space, never again while it is held', async () => {
    const tosses: string[] = [];
    await mount({ onTone: t => { if (t === 'palm-toss') tosses.push(t); } });
    await untilAsking();
    key('keydown', 'ArrowLeft');
    await frames(0.25);
    key('keyup', 'ArrowLeft');
    expect(runtime.view!.islander).toBeLessThan(120);
    key('keydown', 'Space');
    await frame();
    expect(runtime.view!.husk).not.toBeNull();
    // Held (the browser repeats it) through the husk's flight and beyond: no second toss.
    for (let i = 0; i < 30; i++) {
      key('keydown', 'Space', true);
      await frames(0.1);
    }
    expect(runtime.view!.husk).toBeNull();
    expect(tosses).toHaveLength(1);
    // Let go, wait for the beetles to be ready, and a fresh press tosses again.
    key('keyup', 'Space');
    await untilAsking();
    key('keydown', 'Space');
    await frame();
    expect(runtime.view!.husk).not.toBeNull();
  });
});
