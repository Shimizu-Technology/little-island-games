import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { GLStage } from '../../../kit3d/GLStage';
import type { ReadPresented, ShownFrames } from '../../../kit3d/shownFrames';
import { ShoreWorld, type Song3DShoreLayout, type Song3DStageFrame } from './shore';

export type Stage3DProps = {
  /** SS1.06's layout for this window: the stage fills its arena, under the 48 pt bar too. */
  readonly layout: Song3DShoreLayout;
  /**
   * The frame to draw, read once per GL frame, so the board's clock (lit rings growing, the guide's ring
   * breathing, the wave) moves without a React render. The board owns every rule and clock.
   */
  readonly read: () => Song3DStageFrame<Song3DShoreLayout>;
  /** Paused or behind a sheet: one still frame is drawn, then nothing until play resumes. */
  readonly active: boolean;
  /** Optional default saved Islander look when `read()` omits `islanderLook`. Never costumed by star unlocks. */
  readonly islanderLook?: IslanderLook;
  /** Optional default Mina star outfit when `read()` omits `outfit`. */
  readonly outfit?: OutfitId;
  /** Optional per-frame callback for the test-build frame meter (dt in seconds, plus shown-frame reader when present). */
  readonly onTick?: (dt: number, shown?: ShownFrames) => void;
  /** Called when Expo supplies the GL context, even if the first picture is still to come. */
  readonly onContextCreate?: () => void;
  /** Called once when the first shore frame has reached the display surface. */
  readonly onFirstDraw?: () => void;
  readonly testID?: string;
};

type ExpoGLFrames = {
  getPresentedFrames?: ReadPresented;
  getFramesDrawn?: (contextId: number) => number | null;
};

/**
 * The 3D Shell Song shore, shells, child's seated Islander and 3D Mina, drawn into one opaque GL view
 * that covers the whole arena, so the shared screen's play scene (its night art, fireflies and weather)
 * never shows through. Touch is never read here: the board hit-tests SS1.06's rectangles, and this view
 * lets every touch pass.
 */
export function Stage3D({ layout, read, active, islanderLook, outfit, onTick, onContextCreate, onFirstDraw, testID = 'song3d-stage' }: Stage3DProps) {
  const world = useMemo(() => new ShoreWorld({ islanderLook, outfit }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => world.dispose(), [world]);
  useEffect(() => { if (islanderLook) world.setIslanderLook(islanderLook); }, [world, islanderLook]);
  useEffect(() => { if (outfit) world.setOutfit(outfit); }, [world, outfit]);
  const reader = useRef(read);
  useLayoutEffect(() => { reader.current = read; }, [read]);
  const tickRef = useRef(onTick);
  useLayoutEffect(() => { tickRef.current = onTick; }, [onTick]);
  const firstDraw = useRef(onFirstDraw);
  useLayoutEffect(() => { firstDraw.current = onFirstDraw; }, [onFirstDraw]);
  const submitted = useRef(false);
  const onFrame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    tickRef.current?.(dt, shown);
    world.update(reader.current());
    world.render(renderer);
    if (firstDraw.current) {
      // Expo's first iOS presentation report marks a handoff to the native layer. The compositor can still show
      // the shared beach over that first handoff, so allow a second presentation before opening the controls.
      const native = Platform.OS === 'ios'
        ? (globalThis as { expo?: { modules?: { ExpoGL?: ExpoGLFrames } } }).expo?.modules?.ExpoGL
        : undefined;
      const readPresented = native?.getPresentedFrames;
      const presented = readPresented
        ? (readPresented((renderer.getContext() as WebGLRenderingContext & { contextId: number }).contextId)?.presented ?? 0) >= 2
        : !native?.getFramesDrawn && submitted.current;
      if (presented) {
        firstDraw.current();
        firstDraw.current = undefined;
      }
      submitted.current = true;
    }
  }, [world]);
  const box: ViewStyle = { position: 'absolute', left: 0, top: 0, width: layout.arena.width, height: layout.arena.height };
  return <View style={box} pointerEvents="none" testID={`${testID}-box`}>
    <GLStage onFrame={onFrame} onContextCreate={onContextCreate} active={active} testID={testID}/>
  </View>;
}
