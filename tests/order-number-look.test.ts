/**
 * order p2.07 (issue #518): how Number Stand's numbers look (play/numberLook.ts). Numbers up to 5 show as dots and bigger
 * ones as numerals, at 4.5:1 or better against their fruit under every Home sky: the fruit lit straight on and as the
 * camera sees it, through the scene's own lights, as tests/order-sky.test.ts measures the fruit. The card's marks keep
 * 4.5:1 against the card. Planted fault: a dark ink on the fruit (#24414A) fails the fruit check.
 */
import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import type { FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { NUMBER_KINDS } from '../src/arcade/games/tall-order/order/number';
import { FRUIT_COLOURS, fruitGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { CARD_MARK_BACKGROUND, CARD_MARK_INK, DOTS_UP_TO, NUMBER_CONTRAST, NUMBER_INK, numberMark } from '../src/arcade/games/tall-order/play/numberLook';
import { contrast, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { framingOf, roundAt, viewNamed } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander' }));

/** The fruit's two looks: lit straight on, and its average over what the camera sees, each face lit with its own normal. */
function fruitLooks(world: StandWorld, kind: FruitKind): { name: string; colour: Rgb }[] {
  const made = fruitGeometry(kind), g = made.index ? made.toNonIndexed() : made;
  const toward = world.camera.getWorldDirection(new Vector3()).negate(), p = g.getAttribute('position'), c = g.getAttribute('color');
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3(), sum = [0, 0, 0];
  let total = 0;
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); d.fromBufferAttribute(p, t + 2);
    n.crossVectors(b.clone().sub(a), d.clone().sub(a));
    const area = n.length() / 2;
    if (area === 0) continue;
    n.normalize();
    const shown = area * n.dot(toward);
    if (shown <= 0) continue;
    const surface = [0, 1, 2].map(k => (c.getComponent(t, k) + c.getComponent(t + 1, k) + c.getComponent(t + 2, k)) / 3) as unknown as Rgb;
    const colour = lit(surface, lightOn(world.scene, [n.x, n.y, n.z]));
    for (const k of [0, 1, 2]) sum[k] += colour[k] * shown;
    total += shown;
  }
  if (g !== made) g.dispose();
  made.dispose();
  return [{ name: `${kind} straight on`, colour: lit(FRUIT_COLOURS[kind], lightOn(world.scene, [0, 0, 1])) }, { name: `${kind} as seen`, colour: sum.map(v => v / total) as unknown as Rgb }];
}

/** The lowest contrast `ink` keeps against every Number Stand fruit, under every sky and weather. */
function worstOnFruit(ink: string): { least: number; at: string } {
  const world = new StandWorld(defaultLook, 'island' as never);
  let least = Infinity, at = '';
  for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
    world.update({ state: roundAt(0, []), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: true, dt: 0, atmosphere: { timeOfDay, weather } });
    for (const kind of NUMBER_KINDS) for (const look of fruitLooks(world, kind)) {
      const c = contrast(rgb(ink), look.colour);
      if (c < least) { least = c; at = `${timeOfDay} ${weather}, ${look.name}`; }
    }
  }
  world.dispose();
  return { least, at };
}

describe('Number Stand\'s numbers', () => {
  it('up to 5 as dots, set out as on a die, and bigger as numerals', () => {
    for (let n = 1; n <= 20; n++) {
      const mark = numberMark(n);
      if (n <= DOTS_UP_TO) {
        expect('dots' in mark && mark.dots.length).toBe(n);
        if ('dots' in mark) for (const d of mark.dots) { expect(d.x).toBeGreaterThan(0); expect(d.x).toBeLessThan(1); expect(d.y).toBeGreaterThan(0); expect(d.y).toBeLessThan(1); }
      } else expect(mark).toEqual({ numeral: `${n}` });
    }
    expect(numberMark(0)).toEqual({ dots: [] });
  });

  it('the light marks keep at least 4.5:1 against every Number Stand fruit, lit by every sky, straight on and as seen', () => {
    expect(NUMBER_CONTRAST).toBe(4.5);
    const { least, at } = worstOnFruit(NUMBER_INK);
    expect(least, at).toBeGreaterThanOrEqual(4.5);
  });

  it('a dark ink would not (the planted fault), so the fruit check really measures the lit fruit', () => {
    expect(worstOnFruit('#24414A').least).toBeLessThan(4.5);
  });

  it('the card\'s marks keep at least 4.5:1 against the card, the same under every sky', () => {
    expect(contrast(rgb(CARD_MARK_INK), rgb(CARD_MARK_BACKGROUND))).toBeGreaterThanOrEqual(4.5);
  });
});
