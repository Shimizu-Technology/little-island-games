/**
 * SS1.10: the 3D Shell Song stage component. It fills the arena with one GL view that lets every touch
 * pass, draws the frame the board hands it on every GL frame (so the board's clock moves the rings with no
 * React render), and frees its shore when it goes.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { song3DLayout } from '../src/arcade/games/shell-song/play/layout';
import type { Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';

const gl = vi.hoisted(() => ({ props: null as null | { onFrame: GLFrame; active: boolean; testID?: string } }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'web' } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean; testID?: string }) => { gl.props = p; return null; } }));

const { Stage3D } = await import('../src/arcade/games/shell-song/scene/Stage3D');
const { ShoreWorld } = await import('../src/arcade/games/shell-song/scene/shore');

let tree: ReactTestRenderer | undefined;
afterEach(() => { act(() => tree?.unmount()); tree = undefined; gl.props = null; vi.restoreAllMocks(); });

describe('Shell Song 3D: the stage', () => {
  it('fills the arena with a GL view that passes every touch, and draws the board\'s frame each GL frame', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const layout = song3DLayout(844, 390, { top: 0, bottom: 21, left: 47, right: 47 }, 1, 6, 'world');
    const update = vi.spyOn(ShoreWorld.prototype, 'update');
    const firstDraw = vi.fn();
    let clock = 0;
    const read = (): Song3DStageFrame => ({ layout, clock, reducedMotion: false, shells: [{ light: 'guide', since: clock }] });
    act(() => { tree = create(<Stage3D layout={layout} read={read} active onFirstDraw={firstDraw}/>); });
    const box = tree!.root.findByProps({ testID: 'song3d-stage-box' });
    expect(box.props.pointerEvents).toBe('none');
    expect(box.props.style).toEqual({ position: 'absolute', left: 0, top: 0, width: layout.arena.width, height: layout.arena.height });
    expect(gl.props?.active).toBe(true);
    const render = vi.fn();
    const renderer = { render } as unknown as WebGLRenderer;
    for (const t of [0.1, 0.5]) { clock = t; gl.props!.onFrame(renderer, 100, 100, 1 / 60); }
    // Two GL frames, two reads of the board's clock: no React render in between.
    expect(update.mock.calls.map(c => (c[0] as Song3DStageFrame).clock)).toEqual([0.1, 0.5]);
    expect(render).toHaveBeenCalledTimes(2);
    expect(render.mock.calls[0][1]).toBeDefined();
    expect(firstDraw).toHaveBeenCalledTimes(1);
  });

  it('frees its shore when it unmounts', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const dispose = vi.spyOn(ShoreWorld.prototype, 'dispose');
    const layout = song3DLayout(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, 1, 3, 'world');
    act(() => { tree = create(<Stage3D layout={layout} read={() => ({ layout, clock: 0, reducedMotion: true })} active={false}/>); });
    expect(dispose).not.toHaveBeenCalled();
    act(() => tree!.unmount());
    tree = undefined;
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('forwards the child\'s saved Islander look and Mina\'s star outfit without rebuilding the world', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const setLook = vi.spyOn(ShoreWorld.prototype, 'setIslanderLook');
    const setOutfit = vi.spyOn(ShoreWorld.prototype, 'setOutfit');
    const layout = song3DLayout(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, 1, 3, 'world');
    const read = (): Song3DStageFrame => ({ layout, clock: 0, reducedMotion: false, phase: 'rest' });
    act(() => {
      tree = create(<Stage3D layout={layout} read={read} active outfit="sunhat" islanderLook={{ skinTone: 'earth', hairStyle: 'curls', hairColor: 'auburn', outfit: 'sundress', hat: 'woven-sunhat', accessory: 'glasses' }}/>);
    });
    act(() => {
      tree!.update(<Stage3D layout={layout} read={read} active outfit="starlight" islanderLook={{ skinTone: 'cocoa', hairStyle: 'afro-puffs', hairColor: 'midnight', outfit: 'explorer', hat: 'cap', accessory: 'backpack' }}/>);
    });
    expect(setLook).toHaveBeenCalled();
    expect(setOutfit).toHaveBeenCalledWith('starlight');
  });
});
