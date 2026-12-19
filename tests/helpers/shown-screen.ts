import { act } from 'react-test-renderer';
import type { GLFrame } from '../../src/arcade/kit3d/GLStage';

/**
 * A screen whose GPU falls behind: JavaScript draws every tick, but for `stalled` ticks nothing new is
 * shown. The JS clock stands still, so a meter that times callbacks sees no slow frame at all.
 */
export function stallingScreen(gl: () => { onFrame: GLFrame }, dt = 1 / 60) {
  let time = 5000;
  return async (steady: number, stalled = 0) => {
    for (let i = 0; i < steady + stalled; i++) {
      time += 1000 / 60;
      const times = i < stalled ? [] : [time];
      await act(async () => gl().onFrame({} as never, 390, 844, dt, () => times));
    }
  };
}
