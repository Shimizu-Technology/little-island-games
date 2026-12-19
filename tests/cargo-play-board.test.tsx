/**
 * CC1.06: the 3D Canoe Cargo board as React mounts it. The GL surface, the harbor and the touch surface
 * are stand-ins that record what the board asks of them; the round itself is real, on a proved seed.
 * Covers the first layout (the shared screen first sizes the arena 62 pt short, then the "controls"
 * header's onLayout corrects it, and a fresh round must not open on Continue), a real rotation mid-round
 * (which freezes the hold behind Continue and 3, 2, 1, as Pause does), the first-bundle hint fading for
 * good, Pause mid-round, and letting go of a held touch when a web window loses focus.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Touch = { begin(): void; slide(c: number): void; pull(on: boolean): void; flick(): void; tap(): void; lift(): void; active: boolean; top: number };
const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  run: null as null | CargoRun,
  stages: [] as { disposed: boolean; views: CargoView[] }[],
  surface: null as null | Touch,
  listeners: new Map<string, Set<() => void>>(),
  meter: false,
}));
vi.mock('react-native', () => ({ AccessibilityInfo: {}, View: 'View', Platform: { get OS() { return runtime.os; } } }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    record = { disposed: false, views: [] as CargoView[] };
    constructor() { runtime.stages.push(this.record); }
    update(run: CargoRun, view: CargoView) {
      runtime.run = run;
      this.record.views.push(view);
    }
    render() {}
    dispose() { this.record.disposed = true; }
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({
  CargoSurface: (p: Touch) => {
    runtime.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Cards', () => ({ DeckCard: 'DeckCard', NextCard: 'NextCard' }));

const { CargoBoard3D } = await import('../src/arcade/games/canoe-cargo/play/Board');
const { cargo3DLevel } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { cargoLevel } = await import('../src/arcade/games/canoe-cargo/engine');
const { cargoHeaderMode } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { cargoTally, resetCargoTally } = await import('../src/arcade/games/canoe-cargo/play/meter');

const ON = new Set(['w1', 'endless'] as const);
const W1 = cargo3DLevel(cargoLevel('w1-2'), ON)!;
const FRAME = 1 / 60;
/** The shared screen's first guess at the arena, before the header's onLayout: 62 pt short. */
const SHORT = 62;
const PHONE = { width: 390, height: 797 };

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, run: null, stages: [], surface: null, listeners: new Map(), meter: false });
  vi.stubGlobal('window', {
    addEventListener: (type: string, f: () => void) => { if (!runtime.listeners.has(type)) runtime.listeners.set(type, new Set()); runtime.listeners.get(type)!.add(f); },
    removeEventListener: (type: string, f: () => void) => runtime.listeners.get(type)?.delete(f),
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

function mount(over: Partial<React.ComponentProps<typeof CargoBoard3D>> = {}) {
  const props: React.ComponentProps<typeof CargoBoard3D> = {
    level: W1, seed: 12345, helper: false, active: true, outfit: 'sunhat', best: null, onResult: vi.fn(), onEnd: vi.fn(), onTone: vi.fn(),
    overlayTop: 48, ...PHONE, ...over,
  };
  act(() => { tree = create(<CargoBoard3D {...props}/>); });
  return {
    props,
    update: (next: Partial<React.ComponentProps<typeof CargoBoard3D>>) => {
      Object.assign(props, next);
      act(() => tree!.update(<CargoBoard3D {...props}/>));
    },
  };
}
const frames = (n: number) => {
  for (let i = 0; i < n; i++) act(() => runtime.gl!.onFrame({} as never, 1, 1, FRAME));
};
const byId = (id: string): ReactTestInstance[] => tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
const touch = (f: (t: Touch) => void) => act(() => f(runtime.surface!));
/** No Continue prompt, no count, and the round runs. */
function expectPlaying() {
  expect(byId('cargo3d-continue-pause')).toEqual([]);
  expect(byId('cargo3d-continue-rescue')).toEqual([]);
  expect(byId('cargo3d-count')).toEqual([]);
  expect(runtime.run!.state.pause).toBe('none');
}

describe('the first layout', () => {
  it('opens a fresh round straight into play when the header\'s onLayout corrects the arena\'s first size', () => {
    expect(cargoHeaderMode(W1, ON)).toBe('controls');
    // The shared screen's first render: the arena 62 pt short, then the corrected size before any frame.
    const { update } = mount({ height: PHONE.height - SHORT });
    update({ height: PHONE.height });
    frames(3);
    expectPlaying();
    const start = runtime.run!.state.tick;
    // The correction can also come after the first frames have drawn.
    const late = mount({ height: PHONE.height - SHORT, level: 'endless' });
    frames(2);
    late.update({ height: PHONE.height });
    frames(30);
    expectPlaying();
    expect(runtime.run!.state.tick).toBeGreaterThan(start);
    // The harbor is framed from the corrected size on the next frame.
    expect(runtime.stages.at(-1)!.views.at(-1)).toMatchObject({ width: PHONE.width, height: PHONE.height, overlayTop: 48 });
  });

  it('freezes the hold behind Continue when the device turns mid-round, then 3, 2, 1 resumes the exact frozen state', () => {
    const { update } = mount();
    frames(5);
    touch((t) => { t.begin(); t.flick(); t.lift(); });
    frames(40);
    expect(runtime.run!.state.loads).toBe(1);
    const s = runtime.run!.state;
    const before = { row: s.row, col: s.col, clock: s.clock, grounded: s.grounded, turn: s.piece.turn, token: s.token, board: s.board };
    const time = runtime.run!.time;
    // Portrait to landscape, as on turning a phone.
    update({ width: 844, height: 369 });
    expect(runtime.run!.state.pause).toBe('continue');
    expect(byId('cargo3d-continue-pause')).toHaveLength(1);
    frames(120);
    const held = runtime.run!.state;
    expect({ row: held.row, col: held.col, clock: held.clock, grounded: held.grounded, turn: held.piece.turn, token: held.token, board: held.board }).toEqual(before);
    // Nothing moves while held: no drop wake, canoes or water time passes.
    expect(runtime.run!.time).toBe(time);
    // The same harbor, framed for the new shape.
    expect(runtime.stages).toHaveLength(1);
    expect(runtime.stages[0].views.at(-1)).toMatchObject({ width: 844, height: 369 });
    act(() => byId('cargo3d-continue')[0].props.onPress());
    frames(1);
    expect(byId('cargo3d-count')).toHaveLength(1);
    frames(95);
    expectPlaying();
    expect(runtime.run!.state.piece.turn).toBe(before.turn);
    expect(runtime.run!.state.token).toBe(before.token);
    // Back to portrait: the same freeze again.
    update({ ...PHONE });
    expect(runtime.run!.state.pause).toBe('continue');
  });

  it('does not freeze for a size change that keeps the orientation, nor for a turn before the round has moved', () => {
    const { update } = mount();
    frames(30);
    // The same shape a little shorter or wider (the header's own correction, a split view on a tablet).
    update({ height: PHONE.height - SHORT });
    update({ width: PHONE.width - 20, height: PHONE.height });
    frames(1);
    expectPlaying();
    act(() => tree!.unmount());
    // A fresh round that turns before its first frame opens straight into play in the new shape.
    const fresh = mount({ level: 'endless' });
    fresh.update({ width: 844, height: 369 });
    frames(3);
    expectPlaying();
  });
});

describe('the test build\'s frame meter', () => {
  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    runtime.meter = true;
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetCargoTally();
    mount();
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(cargoTally()).toMatchObject({ slow: 0, screen: true });
    const before = cargoTally().frames;
    await play(10, 6);
    expect(cargoTally().slow).toBe(1);
    expect(cargoTally().frames).toBe(before + 10);
  });

  it('counts frames of play, never frames held on Continue or the count', () => {
    runtime.meter = true;
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 16));
    resetCargoTally();
    const { update } = mount();
    frames(20);
    const played = cargoTally().frames;
    expect(played).toBeGreaterThan(15);
    update({ width: 844, height: 369 });
    frames(60);
    expect(runtime.run!.state.pause).toBe('continue');
    expect(cargoTally().frames).toBe(played);
    act(() => byId('cargo3d-continue')[0].props.onPress());
    // The 1.5 s count is held too.
    frames(80);
    expect(runtime.run!.state.pause).toBe('count');
    expect(cargoTally().frames).toBe(played);
    frames(15);
    expect(runtime.run!.state.pause).toBe('none');
    frames(10);
    expect(cargoTally().frames).toBeGreaterThan(played);
    expect(cargoTally().frames).toBeLessThan(played + 15);
    vi.restoreAllMocks();
  });
});

describe('around the round', () => {
  it('shows the first-bundle hint until the first bundle lands, then never again', () => {
    mount();
    frames(2);
    expect(byId('cargo3d-hint')).toHaveLength(1);
    touch((t) => { t.begin(); t.flick(); t.lift(); });
    frames(40);
    expect(byId('cargo3d-hint')).toEqual([]);
    frames(120);
    expect(byId('cargo3d-hint')).toEqual([]);
  });

  it('holds a round paused mid-fall behind Continue, then counts 3, 2, 1', () => {
    const { update } = mount();
    frames(20);
    update({ active: false });
    update({ active: true });
    expect(byId('cargo3d-continue-pause')).toHaveLength(1);
    act(() => byId('cargo3d-continue')[0].props.onPress());
    frames(1);
    expect(byId('cargo3d-count')).toHaveLength(1);
  });

  it('lets go of a held pull when the web window loses focus, so nothing stays pressed', () => {
    runtime.os = 'web';
    mount();
    frames(2);
    expect(runtime.listeners.get('blur')?.size).toBe(1);
    touch((t) => { t.begin(); t.pull(true); });
    frames(1);
    expect(runtime.run!.state.soft).toBe(true);
    act(() => { for (const f of runtime.listeners.get('blur')!) f(); });
    expect(runtime.run!.state.soft).toBe(false);
    // The touch the blur ended moves nothing more, even if its events still arrive.
    const col = runtime.run!.state.col;
    touch((t) => { t.slide(3); t.pull(true); });
    frames(1);
    expect(runtime.run!.state.col).toBe(col);
    expect(runtime.run!.state.soft).toBe(false);
    act(() => tree!.unmount());
    tree = undefined;
    expect(runtime.listeners.get('blur')?.size).toBe(0);
  });
});
