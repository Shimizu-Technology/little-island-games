import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { View, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { Song3DLayout } from '../play/layout';
import { ShoreWorld, type Song3DStageFrame } from './shore';

export type Stage3DProps = {
  /** SS1.06's layout for this window: the stage fills its arena, under the 48 pt bar too. */
  readonly layout: Song3DLayout;
  /**
   * The frame to draw, read once per GL frame, so the board's clock (lit rings growing, the guide's ring
   * breathing, the wave) moves without a React render. The board owns every rule and clock.
   */
  readonly read: () => Song3DStageFrame;
  /** Paused or behind a sheet: one still frame is drawn, then nothing until play resumes. */
  readonly active: boolean;
  /** Optional default saved Islander look when `read()` omits `islanderLook`. Never costumed by star unlocks. */
  readonly islanderLook?: IslanderLook;
  /** Optional default Mina star outfit when `read()` omits `outfit`. */
  readonly outfit?: OutfitId;
  /** Optional per-frame callback for the test-build frame meter (dt in seconds, plus shown-frame reader when present). */
  readonly onTick?: (dt: number, shown?: ShownFrames) => void;
  readonly testID?: string;
};

/**
 * The 3D Shell Song shore, shells, child's seated Islander and 3D Mina, drawn into one opaque GL view
 * that covers the whole arena, so the shared screen's play scene (its night art, fireflies and weather)
 * never shows through. Touch is never read here: the board hit-tests SS1.06's rectangles, and this view
 * lets every touch pass.
 */
export function Stage3D({ layout, read, active, islanderLook, outfit, onTick, testID = 'song3d-stage' }: Stage3DProps) {
  const world = useMemo(() => new ShoreWorld({ islanderLook, outfit }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => world.dispose(), [world]);
  useEffect(() => { if (islanderLook) world.setIslanderLook(islanderLook); }, [world, islanderLook]);
  useEffect(() => { if (outfit) world.setOutfit(outfit); }, [world, outfit]);
  const reader = useRef(read);
  useLayoutEffect(() => { reader.current = read; }, [read]);
  const tickRef = useRef(onTick);
  useLayoutEffect(() => { tickRef.current = onTick; }, [onTick]);
  const onFrame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    tickRef.current?.(dt, shown);
    world.update(reader.current());
    world.render(renderer);
  }, [world]);
  const box: ViewStyle = { position: 'absolute', left: 0, top: 0, width: layout.arena.width, height: layout.arena.height };
  return <View style={box} pointerEvents="none" testID={`${testID}-box`}>
    <GLStage onFrame={onFrame} active={active} testID={testID}/>
  </View>;
}
