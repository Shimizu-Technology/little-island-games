/**
 * SS1.16 (issue #615; spec *Everything around the game*, "Performance"): GPU memory does not grow over 10 consecutive
 * rounds. The real 3D Shell Song board draws the real shore (`scene/shore.ts`) across every world and Free Play,
 * with different outfits and Home skies. Each round draws real frames and takes a real shell tap before it unmounts,
 * as Try again and returning to the map unmount it. Only the GL surface stands in: its renderer draws nothing and
 * watches every geometry, material and texture each frame's scene holds.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { gpuResourcesOf, type ShoreWorld as ShoreWorldClass, type Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';
import { song3DLevel } from '../src/arcade/games/shell-song/song/levels3d';
import type { OutfitId } from '../src/arcade/progress';
import type { Atmosphere } from '../src/atmosphere/palette';
import { hostsById, measureText, rectOf } from './helpers/song-3d-mounted';
import { song3DWordAt, song3DWordRound } from '../src/arcade/games/shell-song/play/wordPictures';
import { provedSong, songScoredSeed } from '../src/arcade/games/shell-song/song/proved';

type Resource = BufferGeometry | Material | Texture;
const gpu = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  worlds: [] as ShoreWorldClass[],
  reader: false,
}));

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default },
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-svg', async () => (await import('./helpers/song-3d-mounted')).svg);
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ announce() {}, useScreenReader: () => gpu.reader }));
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
  gpu.gl = null; gpu.worlds = []; gpu.reader = false; live.clear(); seen.clear();
});

it('keeps the GPU budget and disposes letter meshes and the picture shore over ten learning rounds', async () => {
  const { Song3DBoard } = await import('../src/arcade/games/shell-song/play/Board3D');
  gpu.reader = true;
  let mostCalls = 0, mostTriangles = 0;
  for (let round = 0; round < 10; round++) {
    const index = round % 8 + 1;
    const level = song3DLevel(`learn-${index}` as const);
    const width = round % 2 === 0 ? 320 : 1180, height = round % 2 === 0 ? 548 : 820;
    await act(async () => {
      root = TestRenderer.create(<Song3DBoard level={level} width={width} height={height} active helper={false} seed={round}
        onResult={() => {}} onTone={noopTone} outfit="starlight" atmosphere={SKIES[round % SKIES.length]}/>);
    });
    measureText(root!);
    const frame = () => act(async () => {
      gpu.gl!.onFrame(renderer, width, height, 1 / 60);
      gpu.gl!.onFrame(renderer, width, height, 1 / 60);
      const stats = gpu.worlds.at(-1)!.measureFrameStats();
      expect(stats.drawCalls).toBeLessThanOrEqual(120);
      expect(stats.triangles).toBeLessThanOrEqual(120_000);
      mostCalls = Math.max(mostCalls, stats.drawCalls);
      mostTriangles = Math.max(mostTriangles, stats.triangles);
    });
    await frame();
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    await frame();
    await act(async () => { await vi.advanceTimersByTimeAsync(9500); });
    for (const slot of [0, 1, 2]) {
      await act(async () => hostsById(root!, `song3d-reader-shell-${slot}`)[0].props.onPress());
      await act(async () => { await vi.advanceTimersByTimeAsync(310); });
    }
    await frame();
    const pictures = hostsById(root!, /^song3d-picture-\d$/);
    expect(pictures).toHaveLength(3);
    const served = songScoredSeed({ seeds: provedSong.levels[level.id]! }, round);
    const expected = song3DWordRound(index, served).word!.choices;
    expect(pictures.map(node => node.props.accessibilityLabel)).toEqual(expected.map(choice => `Word picture: ${choice}`));
    const correct = pictures.find(node => node.props.accessibilityLabel === `Word picture: ${song3DWordAt(index)}`);
    expect(correct).toBeDefined();
    await act(async () => correct!.props.onPress());
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    await act(async () => root!.unmount());
    root = undefined;
    expect(live.size).toBe(0);
  }
  console.log('ten learning rounds: peak draw calls', mostCalls, 'peak triangles', mostTriangles, 'zero live resources after each');
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ROUNDS = ['w1-1', 'w2-1', 'w3-1', 'w3-5', 'w4-8', 'w5-8', 'w6-8', 'endless', 'w3-6', 'w6-1'] as const;
const SHELLS = [3, 4, 5, 6, 6, 6, 6, 4, 6, 6];
const SLOT_IDS = ['lagoon', 'violet', 'mint', 'sunset', 'gold', 'coral'];
const OUTFITS: readonly OutfitId[] = ['island', 'sunhat', 'explorer', 'starlight'];
const SKIES: readonly Atmosphere[] = [
  { timeOfDay: 'day', weather: 'clear' },
  { timeOfDay: 'sunset', weather: 'leaves' },
  { timeOfDay: 'night', weather: 'fireflies' },
  { timeOfDay: 'day', weather: 'rain' },
];
const noopTone = Object.assign(() => {}, { hold: () => ({ release() {} }) });

it('keeps the touch areas, slot order and GPU budget across ten rounds, with zero resources left after each', async () => {
  const { Song3DBoard } = await import('../src/arcade/games/shell-song/play/Board3D');
  let mostCalls = 0, mostTriangles = 0;
  for (const [round, id] of ROUNDS.entries()) {
    const portrait = round < 7;
    const width = portrait ? 320 : 852, height = portrait ? 568 - 20 : 393;
    // H2 keeps D and T fixed for each window, independent of the number of shells.
    const [expectedD, expectedT] = portrait ? [93, 95] : [131, 164];
    const level = id === 'endless' ? id : song3DLevel(id);
    const frames = (n: number) => act(async () => {
      for (let i = 0; i < n; i++) gpu.gl!.onFrame(renderer, width, height, 1 / 60);
    });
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
          width={width}
          height={height}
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
    const f: Song3DStageFrame = stage.props.read();
    expect(f.phase).toBe('turn');
    expect(new Set(f.layout.shells.map(s => s.area.y)).size, id).toBe(portrait && SHELLS[round] > 3 ? 2 : 1);
    expect(f.layout.shells, id).toHaveLength(SHELLS[round]);
    for (const { area, hit } of f.layout.shells) {
      expect(area.width, `${id} shell width at ${width}×${height}`).toBe(expectedD);
      expect(area.height, `${id} shell height at ${width}×${height}`).toBe(expectedT);
      expect(hit.width, `${id} hit width`).toBeGreaterThanOrEqual(area.width);
      expect(hit.height, `${id} hit height`).toBeGreaterThanOrEqual(area.height);
    }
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
    const shore = gpu.worlds.at(-1)!;
    shore.update({ ...f, wave: 0.4, shells: f.layout.shells.map(() => ({ light: 'lit', since: 1 })) });
    const drawn: string[] = [];
    shore.scene.traverseVisible(object => {
      if (/^shell\.[^.]+$/.test(object.name)) drawn.push(object.name.slice('shell.'.length));
    });
    expect(drawn, `${id} drawn slots`).toEqual(SLOT_IDS.slice(0, SHELLS[round]));
    watch(shore.scene);
    const { drawCalls, triangles } = shore.measureFrameStats();
    expect(drawCalls, id).toBeLessThanOrEqual(120);
    expect(triangles, id).toBeLessThanOrEqual(120_000);
    mostCalls = Math.max(mostCalls, drawCalls);
    mostTriangles = Math.max(mostTriangles, triangles);
    expect(live.size, `${id} resources on the shore`).toBeGreaterThan(50);
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(live.size, `${id} resources after unmount`).toBe(0);
  }
  console.log('ten rounds: peak draw calls', mostCalls, 'peak triangles', mostTriangles, 'zero live resources after each');
});
