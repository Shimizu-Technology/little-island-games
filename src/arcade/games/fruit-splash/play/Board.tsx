import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { GLStage } from '../../../kit3d/GLStage';
import type { ArcadeFixedResult } from '../../../plays';
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import type { SplashResult } from '../splash/engine';
import { splashFrame } from './frame';
import { SplashHud } from './Hud';
import { SplashRun, type SplashFixed, type SplashHud as Hud } from './run';
import { createSplashWorld } from './StandInWorld';
import { SplashSurface } from './Surface';
import { screenToLagoon, splashView } from './view';
import { SURFACE_LABEL, TAP_TO_CONTINUE } from './words';

export type SplashBoardProps = {
  level: ArcadeLevel | 'endless';
  seed: number;
  helper: boolean;
  active: boolean;
  onResult: (result: ArcadeResult, helped?: boolean) => void;
  onEnd?: (fixed: ArcadeFixedResult) => void;
  overlayTop?: number;
  width: number;
  height: number;
  /** Plays the round through the board's own run before each frame; tests only. */
  driver?: { play(run: SplashRun): void };
};

/** The shared result card takes the plain result: `helped` goes beside it. */
export const plainResult = ({ helped: _, ...r }: SplashResult): ArcadeResult => r;
const fixedOf = (f: SplashFixed): ArcadeFixedResult => ({ result: plainResult(f.result), helped: f.helped });

/**
 * One Fruit Splash round on the tracer's stand-in board (splash p1.08). The round lives outside React (run.ts), the
 * board is drawn each frame from the engine's state through `SplashFrame` (frame.ts), and touches reach the engine as
 * lagoon points through the view's mapping (view.ts). The score and Free Play's Finish (Hud.tsx), "Tap to continue"
 * and the count are drawn above the touch surface, as its siblings.
 */
export function SplashBoard({ level, seed, helper, active, onResult, onEnd, overlayTop = 0, width, height, driver }: SplashBoardProps) {
  const reduced = useReducedMotion();
  const [run] = useState(() => new SplashRun({ level: level === 'endless' ? level : level.id, seed, helper }));
  // One world per round: the board is keyed by round.
  const [world] = useState(createSplashWorld);
  useEffect(() => () => world.dispose(), [world]);
  const [hud, setHud] = useState<Hud>(() => run.currentHud);
  const view = useMemo(() => splashView(width, height, overlayTop), [width, height, overlayTop]);

  const latest = useRef({ onResult, onEnd });
  useLayoutEffect(() => { latest.current = { onResult, onEnd }; }, [onResult, onEnd]);
  const ended = useCallback((fixed: SplashFixed) => latest.current.onEnd?.(fixedOf(fixed)), []);
  const done = useCallback((r: SplashResult) => latest.current.onResult(plainResult(r), r.helped), []);
  useLayoutEffect(() => { run.configure({ active, helper, onHud: setHud, onEnd: ended, onDone: done }); }, [run, active, helper, ended, done]);
  useEffect(() => () => run.release(), [run]);

  // Any change of size freezes the round, as Pause does.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  const clock = useRef(0);
  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number) => {
    if (dt > 0) driver?.play(run);
    run.step(dt);
    if (dt > 0 && run.state.hold === 'none') clock.current += dt;
    world.update(splashFrame(run.state, view, clock.current, reduced));
    world.render(renderer);
  }, [run, world, view, reduced, driver]);

  // Touches arrive in points from the board's top-left; the rules take lagoon points.
  const touch = useMemo(() => ({
    down: (id: number, x: number, y: number) => { const p = screenToLagoon(view, x, y); run.touchDown(id, p.x, p.y); },
    move: (id: number, x: number, y: number) => { const p = screenToLagoon(view, x, y); run.touchMove(id, p.x, p.y); },
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
    tap: () => run.readerTap(),
  }), [run, view]);
  const finish = useCallback(() => run.finish(), [run]);

  const notice: ViewStyle = { position: 'absolute', left: view.band.x, width: view.band.width, top: view.band.y + view.band.height * 0.35, alignItems: 'center' };
  return <View style={styles.fill} testID="splash-board">
    <GLStage onFrame={frame} active={active} testID="splash-gl"/>
    <SplashSurface active={active && !hud.over} label={SURFACE_LABEL} {...touch}/>
    {hud.hold === 'tap' && !hud.over ? <View pointerEvents="none" testID="splash-tap" style={notice}>
      <Text maxFontSizeMultiplier={1.6} style={styles.notice}>{TAP_TO_CONTINUE}</Text>
    </View> : null}
    {hud.count !== null ? <View pointerEvents="none" testID="splash-count" style={notice} accessibilityLiveRegion="polite" accessibilityLabel={`${hud.count}`}>
      <Text maxFontSizeMultiplier={1.2} style={styles.count}>{hud.count}</Text>
    </View> : null}
    <SplashHud score={hud.score} freePlay={level === 'endless'} active={active} over={hud.over} onFinish={finish}/>
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  notice: { color: '#173D4A', fontSize: 22, fontWeight: '900', textAlign: 'center', backgroundColor: 'rgba(255,248,232,.88)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
};
