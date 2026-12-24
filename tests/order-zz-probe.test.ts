import { it, vi } from 'vitest';
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
import { defaultLook } from '../src/islander/look';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { faceBox, framingOf, roundAt, towerOf, viewNamed, everyLook } from './helpers/order-3d';
import { Box3, Mesh } from 'three';

it('probe', () => {
  const t0 = Date.now();
  for (const label of ['iPhone 15 upright', 'iPad mini sideways']) {
    const f = framingOf(viewNamed(label));
    for (const tray of [-0.12, 0.12]) {
      const w = new StandWorld({ ...defaultLook, cheeks: 'rosy', accessory: 'safety-goggles' });
      const b = new StandWorld({ ...defaultLook, cheeks: 'rosy' });
      for (const x of [w, b]) x.update({ state: roundAt(tray, towerOf(3)), framing: f, reducedMotion: true, dt: 0 });
      console.log(label, tray, JSON.stringify(faceBox(w, b, f, tray)), JSON.stringify(w.measureFrameStats()));
      // Islander front z vs fruit
      const box = new Box3().setFromObject(w.islanderRoot);
      console.log('islander z', box.min.z, box.max.z);
      w.dispose(); b.dispose();
    }
  }



});
