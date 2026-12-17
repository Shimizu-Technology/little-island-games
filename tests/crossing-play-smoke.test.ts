import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
import { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { crossingLevel, crossingSeed } from '../src/arcade/games/crab-crossing/crossing/levels';
import { projectGridPoint } from '../src/arcade/games/crab-crossing/three/camera';
const look = { skinTone: 'honey', hairStyle: 'ponytail', hairColor: 'espresso', outfit: 'island', hat: 'none', accessory: 'none' } as never;
describe('smoke', () => {
  it('runs', () => {
    const lvl = crossingLevel('w1-1')!;
    const run = new CrossingRun(lvl, crossingSeed(lvl, 0), false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    const stage = new CrossingStage(run.state, 'w1', look, { kind: 'finish', row: lvl.distance });
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) run.hop('up');
      run.step(1 / 60);
      stage.update(run.state, { dt: 1 / 60, width: 390, height: 844, reduced: false, held: false, idle: run.idle });
    }
    const cam = stage.world.cameraState;
    const p = projectGridPoint(cam, run.state.row, run.state.x, 390, 844, 0);
    console.log(run.state.row, run.state.furthest, run.state.lives, run.state.phase, cam, p, stage.world.measureFrameStats());
    stage.dispose();
  });
});
