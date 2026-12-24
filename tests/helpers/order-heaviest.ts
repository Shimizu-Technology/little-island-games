/**
 * The heaviest Islander a child can choose, for the drawing-budget tests of Tall Order's 3D beach (order p1.09, p1.10).
 * It builds a real StandWorld, so a test that uses it mocks react-native-svg as the scene tests do.
 */
import type { Mesh } from 'three';
import { accessories, defaultLook, hairStyles, hats, outfits, shoes, type IslanderLook } from '../../src/islander/look';
import { StandWorld } from '../../src/arcade/games/tall-order/three/StandWorld';

/** The heaviest Islander a child can choose: each category's heaviest option, combined (as tests/beach-3d-scene.test.ts). */
export function heaviestLook(): IslanderLook {
  const count = (world: StandWorld) => { let t = 0; world.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; }); return t; };
  const world = new StandWorld(defaultLook);
  let look: IslanderLook = { ...defaultLook, brows: 'bold', lashes: 'lashes', cheeks: 'rosy', freckles: 'freckles' };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { world.setLook({ ...look, [key]: option }); const t = count(world); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles); pick('hat', hats); pick('outfit', outfits); pick('accessory', accessories); pick('shoes', shoes);
  world.dispose();
  return look;
}
