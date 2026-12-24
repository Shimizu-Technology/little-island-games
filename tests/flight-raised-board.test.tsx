/**
 * #462: the flying board hands the `RIDE_LOOK` switch to the forest, for World 1 and Endless. Emptied (the switch-off
 * proof) it asks for today's forest; with a mode in it, for the raised one in that mode. At step 2 (#465) every
 * world's levels and Endless ask for it, as shipped. Number Canopy's board asks for it, with the raised rings, exactly
 * when 'learn' is in the switch (as shipped at step 2), and today's forest and rings with it out. The "Show me" lessons ask only when told to
 * ride (tests/flight-ride-lesson.test.tsx). The forest itself is covered by tests/flight-raised-forest.test.ts, and
 * Number Canopy's ride by tests/flight-ride-canopy.test.ts.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({ stages: [] as { world: string; raised: unknown; scenery: unknown; rings: unknown }[], gl: [] as { onFrame: GLFrame }[] }));
vi.mock('react-native', () => {
  class Value {
    constructor(public value: number) {}
    setValue(v: number) { this.value = v; }
    stopAnimation() {}
    interpolate() { return this; }
  }
  class ValueXY {
    x = 0;
    y = 0;
    setValue() {}
    getTranslateTransform() { return []; }
  }
  return {
    View: 'View',
    Pressable: 'Pressable',
    Platform: { OS: 'ios' },
    Animated: { View: 'AnimatedView', Value, ValueXY, timing: () => ({ start() {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
    AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }), announceForAccessibility() {} },
  };
});
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame }) => {
    runtime.gl.push(p);
    return null;
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/Surface', () => ({ FlightSurface: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', async () => {
  const { flightView } = await import('../src/arcade/games/fruit-bat-flight/three/view');
  return {
    FlightStage: class {
      world = { currentView: flightView(390, 844) };
      constructor(o: { world: string; raised?: unknown; scenery?: unknown; rings?: unknown }) {
        runtime.stages.push({ world: o.world, raised: o.raised, scenery: o.scenery, rings: o.rings });
      }
      setClearTop() {}
      setRings() {}
      update() {}
      render() {}
      dispose() {}
    },
  };
});

const { FlightBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/Board');
const { CanopyBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/CanopyBoard');
const { FlightShowMe } = await import('../src/arcade/games/fruit-bat-flight/play/ShowMe');
const { FLIGHT_3D, RIDE_LOOK } = await import('../src/arcade/games/fruit-bat-flight/play/switch');
const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');
const { canopyLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/canopy');
const { createRaisedRingsSlot, createRingsSlot } = await import('../src/arcade/games/fruit-bat-flight/three/rings');

/** The switch itself, filled and emptied by these tests and put back as shipped afterwards (tests/flight-ride-switch.test.ts pins it). */
const ride = RIDE_LOOK as Set<string>;
const shipped = [...ride];
const turn = (modes: readonly string[]) => {
  ride.clear();
  for (const m of modes) ride.add(m);
};

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.stages.length = 0;
  runtime.gl.length = 0;
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
afterAll(() => turn(shipped));

async function mount(node: React.ReactElement, frames = 0) {
  runtime.stages.length = 0;
  await act(async () => {
    tree = create(node);
  });
  // Whatever builds its forest on the first frame drawn (the lesson) builds it now.
  for (let i = 0; i < frames; i++) runtime.gl[runtime.gl.length - 1].onFrame({} as never, 330, 248, 1 / 60);
  await act(async () => tree!.unmount());
  tree = undefined;
  return runtime.stages[runtime.stages.length - 1];
}

const flightBoard = (level: ReturnType<typeof flightLevel> | 'endless') => (
  <FlightBoard3D level={level!} seed={0} helper={false} active onResult={() => {}} onTone={() => {}} width={390} height={844} />
);

describe('the flying board and RIDE_LOOK', () => {
  it('asks for today\'s forest with the switch emptied, and the raised forest in each mode the switch holds, as shipped too', async () => {
    expect([...shipped].sort(), 'step 2 ships every mode riding').toEqual(['endless', 'learn', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    for (const modes of [[], shipped, ['w1', 'endless'], ['w1'], ['endless']]) {
      turn(modes);
      const w1 = await mount(flightBoard(flightLevel('w1-1')));
      const endless = await mount(flightBoard('endless'));
      expect(w1, `w1 with ${modes.join('+') || 'none'}`).toMatchObject({ world: 'w1', raised: modes.includes('w1') });
      expect(endless, `Endless with ${modes.join('+') || 'none'}`).toMatchObject({ world: 'w1', raised: modes.includes('endless') });
    }
  });

  it('at step 2 (every mode in FLIGHT_3D and RIDE_LOOK, #465), asks for the raised forest in every world\'s levels and in Endless through all six worlds', async () => {
    const flight = FLIGHT_3D as Set<string>;
    const flightShipped = [...flight];
    const all = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
    try {
      for (const m of all) flight.add(m);
      turn(all);
      for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const) {
        for (const n of [1, 8]) expect(await mount(flightBoard(flightLevel(`${w}-${n}`))), `${w}-${n}`).toMatchObject({ world: w, raised: true });
      }
      expect(await mount(flightBoard('endless'))).toMatchObject({ world: 'w1', raised: true, scenery: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] });
      // As shipped (step 2) it is the same: every world's levels and Endless ask for the raised forest.
      flight.clear();
      for (const m of flightShipped) flight.add(m);
      turn(shipped);
      for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const) expect(await mount(flightBoard(flightLevel(`${w}-1`))), `${w} as shipped`).toMatchObject({ world: w, raised: true });
      expect(await mount(flightBoard('endless')), 'Endless as shipped').toMatchObject({ world: 'w1', raised: true, scenery: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] });
      // At step 1 (World 1 and Endless in both switches, injected here), Worlds 2 to 6 still ask for today's forest.
      const stepOne = ['w1', 'endless'];
      flight.clear();
      for (const m of stepOne) flight.add(m);
      turn(stepOne);
      for (const w of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) expect(await mount(flightBoard(flightLevel(`${w}-1`))), `${w} at step 1`).toMatchObject({ world: w, raised: false });
      expect(await mount(flightBoard('endless')), 'Endless at step 1').toMatchObject({ world: 'w1', raised: true, scenery: ['w1'] });
    } finally {
      flight.clear();
      for (const m of flightShipped) flight.add(m);
    }
  });

  it('Number Canopy\'s board asks for the raised forest and rings exactly when \'learn\' is in the switch, as shipped at step 2, and today\'s at step 1', async () => {
    const canopy = () => mount(<CanopyBoard3D level={canopyLevel('learn-1')!} seed={1} helper={false} active onResult={() => {}} onTone={() => {}} width={390} height={844} />);
    expect(shipped, 'Number Canopy rides as shipped').toContain('learn');
    for (const modes of [[], shipped, ['learn'], ['w1', 'endless'], ['w1', 'endless', 'learn']]) {
      turn(modes);
      const stage = await canopy(), on = modes.includes('learn');
      expect(stage, `Number Canopy with ${modes.join('+') || 'none'}`).toMatchObject({ world: 'w1', raised: on, rings: on ? createRaisedRingsSlot : createRingsSlot });
    }
  });

  it('the "Show me" lessons never ask for the raised forest unless told to ride, even with the switch on', async () => {
    turn([...shipped, 'learn']);
    for (const learning of [false, true]) {
      const lesson = await mount(<FlightShowMe learning={learning} />, 2);
      expect(lesson, `Show me (${learning ? 'Number Canopy' : 'flying'})`).toBeTruthy();
      expect(lesson.raised).toBeFalsy();
    }
  });
});
