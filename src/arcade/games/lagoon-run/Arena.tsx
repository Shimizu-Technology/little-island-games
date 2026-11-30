import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { WorldId } from '../../types';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { lagoonLook } from './look';
import { stageLayout } from './camera';
import { ArenaSizeContext, StageContext } from './stage';
import { RunAmbient, RunBackdrop, RunForeground } from './Backdrop';

export type LagoonInsets = Pick<EdgeInsets, 'left' | 'right' | 'bottom'>;

/**
 * Full-bleed Lagoon arena (no letterbox). When `canvas` is true, renders full-bleed GPU canvas
 * children directly at the arena's measured logical size without mounting legacy SVG backdrop layers.
 */
export function RunArena({
  world,
  children,
  hud,
  overlay,
  controls,
  active,
  canvas = false,
  onArenaSize,
}: {
  world: WorldId;
  children: React.ReactNode;
  hud: React.ReactNode;
  overlay?: React.ReactNode;
  controls: React.ReactNode;
  active: boolean;
  canvas?: boolean;
  onArenaSize?: (width: number, height: number) => void;
}) {
  const [size, setSize] = useState({ w: 390, h: 660 });
  const layout = useMemo(() => stageLayout(size.w, size.h), [size.w, size.h]);
  const arenaSize = useMemo(() => ({ width: size.w, height: size.h }), [size.w, size.h]);
  const look = lagoonLook(world);
  return <View testID="run-field" style={{ flex: 1, overflow: 'hidden', backgroundColor: look.water[1] }} onLayout={e => { const { width, height } = e.nativeEvent.layout; if (width && height && (width !== size.w || height !== size.h)) { setSize({ w: width, h: height }); onArenaSize?.(width, height); } }}>
    {!canvas && <RunBackdrop world={world} layout={layout} width={size.w} height={size.h}/>}
    <ArenaSizeContext.Provider value={arenaSize}>
      <StageContext.Provider value={layout}>
        {canvas
          ? <View style={StyleSheet.absoluteFill}>{children}</View>
          : <View style={{ position: 'absolute', left: 0, top: 0, width: layout.width, height: layout.height, transform: [{ scale: layout.scale }], transformOrigin: [0, 0, 0], overflow: 'hidden' }}>{children}</View>}
      </StageContext.Provider>
    </ArenaSizeContext.Provider>
    {!canvas && <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: layout.width, height: layout.height, transform: [{ scale: layout.scale }], transformOrigin: [0, 0, 0] }}><RunAmbient world={world} layout={layout} active={active}/></View>}
    {!canvas && <RunForeground world={world} layout={layout} width={size.w} height={size.h}/>}
    {overlay}
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>{hud}</View>
    <View pointerEvents="box-none" testID="run-controls" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{controls}</View>
  </View>;
}
