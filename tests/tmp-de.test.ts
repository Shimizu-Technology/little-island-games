import { it } from 'vitest';
import { vi } from 'vitest';
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
import { HARBOR_WORLDS, harborSkiesOf } from '../src/arcade/games/canoe-cargo/three';
import { apart, rgb } from './helpers/crossing-colour';
const dE = (a: string, b: string) => apart(rgb(a), rgb(b));
it('de', () => {
  for (const time of ['day', 'sunset', 'night'] as const) {
    const rows: string[] = [];
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      const a = harborSkiesOf(HARBOR_WORLDS[i])[time], b = harborSkiesOf(HARBOR_WORLDS[j])[time];
      const p = [dE(a.lagoonNear, b.lagoonNear), dE(a.lagoonFar, b.lagoonFar), dE(a.skyTop, b.skyTop), dE(a.headland, b.headland)].map(Math.round);
      rows.push(`${HARBOR_WORLDS[i]}/${HARBOR_WORLDS[j]} ${p.join(',')} sum ${p.reduce((x, y) => x + y)}`);
    }
    console.log(time, '\n' + rows.join('\n'));
    console.log(HARBOR_WORLDS.map(w => `${w} ${harborSkiesOf(w)[time].lagoonNear} ${harborSkiesOf(w)[time].skyTop}`).join(' | '));
  }
});
