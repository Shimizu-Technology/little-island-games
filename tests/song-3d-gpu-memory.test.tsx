/**
 * SS1.16 (issue #615; spec *Everything around the game*, "Performance"): GPU memory does not grow over 10 consecutive
 * rounds. The real 3D Shell Song board draws the real shore (`scene/shore.ts`) for ten rounds, alternating World 1 and
 * Free Play with different outfits and Home skies, each played with real frames and real shell taps and then unmounted,
 * as Try again and returning to the map unmount it. Only the GL surface stands in: its renderer draws nothing and
 * watches every geometry, material and texture each frame's scene holds.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { gpuResourcesOf, type ShoreWorld as ShoreWorldClass } from '../src/arcade/games/shell-song/scene/shore';
import { song3DLevel } from '../src/arcade/games/shell-song/song/levels3d';
import type { OutfitId } from '../src/arcade/progress';
import type { Atmosphere } from '../src/atmosphere/palette';
import { measureText, rectOf } from './helpers/song-3d-mounted';

type Resource = BufferGeometry | Material | Texture;
const gpu = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  worlds: [] as ShoreWorldClass[],
}));

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default },
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path', Circle: 'Circle' }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ announce() {}, useScreenReader: () => false }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => true }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { gpu.gl = p; return null; } }));
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));
// The real shore, each one noted so its own resources are watched too.
vi.mock('../src/arcade/games/shell-song/scene/shore', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/shell-song/scene/shore')>();
  class Watched extends actual.ShoreWorld {
    constructor(...args: ConstructorParameters<typeof actual.ShoreWorld>) {
      super(...args);
      gpu.worlds.push(this);
    }
  }
  return { ...actual, ShoreWorld: Watched };
});

const live = new Set<Resource>(), seen = new Set<Resource>();
function watch(scene: Object3D) {
  const { geometries, materials, textures } = gpuResourcesOf(scene);
  const owned = gpu.worlds.flatMap(w => [...w.ownedResources().geometries, ...w.ownedResources().materials]);
  for (const r of [...geometries, ...materials, ...textures, ...owned] as Resource[]) {
    if (seen.has(r)) continue;
    seen.add(r); live.add(r);
    r.addEventListener('dispose', () => live.delete(r));
  }
}
const renderer = { render: (scene: Object3D) => watch(scene) } as never;

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  gpu.gl = null; gpu.worlds = []; live.clear(); seen.clear();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const W = 393, H = 852 - 59 - 34;
const OUTFITS: readonly OutfitId[] = ['island', 'sunhat', 'explorer', 'starlight'];
const SKIES: readonly Atmosphere[] = [
  { timeOfDay: 'day', weather: 'clear' },
  { timeOfDay: 'sunset', weather: 'leaves' },
  { timeOfDay: 'night', weather: 'fireflies' },
  { timeOfDay: 'day', weather: 'rain' },
];
const noopTone = Object.assign(() => {}, { hold: () => ({ release() {} }) });

async function frames(n: number) {
  await act(async () => { for (let i = 0; i < n; i++) gpu.gl!.onFrame(renderer, W, H, 1 / 60); });
}

it('frees every shore geometry, material and texture when each round ends: no GPU memory growth over 10 consecutive rounds', async () => {
  const { Song3DBoard } = await import('../src/arcade/games/shell-song/play/Board3D');
  const during: number[] = [], after: number[] = [];
  for (let round = 0; round < 10; round++) {
    const level = round % 3 === 0 ? song3DLevel('w1-1') : round % 3 === 1 ? 'endless' : song3DLevel('w1-6');
    await act(async () => {
      root = TestRenderer.create(
        <Song3DBoard
          key={round}
          level={level}
          seed={100 + round}
          helper={round % 2 === 1}
          active
          outfit={OUTFITS[round % OUTFITS.length]}
          atmosphere={SKIES[round % SKIES.length]}
          onResult={() => {}}
          onEnd={() => {}}
          onTone={noopTone}
          width={W}
          height={H}
        />,
      );
    });
    // Advance past the 2.4 s opening rest and Song 1 playback into the child's turn, then perform a real shell tap.
    measureText(root!);
    await frames(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    await frames(5);
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    await frames(3);
    const stage = root!.root.findAll(n => typeof n.props.read === 'function' && n.props.layout)[0];
    const f = stage.props.read();
    expect(f.phase).toBe('turn');
    const area = f.layout.shells[0].area;
    const field = rectOf(root!.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'song3d-field')[0]);
    const surface = root!.root.findAll(n => typeof n.type === 'string' && (n.props.testID === 'song3d-touch' || n.props['data-testid'] === 'song3d-touch'))[0];
    const ev = {
      pointerId: round + 1, clientX: area.x + area.width / 2, clientY: area.y + area.height / 2, button: 0, preventDefault() {},
      currentTarget: { getBoundingClientRect: () => ({ left: field.x, top: field.y }), setPointerCapture() {} },
    };
    await act(async () => { surface.props.onPointerDown(ev); });
    await frames(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(180); });
    await act(async () => { surface.props.onPointerUp(ev); });
    await frames(5);
    during.push(live.size);
    await act(async () => { root!.unmount(); });
    root = undefined;
    after.push(live.size);
  }
  console.log('live GPU resources during each round', during.join(' '), 'after each', after.join(' '));
  expect(during[0]).toBeGreaterThan(50);
  // Every round disposes cleanly: zero resources remain live after each round unmounts.
  expect(Math.max(...after)).toBe(0);
  expect(Math.min(...after)).toBe(0);
  expect(Math.max(...during) - Math.min(...during)).toBeLessThanOrEqual(6);
  expect(after[9]).toBeLessThan(during[9]);
});
