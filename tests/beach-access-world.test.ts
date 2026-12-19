/**
 * BB1.22 (issue #290), the real 3D beach in every round: World 1 to World 6, Counting Coast by twos and by fives,
 * and Free Play, on the scenery each is really given with every world on. Under all fifteen Home skies and weathers
 * the drawn ball, its ink, the paddles, the drop-in ring (at the opacity it is really drawn) and the side rails
 * stand out from the lit sand. With Reduce Motion on, whole matches drop every listed decoration, and keep the ball,
 * the paddles, the tide and the shrinking drop-in ring exactly as they are. All names here are made up.
 */
import { describe, expect, it, vi } from 'vitest';
import type { InstancedMesh, Mesh, MeshBasicMaterial, Object3D } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import { coralIslander } from '../src/arcade/familyLearners';
import { SERVE_WAIT_TICKS, TICK } from '../src/arcade/games/beach-ball/play/constants';
import { BeachEffects, CALM_SECONDS, type EffectsFrame } from '../src/arcade/games/beach-ball/play/effects';
import { beachPlayReduce, beachPlayStep, createBeachPlay, type BeachEvent, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { ringX } from '../src/arcade/games/beach-ball/play/court';
import { DEEP } from '../src/arcade/games/beach-ball/play/Hud';
import { beachScene } from '../src/arcade/games/beach-ball/play/scene';
import { beachScenery, sceneryAt } from '../src/arcade/games/beach-ball/play/scenery';
import { ballAt } from '../src/arcade/games/beach-ball/play/shape';
import { courtOf } from '../src/arcade/games/beach-ball/play/state';
import { BALL_R, BeachWorld, PADDLE_DESIGN_IDS, type BeachEffectKind } from '../src/arcade/games/beach-ball/three';
import { BEACH_DEVICES } from './helpers/beach-devices';
import { ALL_3D, childAt, midRally, MODES, ROUNDS, type BeachRound } from './helpers/beach-rounds';
import { topTones } from './helpers/beach-tones';
import { contrast, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

type Internals = {
  ring: Object3D;
  rails: { lit: Mesh };
  crowns: { mesh: InstancedMesh }; ripples: { mesh: InstancedMesh };
  balls: { group: Object3D; lit: Mesh; shadow: Mesh; trail: Mesh }[];
  paddles: { group: Object3D; lit: Mesh }[];
  tiredOutline: Mesh;
};
const inside = (w: BeachWorld) => w as unknown as Internals;
const PHONE = BEACH_DEVICES[1];
const SKIES: readonly Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
type Design = (typeof PADDLE_DESIGN_IDS)[number];
const sceneOf = (round: BeachRound, s: BeachPlayState, fx: EffectsFrame, clock: number, reducedMotion: boolean, extra: { atmosphere?: Atmosphere; design?: Design } = {}) =>
  beachScene(s, { width: PHONE.w, height: PHONE.h, insets: { top: PHONE.top, bottom: PHONE.bottom }, clock, reducedMotion, design: 'island', scenery: beachScenery(round.level, ALL_3D), fx, ...extra });
const of = (f: EffectsFrame, kind: BeachEffectKind) => f.pieces.filter(p => p.kind === kind);

describe('every Home sky and weather', () => {
  for (const round of ROUNDS) it(`${round.tag}: the ball, the paddles, the drop-in ring, the side rails and the score marks stand out from the lit sand`, () => {
    const world = new BeachWorld(defaultLook, coralIslander), w = inside(world);
    const fx = new BeachEffects(), low: string[] = [];
    let lowest = Infinity;
    const tiers = round.level === 'endless' ? [0, 1, 2, 3, 4, 5] : [0];
    for (const tier of tiers) {
      // One ball is in play beside one on its way down, at the ring's first, middle and last moments.
      const rally = { ...midRally(round, 'together'), tier };
      const ringAtTick = (wait: number): BeachPlayState => ({ ...rally, balls: [rally.balls[0], ballAt(228, 350, 0, 260, wait, 260, 0, null)] });
      for (const atmosphere of SKIES) {
        const check = (name: string, colour: Rgb, sand: Rgb) => {
          const c = contrast(colour, sand);
          lowest = Math.min(lowest, c);
          if (c < 3) low.push(`${name} ${c.toFixed(2)} on tier ${tier} ${atmosphere.timeOfDay} ${atmosphere.weather}`);
        };
        for (const [k, wait] of [SERVE_WAIT_TICKS, SERVE_WAIT_TICKS / 2, 1].entries()) for (const reduced of [false, true]) {
          const s = ringAtTick(wait), f = fx.frame(s, reduced);
          world.update(sceneOf(round, s, f, 1, reduced, { atmosphere }));
          expect(world.currentLook.id).toBe(sceneryAt(beachScenery(round.level, ALL_3D), tier));
          const light = lightOn(world.scene), sand = lit(world.currentLook.sky.sand, light);
          // The ring is drawn unlit, at its own alpha times the opacity this very piece was drawn with.
          const pool = world.effectPools['drop-ring'], colour = pool.mesh.geometry.getAttribute('color');
          expect(of(f, 'drop-ring')).toHaveLength(1);
          const drawn = pool.opacity!.getX(0);
          expect(drawn).toBeCloseTo(of(f, 'drop-ring')[0].opacity!, 6);
          check(`drop-in ring at moment ${k}`, laid([colour.getX(0), colour.getY(0), colour.getZ(0)], sand, colour.getW(0) * drawn), sand);
          if (k > 0 || reduced) continue;
          for (const t of topTones(w.balls[0].lit.geometry).filter(x => x.share > 0.1)) check(`ball ${t.hex}`, lit(t.rgb, light), sand);
          check('ink', rgb(`#${world.materials.ink.color.getHexString()}`), sand);
          const rail = topTones(w.rails.lit.geometry)[0];
          check(`side rail ${rail.hex}`, lit(rail.rgb, light), sand);
          // Two players' score marks stand on the dry sand beside the right rail, and text is drawn unlit.
          const side = lit(world.currentLook.sky.sideSand, light);
          for (const seat of [0, 1] as const) check(`Seat ${seat} score mark`, rgb(DEEP[seat]), side);
          // Both seats' paddles are checked in each design the child can choose.
          for (const design of PADDLE_DESIGN_IDS) {
            world.update(sceneOf(round, s, f, 1, reduced, { atmosphere, design }));
            for (const seat of [0, 1] as const) {
              const t = topTones(w.paddles[seat].lit.geometry)[0];
              check(`${seat === 0 ? design : 'Seat 1'} paddle ${t.hex}`, lit(t.rgb, light), sand);
            }
          }
        }
      }
    }
    world.dispose();
    expect([...new Set(low)]).toEqual([]);
    expect(lowest).toBeGreaterThanOrEqual(3);
  });
});

const FRAME = 1 / 60;
/** This counts what a whole match shows with motion on, so a round where nothing happened can never pass the calm checks. */
type Seen = { roll: number; trail: number; sparks: number; confetti: number; dip: number; lift: number; streaks: number; flares: number; rings: number; tide: number; travel: number; drag: number };

describe('Reduce Motion through whole matches', () => {
  for (const round of ROUNDS) for (const mode of MODES) it(`${round.tag}, ${mode === 'solo' ? 'one player' : 'two players'}: removes exactly the listed decorations and keeps the play`, () => {
    const seat1 = mode === 'together' ? coralIslander : null;
    const worlds = [new BeachWorld(defaultLook, seat1), new BeachWorld(defaultLook, seat1)] as const;
    const fx = [new BeachEffects(), new BeachEffects()] as const;
    const seen: Seen = { roll: 0, trail: 0, sparks: 0, confetti: 0, dip: 0, lift: 0, streaks: 0, flares: 0, rings: 0, tide: 0, travel: 0, drag: 0 };
    let s = createBeachPlay(round.id, 22, false, mode, 'gentle', 0), clock = 0, n = 0, calmCrowns = '';
    let walls: { x: number; y: number; at: number }[] = [];
    for (const seat of mode === 'solo' ? [0] as const : [0, 1] as const) s = beachPlayReduce(s, { type: 'down', id: 11 + seat, x: s.paddles[seat].x, y: seat === 0 ? 535 : 65 });
    const heard: BeachEvent[] = [];
    for (; n < 60 * 240; n++) {
      if (round.target[mode] === null && s.tier === 5 && s.tideClock * TICK > 4) break;
      const before = s;
      for (const seat of mode === 'solo' ? [0] as const : [0, 1] as const) {
        const goal = childAt(s, seat), ball = s.balls.find(b => b.wait === 0 && b.vy > 0 && b.y > 430 && b.y < 511);
        // Player 1 slides into each ball as it lands, so some returns are flicks and draw a ribbon trail.
        const x = goal !== null && seat === 0 && ball ? goal - (511 - ball.y) * 0.9 : goal;
        if (x !== null) s = beachPlayReduce(s, { type: 'move', id: 11 + seat, x, y: seat === 0 ? 535 : 65 });
      }
      heard.length = 0;
      s = beachPlayStep(s, { type: 'tick' }, FRAME, heard);
      if (s.phase !== 'play' && s.phase !== 'celebrate') break;
      clock += FRAME;
      for (const e of heard) if (e.cue === 'wall') walls.push({ x: e.x, y: e.y, at: clock });
      walls = walls.filter(b => clock - b.at < CALM_SECONDS);
      for (const f of fx) f.step(s, heard, clock);
      const lively = fx[0].frame(s, false), calm = fx[1].frame(s, true);

      // What stays is the same with motion off as on: the tide's ring, the drop-in ring and the cheer.
      expect(calm.ring).toEqual(lively.ring);
      expect(of(calm, 'drop-ring')).toEqual(of(lively, 'drop-ring'));
      expect(calm.seats.map(x => [x.celebrate, x.dim])).toEqual(lively.seats.map(x => [x.celebrate, x.dim]));
      // Loose sparks, confetti, streaks, the gust, trails, rolling spin, and the paddle's dip and tilt are all gone.
      for (const kind of ['spark', 'confetti', 'wind-streak'] as const) expect(of(calm, kind), kind).toEqual([]);
      expect(calm.gust).toBe(0);
      expect(calm.balls.every(b => b.trail === null && b.spin === undefined)).toBe(true);
      expect(calm.seats.every(x => x.rebound === null)).toBe(true);
      // Each wall bounce of the last 0.25 s, up to the newest four, has one steady highlight and no other does.
      expect(of(calm, 'wall-flare').map(p => [p.x, p.y, p.opacity, p.scale])).toEqual(walls.slice(-4).map(b => [b.x < 180 ? 0 : 360, b.y, 0.8, undefined]));
      for (const p of of(calm, 'surf-splash')) expect([p.opacity, p.scale ?? 1]).toEqual([1, 1]);

      seen.sparks += of(lively, 'spark').length;
      seen.confetti += of(lively, 'confetti').length;
      seen.streaks += of(lively, 'wind-streak').length;
      seen.flares += of(calm, 'wall-flare').length;
      seen.rings += of(calm, 'drop-ring').length;
      seen.travel += Math.abs(s.balls[0].y - before.balls[0].y);
      seen.drag += Math.abs(s.paddles[0].x - before.paddles[0].x);
      // The real beach draws every sixth frame, and every frame on which a cue was raised.
      if (n % 6 !== 0 && heard.length === 0) continue;
      worlds[0].update(sceneOf(round, s, lively, clock, false));
      worlds[1].update(sceneOf(round, s, calm, clock, true));
      const [a, b] = [inside(worlds[0]), inside(worlds[1])];
      // The tide pool's ring is drawn where the rules bounce balls off it, and it drifts the same with motion on or off.
      const court = courtOf(s);
      expect([a.ring.visible, b.ring.visible]).toEqual([court.pool, court.pool]);
      if (court.pool) {
        expect([a.ring.position.x, b.ring.position.x]).toEqual([ringX(court, s.tideClock), ringX(court, s.tideClock)]);
        seen.tide = Math.max(seen.tide, Math.abs(b.ring.position.x - 180));
      }
      b.balls.forEach((slot, i) => {
        expect(slot.group.visible).toBe(a.balls[i].group.visible);
        if (!slot.group.visible) return;
        // The ball sits on its true spot with its shadow right under it: no sun shift, growth or roll.
        expect(s.balls.some(q => q.x === slot.group.position.x && q.y === slot.group.position.z)).toBe(true);
        expect([slot.shadow.position.x, slot.shadow.position.z]).toEqual([slot.group.position.x, slot.group.position.z]);
        expect([...slot.group.scale.toArray(), slot.group.rotation.x, slot.group.rotation.y, slot.group.rotation.z]).toEqual([1, 1, 1, 0, 0, 0]);
        expect([slot.shadow.scale.x, slot.shadow.scale.z]).toEqual([BALL_R, BALL_R]);
        expect(slot.trail.visible).toBe(false);
        const l = a.balls[i];
        seen.roll += Math.abs(l.group.rotation.x);
        seen.trail += l.trail.visible ? 1 : 0;
        seen.lift += l.group.scale.x - 1 + Math.hypot(l.group.position.x - l.shadow.position.x, l.group.position.z - l.shadow.position.z);
      });
      for (const seat of [0, 1] as const) {
        const p = b.paddles[seat].group, q = a.paddles[seat].group;
        expect([p.position.x, p.rotation.y, ...p.scale.toArray()]).toEqual([s.paddles[seat].x, seat === 0 ? 0 : Math.PI, 1, 1, 1]);
        expect(q.position.x).toBe(p.position.x);
        seen.dip += Math.abs(q.rotation.y - p.rotation.y) + Math.abs(q.scale.z - 1);
      }
      for (const kind of ['spark', 'confetti', 'wind-streak'] as const) expect(worlds[1].effectPools[kind].mesh.count, kind).toBe(0);
      // Every palm crown stands still through the whole match.
      const crowns = Array.from(b.crowns.mesh.instanceMatrix.array.slice(0, b.crowns.mesh.count * 16)).join();
      calmCrowns ||= crowns;
      expect(crowns).toBe(calmCrowns);
      if (n % 60 === 0 && n > 0) expect(Array.from(a.crowns.mesh.instanceMatrix.array.slice(0, a.crowns.mesh.count * 16)).join()).not.toBe(crowns);
    }
    for (const w of worlds) w.dispose();
    // The same match with motion on really showed each decoration that was removed, and the calm one what it keeps.
    for (const k of ['roll', 'trail', 'sparks', 'dip', 'lift', 'flares', 'rings'] as const) expect(seen[k], k).toBeGreaterThan(0);
    expect(seen.travel).toBeGreaterThan(3000);
    expect(seen.drag).toBeGreaterThan(300);
    if (round.target[mode] !== null) expect(seen.confetti).toBeGreaterThan(0);
    // World 5, World 6 and the top of solo Free Play have gusts, and the last two also have a moving tide.
    const top = round.id === 'endless' && mode === 'solo', moving = round.id === 'w6-8' || top;
    if (moving || round.id === 'w5-6') expect(seen.streaks).toBeGreaterThan(0);
    else if (round.id !== 'endless') expect(seen.streaks).toBe(0);
    if (moving) expect(seen.tide).toBeGreaterThan(10);
    else if (round.id !== 'endless') expect(seen.tide).toBe(0);
  });

  it('shows a tired Bibi one steady dimmed outline, in place of her sparks, in every one-player round', () => {
    const world = new BeachWorld(defaultLook, null), outline = inside(world).tiredOutline;
    for (const round of ROUNDS) {
      const s = midRally(round, 'solo'), fx = new BeachEffects(), drawn = new Set<string>();
      for (const returns of [5, 6, 7]) {
        const tired = { ...s, bibi: { ...s.bibi, returns } };
        for (let k = 0; k < 20; k++) {
          fx.step(tired, [], k / 60);
          const calm = fx.frame(tired, true);
          expect(of(calm, 'spark'), round.tag).toEqual([]);
          expect(calm.seats[1].outline, `${round.tag} after ${returns}`).toBe(returns >= 6);
          world.update(sceneOf(round, tired, calm, k / 60, true));
          expect(outline.visible, `${round.tag} after ${returns}`).toBe(returns >= 6);
          if (returns >= 6) drawn.add(JSON.stringify([(outline.material as MeshBasicMaterial).opacity, outline.position.toArray(), outline.scale.toArray(), outline.rotation.toArray()]));
        }
        expect(of(fx.frame(tired, false), 'spark').length > 0, round.tag).toBe(returns >= 6);
      }
      // Frame after frame it is drawn the very same, and never at full strength.
      expect(drawn.size, round.tag).toBe(1);
      expect(JSON.parse([...drawn][0])[0], round.tag).toBeLessThan(1);
    }
    world.dispose();
  });
});

it('shrinks the drop-in ring from 3x to 1x at a steady rate, see-through at first and nearly solid as the ball goes live, in every round', () => {
  for (const round of ROUNDS) for (const mode of MODES) for (const reduced of [false, true]) {
    const rally = midRally(round, mode), fx = new BeachEffects(), scales: number[] = [], solid: number[] = [];
    let s: BeachPlayState = { ...rally, balls: [ballAt(228, 350, 0, 260, SERVE_WAIT_TICKS, 260, 0, null)] };
    while (s.balls[0].wait > 0) {
      const ring = of(fx.frame(s, reduced), 'drop-ring')[0];
      scales.push(ring.scale!);
      solid.push(ring.opacity!);
      s = beachPlayStep(s, { type: 'tick' }, 5 * TICK);
    }
    const steps = scales.slice(1).map((v, i) => scales[i] - v);
    expect(scales[0], round.tag).toBe(3);
    expect(steps.length, round.tag).toBeGreaterThan(70);
    for (const step of steps) expect(step, round.tag).toBeCloseTo(steps[0], 9);
    // A child reads the ring turning solid as the ball going live, so the climb can never be flattened away.
    expect(solid[0], round.tag).toBeLessThanOrEqual(0.6);
    expect(solid.at(-1)!, round.tag).toBeGreaterThanOrEqual(0.95);
    expect(solid.at(-1)!, round.tag).toBeLessThan(1);
    for (let k = 1; k < solid.length; k++) expect(solid[k], round.tag).toBeGreaterThan(solid[k - 1]);
  }
});
