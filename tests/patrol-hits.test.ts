/**
 * PP1.09: how every hit, armor knock, net, Crown arrival and capture, power-up bubble and catch, leaf shield
 * bounce, breeze shield, heart bump, clear beat and ending beat looks and sounds in the 3D grove (issue #232).
 * Everything here runs the real rules, the real moments and effects of the 3D board and the real grove
 * (GroveWorld), frame by frame as the board does, on courses this file builds. These modules run only in a
 * world the switch turns on: the exported `PALM_3D` holds every world, Number Grove and Endless for the gate build
 * (PP1.16).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, Euler, Matrix4, Quaternion, Vector3, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { defaultLook } from '../src/islander/look';
import { PALM_3D } from '../src/arcade/games/palm-patrol/play/choose';
import { patrolIn, type PatrolState } from '../src/arcade/games/palm-patrol/patrol/engine';
import { crownGrid, fixedCourse, type Course, type PatrolWave, type Slot } from '../src/arcade/games/palm-patrol/patrol/levels';
import { CATCH_BOTTOM, CATCH_TOP, CLEAR_BEAT_TICKS, END_BEAT_TICKS, NET_RISE, RAIL_Y, SHIELD_BUMPS, SHIELD_X, TICKS_PER_SECOND, TWIN_TICKS } from '../src/arcade/games/palm-patrol/patrol/tuning';
import { BUBBLE_STEP } from '../src/arcade/games/palm-patrol/patrol/state';
import { CROWN_NOTICE, viewIn, type PatrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import { CLEAR_ARRIVE, CONFETTI_SECONDS, Effects, FLASH_SECONDS, SPARKLE_SECONDS, type StageFx } from '../src/arcade/games/palm-patrol/play/effects';
import { caughtBetween, momentsBetween, type PatrolMoment } from '../src/arcade/games/palm-patrol/play/moments';
import { cheerFor, patrolTone, patrolTones, WRONG_ANSWER } from '../src/arcade/games/palm-patrol/play/reactions';
import { FLUTTER_TO, groveFrameOf, PatrolStage, type StageView } from '../src/arcade/games/palm-patrol/play/scene';
import { BURST_SECONDS, burstParticle, type BurstParticle } from '../src/arcade/games/palm-patrol/three/bursts';
import { GROVE_ACTORS } from '../src/arcade/games/palm-patrol/three/look';
import { crackedArmorGeometry, armoredBeetleGeometry, PIP_RADIUS } from '../src/arcade/games/palm-patrol/three/pieces';
import { DIP_SECONDS } from '../src/arcade/games/palm-patrol/three/stance';
import { worldToGrove } from '../src/arcade/games/palm-patrol/three/view';
import { arcadeFeel } from '../src/components/feel';
import { FINGER, plainWave, W1 } from './helpers/patrol';

// The Islander rig's look pulls in the 2D art module, which the node tests stand in for as PP1.05's tests do.
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
// The haptic weights live beside the app's haptics, which the node tests stand in for.
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-haptics', () => ({}));

const FRAME = 1 / 60;
const TICK = { type: 'tick' } as const;

type Batch = { mesh: InstancedMesh; count: number };
type Inside = {
  beetles: { lit: Batch; ink: Batch }; armored: { lit: Batch; ink: Batch }; cracked: { lit: Batch; ink: Batch };
  crownBeetles: { lit: Batch }; crownHats: { lit: Batch };
  flashes: Record<'beetle' | 'armored' | 'crown', Batch>;
  nets: Batch; pipBacks: Batch; pipsOn: Batch; pipsOff: Batch;
  pieces: Record<'star' | 'white' | 'leaf' | 'gold' | 'net' | 'blossom', Batch>;
  goldens: Batch; fronds: Batch; bubbles: Batch;
  shields: Record<1 | 2 | 3, { lit: Batch }>; slots: { lit: Batch };
  barrels: { group: { visible: boolean } }[];
  breeze: Mesh; breezeMat: MeshBasicMaterial;
  camera: { position: Vector3; projectionMatrix: Matrix4; matrixWorld: Matrix4 };
  islander: { root: { rotation: { y: number } }; body: { position: { y: number } }; spine: { rotation: { x: number } }; thighL: { rotation: { x: number } }; head: { getWorldPosition(v: Vector3): Vector3 } };
  headTop: number;
};
const inside = (s: PatrolStage) => s.grove as unknown as Inside;
const drawn = (b: Batch) => (b.mesh.visible ? b.mesh.count : 0);
/** Where instance `i` of a pool is drawn on the grove (logical units), and its scale and turn. */
function instance(b: Batch, i: number) {
  const m = new Matrix4(), p = new Vector3(), q = new Quaternion(), s = new Vector3();
  b.mesh.getMatrixAt(i, m);
  m.decompose(p, q, s);
  return { ...worldToGrove(p.x, p.y, p.z), alt: p.y, scale: s.x, turn: new Euler().setFromQuaternion(q) };
}

/** A round on a course of our own, drawn frame by frame through the board's own moments, effects and grove. */
class Played {
  readonly e: ReturnType<typeof patrolIn>;
  s: PatrolState;
  v: PatrolView;
  readonly fx = new Effects();
  readonly stage = new PatrolStage(defaultLook, { launcher: 'island' });
  clock = 0;
  heard: PatrolMoment[][] = [];
  last: StageFx | null = null;
  frame: ReturnType<typeof groveFrameOf> | null = null;
  constructor(readonly course: Course, readonly reduced = false, seed = 1) {
    this.e = patrolIn(course);
    this.s = this.e.create(seed);
    this.v = viewIn(course, this.s);
  }
  /** The same rules state, arranged (used to put a beetle or a bubble just where a test wants it). */
  set(next: PatrolState) {
    this.s = next;
    this.v = viewIn(this.course, next);
  }
  input(i: Parameters<ReturnType<typeof patrolIn>['reduce']>[1]) {
    this.moved(this.e.reduce(this.s, i));
  }
  private moved(next: PatrolState) {
    const before = this.s, bv = this.v;
    this.s = next;
    this.v = viewIn(this.course, next);
    const heard = momentsBetween(before, bv, next, this.v);
    for (const m of heard) this.fx.moment(m, this.v, this.clock);
    this.heard.push(heard);
    return before;
  }
  /** One drawn frame, as Board.tsx draws it. */
  step(dt = FRAME, o: Partial<StageView> = {}) {
    const before = this.moved(this.e.step(this.s, TICK, dt));
    this.clock += dt;
    this.fx.observe(this.v, this.s, this.clock, this.s.wave !== before.wave);
    this.last = this.fx.frame(this.v, this.clock);
    const view: StageView = { width: 390, height: 844, overlayTop: 48, clock: this.clock, reducedMotion: this.reduced, cheer: null, launcher: 'island', fx: this.last, ...o };
    this.frame = groveFrameOf(this.v, view);
    this.stage.update(this.v, view);
    return this;
  }
  until(done: (p: Played) => boolean, seconds = 30, each?: (p: Played) => void) {
    for (let t = 0; t < seconds && !done(this); t += FRAME) { this.step(); each?.(this); }
    expect(done(this), 'reached').toBe(true);
    return this;
  }
  /** Holds a finger under x: the Islander slides there and tosses. */
  hold(x: number) {
    if (this.s.finger) this.input({ type: 'move', id: FINGER, x });
    else this.input({ type: 'down', id: FINGER, x });
    return this;
  }
  all() { return this.heard.flat(); }
}

/** One still column of beetles straight above x = 180, the middle, so a held finger there nets them in turn. */
const still = (kinds: Slot['kind'][], extra: Partial<PatrolWave> = {}): PatrolWave =>
  plainWave([1], { sway: 0, slots: kinds.map((kind, row) => ({ col: 0, row: row as 0 | 1 | 2, kind })), ...extra });
const MID = 180;

describe('feel numbers: every hit flashes white for two frames, with a soft sparkle, no hitstop and no shake', () => {
  it('flashes a standard beetle, an armored beetle and the Crown, each for exactly 0.033 s, and keeps the clock and camera running', () => {
    expect(FLASH_SECONDS).toBe(0.033);
    for (const kind of ['beetle', 'armored', 'crown'] as const) {
      const wave: PatrolWave = kind === 'crown' ? { ...plainWave([1], { sway: 0 }), formation: 'crown', slots: [{ col: 0, row: 1, kind: 'crown' }] } : still([kind]);
      const p = new Played(fixedCourse([wave, plainWave([1])]));
      const camera = inside(p.stage).camera;
      p.step();
      const pose = [camera.position.clone(), camera.projectionMatrix.clone()];
      const batch = inside(p.stage).flashes[kind === 'beetle' ? 'beetle' : kind === 'armored' ? 'armored' : 'crown'];
      p.hold(MID);
      // Frame by frame through the first hit: the white shape shows on its frame and the next, then never until the next hit.
      let first = -1;
      const lit: boolean[] = [], ticks: number[] = [];
      p.until((x) => first >= 0 && lit.length - first > 5, 10, (x) => {
        lit.push(drawn(batch) > 0);
        ticks.push(x.s.tick);
        if (first < 0 && drawn(batch) > 0) first = lit.length - 1;
      });
      expect(lit.slice(first, first + 4), kind).toEqual([true, true, false, false]);
      // No hitstop: the rules' clock moves on every frame through the hit (five 1/300 s ticks a frame).
      for (let i = first; i < first + 4; i++) expect(ticks[i + 1] - ticks[i], kind).toBe(5);
      // No screen shake: the camera is exactly where it was before the hit.
      expect(camera.position.equals(pose[0] as Vector3)).toBe(true);
      expect(camera.projectionMatrix.equals(pose[1] as Matrix4)).toBe(true);
      p.stage.dispose();
    }
  });

  it('sparkles softly on every hit, and draws no floating score text anywhere', () => {
    const p = new Played(fixedCourse([still(['armored']), plainWave([1])]));
    p.step().hold(MID);
    p.until((x) => x.last!.bursts.some((b) => b.kind === 'hit'), 5);
    // The bonk's sparkle is five small stars round the hit, gone after 0.25 s.
    expect(drawn(inside(p.stage).pieces.star) + drawn(inside(p.stage).pieces.white)).toBeGreaterThan(0);
    expect(BURST_SECONDS.hit).toBe(0.25);
    const source = ['play/Board.tsx', 'play/effects.ts', 'play/scene.ts', 'three/GroveWorld.ts'].map((f) => readFileSync(`src/arcade/games/palm-patrol/${f}`, 'utf8')).join('\n');
    expect(source).not.toMatch(/\+40|Net!|Bonk!/);
    p.stage.dispose();
  });
});

describe('armor and nets', () => {
  it('turns an armored beetle from glossy emerald to cracked warm gold on its first hit, with a clean 2-pip bar above it', () => {
    const p = new Played(fixedCourse([still(['armored']), plainWave([1])]));
    p.step();
    const g = inside(p.stage);
    expect([drawn(g.armored.lit), drawn(g.cracked.lit), drawn(g.pipBacks)]).toEqual([1, 0, 0]);
    p.hold(MID).until((x) => x.v.beetles[0].hp === 1, 5);
    p.step().step();
    expect([drawn(g.armored.lit), drawn(g.cracked.lit)]).toEqual([0, 1]);
    // The pip bar: one gold pip (a net to go) and one grey (the hit taken) on a dark pill, just above the beetle.
    expect([drawn(g.pipBacks), drawn(g.pipsOn), drawn(g.pipsOff)]).toEqual([1, 1, 1]);
    const b = p.v.beetles[0], on = instance(g.pipsOn, 0), off = instance(g.pipsOff, 0), back = instance(g.pipBacks, 0);
    expect(back.y).toBeLessThan(b.y - 21);
    expect(back.y).toBeGreaterThan(b.y - 21 - 16);
    expect(Math.abs(back.x - b.x)).toBeLessThan(0.5);
    expect(on.x).toBeLessThan(off.x);
    expect(on.scale).toBeCloseTo(PIP_RADIUS, 5);
    // Readable: each pip is over 7 u across and stands out from its pill.
    expect(2 * PIP_RADIUS).toBeGreaterThan(7);
    expect(contrast(GROVE_ACTORS.pipOn, GROVE_ACTORS.pipBack)).toBeGreaterThan(7);
    expect(contrast(GROVE_ACTORS.pipOff, GROVE_ACTORS.pipBack)).toBeGreaterThan(3);
    p.stage.dispose();
  });

  it('paints the cracked shell warm gold where the unhurt one is emerald', () => {
    const tint = (g: { geometry: import('three').BufferGeometry }) => {
      const c = g.geometry.getAttribute('color'), sum = [0, 0, 0];
      for (let i = 0; i < c.count; i++) { sum[0] += c.getX(i); sum[1] += c.getY(i); sum[2] += c.getZ(i); }
      return sum.map((x) => x / c.count);
    };
    // The whole beetle, eyes, belly and legs included: the cracked one is clearly warmer.
    const [er, eg] = tint(armoredBeetleGeometry()), [cr, cg] = tint(crackedArmorGeometry());
    expect(cr - cg).toBeGreaterThan(er - eg + 0.1);
    // The shells themselves: emerald (green over red), and warm gold (red over green over blue).
    const shell = (hex: string) => new Color(hex);
    expect(shell(GROVE_ACTORS.armorShell).g).toBeGreaterThan(shell(GROVE_ACTORS.armorShell).r);
    const gold = shell(GROVE_ACTORS.crackedShell);
    expect(gold.r).toBeGreaterThan(gold.g);
    expect(gold.g).toBeGreaterThan(gold.b);
  });

  it('wraps a netted beetle gently in a woven net, rings it with leaves and stars for 0.35 s, and floats it up dizzy over 0.45 s', () => {
    for (const reduced of [false, true]) {
      const p = new Played(fixedCourse([still(['beetle']), plainWave([1])]), reduced);
      p.step().hold(MID);
      p.until((x) => x.v.beetles.some((b) => b.mode === 'net'), 5);
      const g = inside(p.stage), id = p.v.beetles.find((b) => b.mode === 'net')!.id;
      const ys: number[] = [], nets: number[] = [], rings: number[] = [], wraps: number[] = [];
      let frames = 0;
      while (p.v.beetles.some((b) => b.id === id && b.mode === 'net')) {
        ys.push(p.v.beetles.find((b) => b.id === id)!.y);
        nets.push(drawn(g.nets));
        rings.push(drawn(g.pieces.leaf));
        wraps.push(instance(g.nets, 0).scale);
        p.step();
        frames++;
      }
      // Floats up at 170 u/s (y -= 170 dt) for 0.45 s.
      expect(frames * FRAME).toBeCloseTo(0.45, 1);
      for (let i = 1; i < ys.length; i++) expect(ys[i - 1] - ys[i]).toBeCloseTo(NET_RISE * FRAME, 6);
      // Wrapped in the net the whole way up; the net closes gently round it, never popping to full size at once.
      expect(nets.every((n) => n >= 1)).toBe(true);
      expect(wraps[0]).toBeLessThan(wraps[wraps.length - 1]);
      // The leaf-and-star ring runs 0.35 s, and none of it under Reduce Motion.
      expect(SPARKLE_SECONDS).toBe(0.35);
      if (reduced) expect(rings.every((n) => n === 0)).toBe(true);
      else {
        expect(rings[0]).toBe(5);
        expect(rings.filter((n) => n > 0).length * FRAME).toBeCloseTo(0.35, 1);
      }
      p.stage.dispose();
    }
  });

  it('spreads the ring of ten evenly, leaf and star in turn, opening outward', () => {
    const at = (t: number) => Array.from({ length: 10 }, (_, i) => { const q: BurstParticle = { piece: 'star', dx: 0, dy: 0, size: 0, spin: 0 }; burstParticle('ring', t, i, 3, q); return { ...q }; });
    const early = at(0.05), late = at(0.3);
    expect(early.map((q) => q.piece)).toEqual(['leaf', 'star', 'leaf', 'star', 'leaf', 'star', 'leaf', 'star', 'leaf', 'star']);
    for (let i = 0; i < 10; i++) expect(Math.hypot(late[i].dx, late[i].dy)).toBeGreaterThan(Math.hypot(early[i].dx, early[i].dy) + 10);
    const q: BurstParticle = { piece: 'star', dx: 0, dy: 0, size: 0, spin: 0 };
    expect(burstParticle('ring', 0.35, 0, 3, q)).toBe(false);
  });
});

describe('the Crown Beetle', () => {
  const crownWave: PatrolWave = { ...plainWave([1], { sway: 0 }), formation: 'crown', slots: [{ col: 0, row: 1, kind: 'crown' }] };
  it('arrives with its 2.0 s banner in the break before its wave, and shows its 5-pip bar while it is in the grove', async () => {
    const { hudOf } = await import('../src/arcade/games/palm-patrol/play/hud');
    const p = new Played(fixedCourse([still(['beetle']), crownWave]));
    p.step().hold(MID);
    let banner = 0;
    p.until((x) => x.s.wave === 2, 10, (x) => { if (x.v.notice === CROWN_NOTICE) banner += FRAME; });
    expect(banner).toBeCloseTo(2.0, 1);
    expect(p.all()).toContain('crown-in');
    expect(patrolTone('crown-in')).toEqual({ tone: 'palm-crown', haptic: false });
    expect(hudOf(p.v, false).crown).toEqual({ hp: 5, of: 5 });
    p.until((x) => x.v.beetles[0].hp < 5, 5);
    expect(hudOf(p.v, false).crown).toEqual({ hp: 4, of: 5 });
    p.stage.dispose();
  });

  it('bursts into 1.2 s of golden net-confetti and palm blossoms on capture, with no shake, floating up in a spinning crown', () => {
    const p = new Played(fixedCourse([crownWave, plainWave([1])]));
    p.step().hold(MID);
    p.until((x) => x.v.beetles[0].mode === 'net', 10);
    expect(p.heard[p.heard.length - 1]).toEqual(expect.arrayContaining(['net', 'crown-net']));
    expect(cheerFor('crown-net')).toBe('wave-clear');
    const g = inside(p.stage), camera = g.camera.position.clone();
    const spins: number[] = [], kinds = new Set<string>();
    let confetti = 0;
    for (let i = 0; i < 90; i++) {
      p.step();
      if (p.v.beetles[0]?.mode === 'net') {
        expect(drawn(g.crownBeetles.lit) + drawn(g.flashes.crown)).toBe(1);
        expect(drawn(g.nets)).toBe(1);
        expect(drawn(g.crownHats.lit)).toBe(1);
        spins.push(instance(g.crownHats.lit, 0).turn.y);
      }
      if (p.last!.bursts.some((b) => b.kind === 'confetti')) confetti += FRAME;
      for (const k of ['gold', 'net', 'blossom'] as const) if (drawn(g.pieces[k])) kinds.add(k);
      expect(g.camera.position.equals(camera)).toBe(true);
    }
    expect(CONFETTI_SECONDS).toBe(1.2);
    expect(confetti).toBeCloseTo(1.2, 1);
    expect([...kinds].sort()).toEqual(['blossom', 'gold', 'net']);
    // The crown spins as it floats away.
    expect(new Set(spins.map((s) => s.toFixed(3))).size).toBeGreaterThan(3);
    p.stage.dispose();
  });
});

describe('power-ups, leaf shields and breeze shields', () => {
  const drops = fixedCourse([plainWave([3], { sway: 0, slots: [{ col: 0, row: 0, kind: 'beetle' }, { col: 0, row: 1, kind: 'beetle' }, { col: 0, row: 2, kind: 'beetle' }], drop: 1 }), plainWave([1])]);
  it('draws the falling golden coconut and emerald frond bubbles, a catch sparkle at the Islander, and the Twin Toss second barrel', () => {
    for (const kind of ['twin', 'repair'] as const) {
      const p = new Played(drops);
      p.step();
      // A bubble falling just above the Islander's catch band.
      p.set({ ...p.s, bubbles: [{ kind, wave: 1, x: p.s.launcher, y: 470 }], shields: kind === 'repair' ? [1, 3, 3] : [3, 3, 3] });
      p.step();
      const g = inside(p.stage);
      expect([drawn(g.goldens), drawn(g.fronds), drawn(g.bubbles)]).toEqual(kind === 'twin' ? [1, 0, 1] : [0, 1, 1]);
      p.until((x) => x.s.bubbles.length === 0, 2);
      expect(p.all()).toContain(kind);
      expect(p.last!.bursts.map((b) => b.kind)).toContain(kind === 'twin' ? 'catch-twin' : 'catch-repair');
      p.step();
      const sparkle = kind === 'twin' ? drawn(g.pieces.star) : drawn(g.pieces.star) + drawn(g.pieces.leaf);
      expect(sparkle).toBe(8);
      const near = instance(kind === 'twin' ? g.pieces.star : g.pieces.leaf, 0);
      expect(Math.abs(near.x - p.s.launcher)).toBeLessThan(45);
      expect(Math.abs(near.y - RAIL_Y)).toBeLessThan(45);
      if (kind === 'twin') expect(g.barrels.filter((b) => b.group.visible)).toHaveLength(2);
      p.stage.dispose();
    }
  });

  it('rustles a leaf shield as a beetle bounces off it, and shows its wear in three steps', () => {
    const diving = fixedCourse([plainWave([1], { sway: 0, slots: [{ col: -2, row: 2, kind: 'beetle' }], dives: { every: 0.3, speed: 195, max: 1, aimed: false } }), plainWave([1])]);
    const p = new Played(diving);
    p.step();
    p.set({ ...p.s, breeze: null });
    const g = inside(p.stage), wear: number[][] = [];
    let rocked = false, leaves = 0;
    p.until((x) => x.s.shields.some((n) => n < 3), 20);
    p.step();
    for (let i = 0; i < 20; i++) {
      p.step();
      const r = p.frame!.shields.find((s) => s.rustle !== undefined);
      if (r) rocked = true;
      leaves = Math.max(leaves, drawn(g.pieces.leaf));
    }
    expect(p.all()).toContain('shield');
    expect(patrolTone('shield')).toEqual({ tone: 'palm-shield', haptic: true });
    expect(rocked).toBe(true);
    expect(leaves).toBe(3);
    // Fresh, chewed and worn thin: three different shields, then an empty slot.
    for (const bumps of [3, 2, 1, 0]) {
      p.set({ ...p.s, shields: [bumps, 3, 3] });
      p.step();
      wear.push([drawn(g.shields[3].lit), drawn(g.shields[2].lit), drawn(g.shields[1].lit), drawn(g.slots.lit)]);
    }
    expect(wear).toEqual([[3, 0, 0, 0], [2, 1, 0, 0], [2, 0, 1, 0], [2, 0, 0, 1]]);
    p.stage.dispose();
  });

  it('glows the teal breeze shield at the start, after a lost heart and from Leaf Repair, as a steady outline under Reduce Motion', () => {
    for (const reduced of [false, true]) {
      const p = new Played(fixedCourse([still(['beetle']), plainWave([1])]), reduced);
      const seen = new Set<string>(), opacity = new Set<string>();
      for (const kind of ['start', 'heart', 'repair'] as const) {
        p.set({ ...p.s, breeze: { kind, left: 300 } });
        for (let i = 0; i < 20; i++) {
          p.step();
          expect(inside(p.stage).breeze.visible).toBe(true);
          opacity.add(inside(p.stage).breezeMat.opacity.toFixed(4));
        }
        seen.add(kind);
      }
      expect(seen.size).toBe(3);
      if (reduced) expect(opacity.size).toBe(1);
      else expect(opacity.size).toBeGreaterThan(5);
      p.stage.dispose();
    }
  });

  it('dips the Islander gently for 0.6 s after a lost heart, with no shake, and plays a soft heart bump', () => {
    const diving = fixedCourse([plainWave([1], { sway: 0, slots: [{ col: 0, row: 2, kind: 'beetle' }], dives: { every: 0.3, speed: 195, max: 1, aimed: false } }), plainWave([1])]);
    const p = new Played(diving);
    p.step();
    p.set({ ...p.s, breeze: null, shields: [0, 0, 0], launcher: 300 });
    const g = inside(p.stage), camera = g.camera.position.clone();
    p.step();
    const stance = g.islander.spine.rotation.x;
    p.until((x) => x.s.lives.hit === 1, 20);
    expect(p.all()).toContain('heart');
    expect(patrolTone('heart')).toEqual({ tone: 'palm-heart', haptic: true });
    const bows: number[] = [];
    let dipping = 0;
    for (let i = 0; i < 50; i++) {
      p.step();
      bows.push(g.islander.spine.rotation.x);
      if (p.last!.dip !== null) dipping += FRAME;
      expect(g.camera.position.equals(camera)).toBe(true);
    }
    expect(dipping).toBeCloseTo(DIP_SECONDS, 1);
    expect(Math.min(...bows)).toBeLessThan(stance - 0.15);
    // Back to the stance afterwards (give or take its gentle breathing).
    expect(Math.abs(bows[bows.length - 1] - stance)).toBeLessThan(0.04);
    p.stage.dispose();
  });
});

describe('the ending and clear beats', () => {
  it('sits the Islander on the sand with cartoon dizzy stars for the 1.0 s ending beat while the beetles flutter off the top', () => {
    for (const reduced of [false, true]) {
      const diving = fixedCourse([plainWave([2], { sway: 0, slots: [{ col: 0, row: 2, kind: 'beetle' }, { col: 2, row: 0, kind: 'beetle' }], dives: { every: 0.3, speed: 195, max: 1, aimed: false } }), plainWave([1])]);
      const p = new Played(diving, reduced);
      p.step();
      p.set({ ...p.s, breeze: null, shields: [0, 0, 0], launcher: 300, lives: { ...p.s.lives, hearts: 1 } });
      p.until((x) => x.s.phase === 'ending', 20);
      expect(p.heard[p.heard.length - 1]).toEqual(expect.arrayContaining(['heart', 'over']));
      const g = inside(p.stage);
      const xs: number[] = [], ys: number[] = [];
      let beat = 0, starsOverHead = true, low = 0, legs = 0;
      while (p.s.phase === 'ending') {
        p.step();
        if (p.s.phase !== 'ending') break;
        beat += FRAME;
        expect(p.frame!.islander.sit).toBeGreaterThan(0);
        low = Math.min(low, g.islander.body.position.y);
        legs = Math.max(legs, g.islander.thighL.rotation.x);
        const fixed = p.frame!.beetles.find((b, i) => p.v.beetles[i].id === 1)!;
        xs.push(fixed.x);
        ys.push(fixed.y);
        // Three dizzy stars, all just above the top of the head (hair and hat included).
        const head = g.islander.head.getWorldPosition(new Vector3());
        expect(drawn(g.pieces.star)).toBe(3);
        for (let i = 0; i < 3; i++) {
          const m = new Matrix4(), at = new Vector3();
          g.pieces.star.mesh.getMatrixAt(i, m);
          at.setFromMatrixPosition(m);
          if (at.y < head.y + g.headTop) starsOverHead = false;
        }
      }
      expect(beat).toBeCloseTo(END_BEAT_TICKS / TICKS_PER_SECOND, 1);
      expect(starsOverHead).toBe(true);
      // Sitting: turned to the camera, hips low, legs out in front.
      expect(low).toBeLessThan(-0.4);
      expect(legs).toBeGreaterThan(1.2);
      // The beetles flutter up and off the top, wiggling as they go (held straight under Reduce Motion).
      expect(ys[ys.length - 1]).toBeLessThan(0);
      expect(ys[ys.length - 1]).toBeGreaterThanOrEqual(FLUTTER_TO);
      for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1]);
      if (reduced) expect(new Set(xs).size).toBe(1);
      else expect(new Set(xs.map((x) => x.toFixed(2))).size).toBeGreaterThan(5);
      p.stage.dispose();
    }
  });

  it('glides each falling bubble smoothly to the Islander in the 0.6 s clear beat and pops it there with a catch sparkle', () => {
    const quick = fixedCourse([plainWave([1], { sway: 0, slots: [{ col: 0, row: 2, kind: 'beetle' }], drop: 1 }), plainWave([1], { sway: 0, slots: [{ col: 0, row: 2, kind: 'beetle' }] })], { level: W1(1) });
    const p = new Played(quick);
    p.step().hold(MID);
    p.until((x) => x.s.wave === 2, 10);
    // The bubble that wave 1 dropped is still high up when the last beetle goes: the clear beat begins.
    p.set({ ...p.s, bubbles: [{ kind: 'twin', wave: 1, x: 60, y: 300 }] });
    p.hold(MID).until((x) => x.s.phase === 'clearing', 5);
    expect(p.heard[p.heard.length - 1]).toContain('clear');
    const g = inside(p.stage), path: { x: number; y: number }[] = [];
    let popped = -1, frames = 0;
    while (p.s.phase === 'clearing') {
      p.step();
      if (p.s.phase !== 'clearing') break;
      frames++;
      if (drawn(g.goldens)) path.push(instance(g.goldens, 0));
      if (popped < 0 && p.last!.bursts.some((b) => b.kind === 'catch-twin')) popped = p.v.beat!.progress;
    }
    expect(frames * FRAME).toBeCloseTo(CLEAR_BEAT_TICKS / TICKS_PER_SECOND, 1);
    // Smooth: it eases in and out, getting ever closer, and reaches the Islander three quarters of the way through.
    for (let i = 1; i < path.length; i++) expect(Math.hypot(path[i].x - p.s.launcher, path[i].y - RAIL_Y)).toBeLessThanOrEqual(Math.hypot(path[i - 1].x - p.s.launcher, path[i - 1].y - RAIL_Y) + 1e-6);
    const steps = path.slice(1).map((q, i) => Math.hypot(q.x - path[i].x, q.y - path[i].y));
    expect(steps[0]).toBeLessThan(Math.max(...steps));
    expect(popped).toBeGreaterThanOrEqual(CLEAR_ARRIVE);
    expect(popped).toBeLessThan(CLEAR_ARRIVE + 0.05);
    expect(drawn(g.pieces.star)).toBeGreaterThan(0);
    // Input is ignored: nothing is tossed in the beat.
    expect(p.heard.slice(-frames).flat()).not.toContain('toss');
    p.stage.dispose();
  });
});

describe('sounds and haptics', () => {
  it('hears every moment when two happen on the same frame', () => {
    // A net that drops a bubble, and the last net of a wave with its clear, on the same frame.
    const p = new Played(fixedCourse([plainWave([1], { sway: 0, slots: [{ col: 0, row: 2, kind: 'beetle' }], drop: 1 }), plainWave([1])]));
    p.step().hold(MID);
    p.until((x) => x.s.stage === 'break', 5);
    const frame = p.heard.find((h) => h.includes('net'))!;
    expect(frame).toEqual(expect.arrayContaining(['net', 'drop', 'wave-clear']));
    // A toss and a net on the same frame are both heard, in that order.
    const both = momentsBetween(...arranged((s) => ({ ...s, shots: s.shots + 1, caught: s.caught + 1, event: s.event + 2, cue: 'toss' })));
    expect(both.slice(0, 2)).toEqual(['toss', 'net']);
  });

  it('hears a leaf shield bounce and a Leaf Repair that mends that same shield on one frame, under a toss: the thud, the fanfare and the rustle once each', () => {
    const diving = fixedCourse([plainWave([1], { sway: 0, slots: [{ col: -2, row: 2, kind: 'beetle' }], dives: { every: 0.3, speed: 195, max: 1, aimed: false } }), plainWave([1])]);
    const p = new Played(diving);
    p.step();
    p.set({ ...p.s, breeze: null });
    const total = (x: PatrolState) => x.shields.reduce((n, b) => n + b, 0);
    // Play on to the frame whose ticks bounce the diver off a leaf shield, and find that tick and that shield.
    p.until((x) => total(x.e.step(x.s, TICK, FRAME)) < total(x.s), 20);
    let k = 0, t = p.s;
    while (total(t) === total(p.s) && k < 10) { t = p.e.step(t, TICK, 1 / TICKS_PER_SECOND); k++; }
    const i = t.shields.findIndex((n, j) => n < p.s.shields[j]);
    expect(i).toBeGreaterThanOrEqual(0);
    // That shield worn to one bump, so the bounce empties it and the repair mends it; a Repair bubble reaching the
    // catch band on the very tick of the bounce; a finger down so a toss can be the frame's last cue.
    const worn = p.s.shields.map((n, j) => (j === i ? 1 : n > 0 ? SHIELD_BUMPS : n));
    const bubble = { kind: 'repair' as const, wave: p.s.wave, x: p.s.launcher, y: CATCH_TOP - (k - 0.5) * BUBBLE_STEP };
    p.set({ ...p.s, shields: worn, bubbles: [bubble] });
    p.input({ type: 'down', id: FINGER, x: p.s.launcher });
    const start = p.s;
    const tries = Array.from({ length: 80 }, (_, c) => ({ ...start, cooldown: c }));
    const hard = tries.find((x) => {
      const next = p.e.step(x, TICK, FRAME);
      return next.cue === 'toss' && next.shots > x.shots && next.bubbles.length === 0 && next.shields.every((n, j) => n === x.shields[j])
        && next.beetles.some((b) => b.mode === 'return');
    });
    expect(hard, 'a frame where the bounce and the repair cancel on the shield and a toss is the last cue').toBeDefined();
    // The effects learn the arranged shields first; their own rustle at the arranging is let run out before the frame.
    p.set(hard!);
    p.fx.observe(p.v, p.s, p.clock, false);
    p.clock += 1;
    p.step();
    const heard = p.heard.at(-1)!;
    expect(heard).toEqual(expect.arrayContaining(['toss', 'shield', 'repair']));
    expect(heard).not.toContain('blow');
    const tones = heard.map(patrolTone).filter((x) => x !== null);
    const once = (tone: string) => tones.filter((x) => x.tone === tone);
    expect(once('palm-shield')).toEqual([{ tone: 'palm-shield', haptic: true }]);
    expect(once('palm-repair')).toEqual([{ tone: 'palm-repair', haptic: true }]);
    const felt = tones.filter((x) => x.haptic).map((x) => arcadeFeel[x.tone]);
    expect(felt.filter((f) => f === 'soft')).toHaveLength(1);
    expect(felt.filter((f) => f === 'success')).toHaveLength(1);
    expect(cheerFor('repair')).toBe('power-up');
    const bursts = p.last!.bursts;
    expect(bursts.filter((b) => b.kind === 'rustle').map((b) => b.x)).toEqual([SHIELD_X[i]]);
    expect(bursts.filter((b) => b.kind === 'catch-repair')).toHaveLength(1);
    expect(p.last!.rustle.map((r, j) => (r === null ? null : j))).toEqual(p.last!.rustle.map((_, j) => (j === i ? i : null)));
    p.stage.dispose();
  });

  it('hears a second Twin Toss caught in a break, and never takes a bubble falling off the bottom for a catch', () => {
    const p = new Played(fixedCourse([plainWave([1], { sway: 0, slots: [{ col: 0, row: 2, kind: 'beetle' }] }), plainWave([1])]));
    p.step().hold(MID);
    p.until((x) => x.s.stage === 'break', 5);
    const twin = { kind: 'twin' as const, wave: p.s.wave, x: p.s.launcher, y: CATCH_TOP + 1 };
    const falling = { kind: 'repair' as const, wave: p.s.wave - 1, x: p.s.launcher + 120, y: CATCH_BOTTOM - BUBBLE_STEP / 2 };
    p.set({ ...p.s, twin: TWIN_TICKS, bubbles: [twin, falling] });
    const before = p.s;
    p.step();
    expect(p.s.twin).toBe(TWIN_TICKS);
    expect(caughtBetween(before, p.s)).toEqual({ twin: 1, repair: 0 });
    expect(p.heard.at(-1)).toContain('twin');
    expect(p.heard.at(-1)).not.toContain('repair');
    p.stage.dispose();
  });

  it('plays a distinct palm- sound for every cue in the spec, each felt as the spec says, and none on a wrong Number Grove answer', () => {
    const spec: [PatrolMoment, string, string | null][] = [
      ['toss', 'palm-toss', 'select'], ['bonk', 'palm-bonk', null], ['net', 'palm-net', 'tap'], ['shield', 'palm-shield', 'soft'],
      ['dive', 'palm-dive', null], ['drop', 'palm-drop', null], ['twin', 'palm-twin', 'success'], ['repair', 'palm-repair', 'success'],
      ['crown-in', 'palm-crown', null], ['crown-net', 'palm-confetti', null], ['heart', 'palm-heart', 'soft'], ['breather', 'palm-breather', null],
      ['wave-clear', 'clear', 'success'], ['clear', 'clear', 'success'],
    ];
    for (const [moment, tone, feel] of spec) {
      const t = patrolTone(moment)!;
      expect(t.tone, moment).toBe(tone);
      expect(t.haptic ? arcadeFeel[t.tone] : null, moment).toBe(feel);
    }
    expect(WRONG_ANSWER).toEqual({ tone: 'palm-boop', haptic: false });
    expect(arcadeFeel['palm-boop']).toBeUndefined();
    // Thirteen sounds of its own, every one different.
    expect(new Set(patrolTones().map((t) => t.tone).filter((t) => t.startsWith('palm-'))).size).toBe(13);
  });
});

describe('the off switch', () => {
  it('ships PALM_3D with every world, Number Grove and Endless for the gate build', () => {
    expect([...PALM_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });
});

describe('the draw budget', () => {
  it('keeps every effect at once within 120 draw calls and 120,000 triangles', () => {
    const p = new Played(fixedCourse([{ ...plainWave([1], { sway: 0 }), formation: 'crown', slots: crownGrid(3) }, plainWave([1])]));
    p.step();
    const frame = groveFrameOf(p.v, { width: 390, height: 844, overlayTop: 48, clock: 1, reducedMotion: false, cheer: null, launcher: 'island' });
    const beetles = frame.beetles.map((b, i) => ({ ...b, flash: i % 3 === 0, netted: i % 4 === 1 ? 0.5 : undefined, cracked: b.kind === 'armored', pips: b.kind === 'armored' ? { on: 1, of: 2 } : null }));
    const bursts = (['hit', 'ring', 'confetti', 'catch-twin', 'catch-repair', 'rustle'] as const).map((kind, i) => ({ kind, x: 100 + i * 20, y: 200, t: 0.1, seed: i }));
    p.stage.grove.update({ ...frame, beetles, bursts, twinToss: true, breezeShield: true, islander: { x: 180, sit: 0.5, dip: 0.5 }, powerUps: [{ x: 100, y: 300, kind: 'twin-toss' }, { x: 200, y: 300, kind: 'leaf-repair' }, { x: 300, y: 300, kind: 'twin-toss' }], shields: [{ wear: 3, rustle: 0.4 }, { wear: 2 }, { wear: 1 }] });
    const stats = p.stage.grove.measureFrameStats();
    expect(stats.drawCalls).toBeLessThanOrEqual(120);
    expect(stats.triangles).toBeLessThanOrEqual(120_000);
    p.stage.dispose();
  });
});

/** WCAG contrast between two colours. */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const c = new Color(hex);
    const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    // three's Color is linear already when colour management is on; read sRGB components back.
    const s = c.clone().convertLinearToSRGB();
    return 0.2126 * f(s.r) + 0.7152 * f(s.g) + 0.0722 * f(s.b);
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** A real state and its view, and an arranged next state and its view, for moments read across one frame. */
function arranged(next: (s: PatrolState) => PatrolState) {
  const course = fixedCourse([still(['beetle']), plainWave([1])]), e = patrolIn(course), a = e.create(1), b = next(a);
  return [a, viewIn(course, a), b, viewIn(course, b)] as const;
}
