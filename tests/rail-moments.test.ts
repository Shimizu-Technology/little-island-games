/**
 * p1.06: Rail Parade's bonks, cheers, sounds and little moments. Driven the way a player drives
 * the round (swipes and time in) on the real engine, controller and 3D stage; what the garden,
 * the sounds and Rilla do comes out.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Box3, Matrix4, Vector3, type BufferAttribute, type InstancedMesh, type Mesh } from 'three';
import { defaultLook, hairStyles, hats, type IslanderLook } from '../src/islander/look';
import { buildIslander } from '../src/arcade/kit3d/islander';
import { proveLevelRun } from '../src/arcade/games/rail-parade/parade/prove';
import { replay } from '../src/arcade/games/rail-parade/parade/bot';
import { paradeIn, paradeView, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { paradeLevel, paradeServedSeed, type ParadeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { BONK_MS, ENDING_MS } from '../src/arcade/games/rail-parade/parade/tuning';
import { colToX, rowToZ } from '../src/arcade/games/rail-parade/three/frame';
import { projectPoint, type RailFraming } from '../src/arcade/games/rail-parade/three/camera';
import { ISLANDER_SCALE } from '../src/arcade/games/rail-parade/three/pose';
import { STAR_REACH } from '../src/arcade/games/rail-parade/play/fx';
import { ParadeRun } from '../src/arcade/games/rail-parade/play/controller';
import { CHEER_SECONDS, cheerPose, paradeBest, paradeCheer } from '../src/arcade/games/rail-parade/play/cheers';
import {
  APPROACH_SQUARES, BLINK_HZ, blinkHidden, bonkShift, DIZZY_FROM, NEST_BEAT, PRESS_SECONDS, RECOIL_SECONDS, RECOIL_SQUARES, RIPPLE_DELAY, rippleLift, steadyOutline, ZIP_SECONDS,
} from '../src/arcade/games/rail-parade/play/moments';
import { paradeSounds, type ParadeSound } from '../src/arcade/games/rail-parade/play/reactions';
import { ParadeStage } from '../src/arcade/games/rail-parade/play/scene';
import { arcadeFeel } from '../src/components/feel';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-haptics', () => ({}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const FRAME = 1 / 60;
const W1 = paradeLevel('w1-1')!;

/** A round, its stage, and what it asked to hear. */
function round(level: ParadeLevel | 'endless' = W1, o: { helper?: boolean; best?: number | null; reduced?: boolean; look?: IslanderLook } = {}) {
  const run = new ParadeRun(level, paradeServedSeed(level, 0), o.helper ?? false, o.best ?? null);
  const stage = new ParadeStage({ world: 'w1', look: o.look ?? defaultLook, outfit: 'island' });
  const heard: ParadeSound[] = [];
  let done = 0;
  run.configure({ active: true, helper: o.helper ?? false, onHud: () => {}, onSound: (c) => heard.push(c), onEnd: () => {}, onDone: () => done++ });
  const frame = (dt = FRAME) => {
    run.step(dt);
    stage.update(run.state, dt, 390, 844, o.reduced ?? false, run.cheers);
  };
  return { run, stage, heard, frame, done: () => done };
}
type Round = ReturnType<typeof round>;
const reactions = (r: Round) => (r.stage as unknown as { reactions: import('../src/arcade/games/rail-parade/play/reactions').ParadeReactions }).reactions;
const rilla = (r: Round) => (r.stage as unknown as { rilla: import('../src/arcade/games/rail-parade/play/rilla').Rilla }).rilla;

/** Steer straight into the fence until the bump commits. */
function bumpNow(r: Round) {
  for (const d of ['up', 'left', 'right', 'down'] as const) {
    r.run.turn(d);
    r.frame();
    if (r.run.state.phase !== 'wait') break;
  }
  for (let i = 0; i < 60 * 10 && r.run.state.phase !== 'bonk' && r.run.state.phase !== 'ending'; i++) r.frame();
  expect(['bonk', 'ending']).toContain(r.run.state.phase);
}
/** Walking: the mango is put on the square the Islander is stepping into. */
function mangoAhead(r: Round, extra: Partial<ParadeState> = {}) {
  if (r.run.state.phase === 'wait') { r.run.turn('up'); r.frame(); }
  const s = r.run.state;
  expect(s.phase).toBe('step');
  r.run.state = { ...s, ...extra, pickup: { col: s.move!.next.col, row: s.move!.next.row, kind: 'mango' } };
}
const along = (r: Round) => {
  const root = r.stage.garden.islander.root, v = paradeView(r.run.state), h = v.body[0];
  return { x: root.position.x - colToX(v.cols, h.col), z: root.position.z - rowToZ(v.rows, h.row) };
};
/** Each shown star's middle in the world, and its reach from there. */
const starsOf = (im: InstancedMesh) => {
  const out: { at: Vector3; reach: number }[] = [], m = new Matrix4();
  for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); out.push({ at: new Vector3().setFromMatrixPosition(m), reach: STAR_REACH * m.getMaxScaleOnAxis() }); }
  return out;
};
/** Where the Islander is drawn on screen: every point of the rig, through the garden's own framing. */
function screenBoxOf(r: Round, f: RailFraming) {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }, v = new Vector3();
  r.stage.garden.islander.root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const p = projectPoint(f, v.x, v.y, v.z);
      box.left = Math.min(box.left, p.x); box.right = Math.max(box.right, p.x); box.top = Math.min(box.top, p.y); box.bottom = Math.max(box.bottom, p.y);
    }
  });
  return box;
}
/** The tallest heads among every hair and hat, measured from the built rig at the parade's scale. */
function tallestLooks(n: number) {
  const materials = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'island' });
  const tops: { look: IslanderLook; top: number }[] = [];
  for (const hairStyle of hairStyles) for (const hat of hats) {
    const look = { ...defaultLook, hairStyle, hat }, rig = buildIslander(look, { face: true, materials: materials.garden.materials });
    rig.root.scale.setScalar(ISLANDER_SCALE);
    rig.root.updateMatrixWorld(true);
    tops.push({ look, top: new Box3().setFromObject(rig.head).max.y });
    rig.dispose();
  }
  materials.dispose();
  return tops.sort((a, b) => b.top - a.top).slice(0, n);
}
const starMatrices = (im: InstancedMesh) => {
  const out: number[][] = [], m = new Matrix4();
  for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); out.push([...m.elements]); }
  return out;
};

describe('the garden\'s own sounds', () => {
  const MOMENTS: [string, ParadeSound][] = [
    ['mango', 'mango'], ['nest', 'nest'], ['turn', 'turn'], ['bump', 'bump'], ['wrong tile', 'wrong'], ['soft fence stop', 'fence'], ['cheer', 'cheer'],
  ];
  it('gives the mango, the chick, the nest, a turn, a bump, a wrong tile, a soft stop and Rilla\'s cheer each their own sound', () => {
    const keys = MOMENTS.flatMap(([, c]) => paradeSounds(c, 'up').map((p) => p.key));
    // The mango brings its chick's chirp with it: eight sounds in all.
    expect(keys).toEqual(['rail-mango', 'rail-chick', 'rail-cozy', 'rail-swoosh-up', 'rail-bonk', 'rail-boop', 'rail-rustle', 'rail-cheer']);
    expect(new Set(keys).size).toBe(8);
    // A protected soft stop in the arcade is the same soft rustle.
    expect(paradeSounds('soft', 'up')).toEqual(paradeSounds('fence', 'up'));
    // The swoosh is a little different each way.
    expect(new Set((['up', 'right', 'down', 'left'] as const).map((d) => paradeSounds('turn', d)[0].key)).size).toBe(4);
    for (const c of ['go', 'save'] as const) expect(paradeSounds(c, 'left')).toEqual(paradeSounds('turn', 'left'));
    for (const c of ['ready', 'grace', 'regroup', 'over', 'finish', 'hold', 'count', 'resume'] as const) expect(paradeSounds(c, 'up')).toEqual([]);
  });

  it('feels a tick on a turn, a pop on a pickup, a warm pulse at the nest and a soft thud on a bump, and nothing on soft stops or wrong tiles', () => {
    const felt = (c: ParadeSound) => paradeSounds(c, 'up').filter((p) => p.haptic).map((p) => arcadeFeel[p.key]);
    expect(felt('turn')).toEqual(['select']);
    expect(felt('mango')).toEqual(['tap']);
    expect(felt('nest')).toEqual(['success']);
    expect(felt('bump')).toEqual(['soft']);
    for (const c of ['soft', 'fence', 'wrong', 'cheer'] as const) expect(felt(c), c).toEqual([]);
  });

  const files = ['mango', 'chick', 'cozy', 'swoosh-up', 'swoosh-right', 'swoosh-down', 'swoosh-left', 'bonk', 'boop', 'rustle', 'cheer'];
  it('ships short mono clips that sound from their first sample, each in the player, the public export list and its receipt', () => {
    const audio = readFileSync('src/arcade/audio.ts', 'utf8'),
      exporter = readFileSync('scripts/export-public.mjs', 'utf8'),
      receipt = JSON.parse(readFileSync('scripts/public-audio-receipt.json', 'utf8')),
      hashes = new Set<string>();
    for (const name of files) {
      const path = `arcade/rail-sfx/${name}.wav`,
        wav = readFileSync(`assets/${path}`),
        sha = createHash('sha256').update(wav).digest('hex'),
        seconds = wav.readUInt32LE(40) / 2 / 22_050;
      expect([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)]).toEqual([1, 1, 22_050, 16]);
      expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
      expect(seconds, name).toBeLessThan(0.7);
      let peak = 0, onset = -1;
      for (let i = 44; i < wav.length; i += 2) {
        const v = Math.abs(wav.readInt16LE(i)) / 32768;
        peak = Math.max(peak, v);
        if (onset < 0 && v > 0.05) onset = (i - 44) / 2;
      }
      expect(peak, name).toBeGreaterThan(0.15);
      expect(peak, name).toBeLessThan(0.7);
      // No delay: each is already sounding within 2 ms.
      expect(onset, name).toBeGreaterThanOrEqual(0);
      expect(onset / 22.05, name).toBeLessThan(2);
      expect(audio).toContain(`"rail-${name}": () => require("../../assets/${path}")`);
      expect(receipt.sha256[path], name).toBe(sha);
      hashes.add(sha);
    }
    expect(hashes.size).toBe(files.length);
    for (const name of ['mango', 'chick', 'cozy', 'bonk', 'boop', 'rustle', 'cheer']) expect(exporter).toContain(`'${name}'`);
    expect(exporter).toContain('arcade/rail-sfx/swoosh-${n}.wav');
    // The old 2D version's three cues are unchanged, byte for byte.
    expect(receipt.sha256['arcade/rail-sfx/step.wav']).toBe('8900b28463e7a4ff0dd53ba7d5dd466eeddc0ed27b13f9c0ba7c23455ff65a9f');
    expect(receipt.sha256['arcade/rail-sfx/chirp.wav']).toBe('565cc0ff3d22d58a1d57377d1e3340a8f76cf9392b480d1560108b8fd0072b63');
    expect(receipt.sha256['arcade/rail-sfx/nest.wav']).toBe('ccfad570898a48020a76faea3ad5cc40401f509454e57dd94ac8a9c3dbfc56c5');
  });

  it('asks for each sound on the very frame its moment happens', () => {
    const r = round();
    r.run.turn('up');
    r.frame();
    expect(r.heard).toEqual(['go']);
    mangoAhead(r);
    for (let i = 0; i < 60 && r.run.state.collected === 0; i++) r.frame();
    expect(r.run.state.collected).toBe(1);
    expect(r.heard.at(-1)).not.toBe('cheer');
    expect(r.heard).toContain('mango');
    r.stage.dispose();
  });
});

describe('Rilla\'s cheers', () => {
  const at = (collected: number, phase: ParadeState['phase'] = 'step') => ({ collected, score: collected * 40, phase });
  it('cheers at the nest, every 10 chicks in Endless, and as the player passes their own best', () => {
    expect(paradeCheer(at(5), at(6, 'cleared'), false, null)).toBe(true);
    expect(paradeCheer(at(6, 'cleared'), at(6, 'cleared'), false, null)).toBe(false);
    expect(paradeCheer(at(4), at(5), false, 100)).toBe(false);
    expect(paradeCheer(at(9), at(10), false, null)).toBe(false);
    expect(paradeCheer(at(9), at(10), true, null)).toBe(true);
    expect(paradeCheer(at(19), at(20), true, null)).toBe(true);
    expect(paradeCheer(at(10), at(11), true, null)).toBe(false);
    // Best 100 (2.5 chicks): passed going from 2 to 3 chicks, and only then.
    expect(paradeCheer(at(2), at(3), true, 100)).toBe(true);
    expect(paradeCheer(at(1), at(2), true, 100)).toBe(false);
    expect(paradeCheer(at(3), at(4), true, 100)).toBe(false);
    // Best 120: level with it is not past it.
    expect(paradeCheer(at(2), at(3), true, 120)).toBe(false);
    expect(paradeCheer(at(3), at(4), true, 120)).toBe(true);
    // A bump that keeps the count never cheers.
    expect(paradeCheer(at(3), at(3, 'bonk'), true, 100)).toBe(false);
  });

  it('finds the chosen name\'s own best on the family board, and none for a name with no saved score', () => {
    const scores = [
      { game: 'rail-parade' as const, name: 'Kai', score: 320 },
      { game: 'crab-crossing' as const, name: 'Moana', score: 900 },
      { game: 'rail-parade' as const, name: 'Lani', score: 0 },
    ];
    expect(paradeBest(scores, 'Kai')).toBe(320);
    expect(paradeBest(scores, '  Kai ')).toBe(320);
    expect(paradeBest(scores, 'Moana')).toBeNull();
    expect(paradeBest(scores, 'Lani')).toBeNull();
    expect(paradeBest([], 'Kai')).toBeNull();
  });

  it('cheers and plays her chirp as an Endless parade passes the player\'s best, and Rilla flutters', () => {
    // The same walk twice: one player has a best of 60 to pass, the other has none.
    const r = round('endless', { best: 60 }), twin = round('endless');
    for (const x of [r, twin]) {
      mangoAhead(x, { collected: 1, score: 40 });
      for (let i = 0; i < 60 && x.run.state.collected === 1; i++) x.frame();
    }
    expect(r.run.state.score).toBe(80);
    expect(r.run.cheers).toBe(1);
    expect(twin.run.cheers).toBe(0);
    expect(r.heard.slice(-2)).toEqual(['mango', 'cheer']);
    expect(rilla(r).cheerAge).not.toBeNull();
    const body = r.stage.garden.rilla, other = twin.stage.garden.rilla;
    let up = 0, roll = 0, tilt = 0;
    for (let t = 0; t < CHEER_SECONDS; t += FRAME) {
      r.frame();
      twin.frame();
      up = Math.max(up, body.position.y - other.position.y);
      roll = Math.max(roll, Math.abs(body.rotation.z - other.rotation.z));
      tilt = Math.max(tilt, body.rotation.x - other.rotation.x);
    }
    // Her own hop, flutter and lifted chin, over the walk they share.
    expect(up).toBeGreaterThan(0.12);
    expect(roll).toBeGreaterThan(0.1);
    expect(tilt).toBeGreaterThan(0.2);
    expect(rilla(r).cheerAge).toBeNull();
    twin.stage.dispose();
    // Already past it: the next chick brings no cheer.
    mangoAhead(r);
    for (let i = 0; i < 60 && r.run.state.collected === 2; i++) r.frame();
    expect(r.run.cheers).toBe(1);
    r.stage.dispose();
  });

  it('cheers every 10 chicks in Endless, and never for passing a best the name does not have', () => {
    const r = round('endless');
    mangoAhead(r, { collected: 1, score: 40 });
    for (let i = 0; i < 60 && r.run.state.collected === 1; i++) r.frame();
    expect(r.run.cheers).toBe(0);
    expect(r.heard).not.toContain('cheer');
    mangoAhead(r, { collected: 9, score: 360 });
    for (let i = 0; i < 60 && r.run.state.collected === 9; i++) r.frame();
    expect(r.run.state.collected).toBe(10);
    expect(r.run.cheers).toBe(1);
    expect(r.heard.at(-1)).toBe('cheer');
    r.stage.dispose();
  });

  it('holds still in one happy pose with Reduce Motion', () => {
    const p = { lift: 0, tilt: 0, roll: 0 };
    const poses = [0.05, 0.2, 0.4].map((t) => ({ ...cheerPose(t, true, p) }));
    expect(poses[0].lift).toBeGreaterThan(0);
    expect(poses.every((q) => q.roll === 0)).toBe(true);
    expect(new Set(poses.map((q) => JSON.stringify(q))).size).toBe(1);
    expect(cheerPose(CHEER_SECONDS, true, p)).toEqual({ lift: 0, tilt: 0, roll: 0 });
  });
});

describe('a bump', () => {
  it('plays a soft bonk with stars and a short recoil, with no shake, then the line waits', () => {
    const r = round();
    const camera = r.stage.garden.camera;
    bumpNow(r);
    expect(r.run.state.phase).toBe('bonk');
    expect(BONK_MS).toBe(500);
    const fx = reactions(r).fx;
    const cam = [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.left, camera.right, camera.top, camera.bottom];
    let forward = 0, starsSeen = 0, leavesSeen = 0;
    const impact = r.run.state.impact!, head = r.run.state.body[0], dc = Math.sign(impact.col - head.col), dr = Math.sign(impact.row - head.row);
    let last = 0;
    const bonks = new Set<unknown>();
    for (let i = 0; i < 60 && r.run.state.phase === 'bonk'; i++) {
      r.stage.update(r.run.state, FRAME, 390, 844, false, r.run.cheers);
      bonks.add(reactions(r).moments.bonk);
      const o = along(r), shift = o.x * dc + o.z * dr;
      forward = Math.max(forward, shift);
      last = shift;
      if (fx.stars.visible) starsSeen = Math.max(starsSeen, fx.stars.count);
      if (fx.leaves.visible) leavesSeen++;
      // Zero shake: the camera never moves.
      expect([...camera.position.toArray(), ...camera.quaternion.toArray(), camera.left, camera.right, camera.top, camera.bottom]).toEqual(cam);
      r.run.step(FRAME);
    }
    // It presses in toward what it met, then recoils about 0.7 square back.
    expect(forward).toBeGreaterThan(0.2);
    expect(forward - last).toBeGreaterThan(RECOIL_SQUARES - 0.05);
    expect(starsSeen).toBeGreaterThanOrEqual(6);
    expect(leavesSeen).toBeGreaterThan(5);
    // One bonk record, rewritten each frame: nothing new is made per frame.
    expect(bonks.size).toBe(1);
    expect(r.run.state.phase).toBe('wait');
    r.frame();
    expect(fx.stars.visible).toBe(false);
    expect(bonkShift(PRESS_SECONDS + RECOIL_SECONDS, false) - bonkShift(PRESS_SECONDS, false)).toBeCloseTo(-RECOIL_SQUARES);
    r.stage.dispose();
  });

  it('with Reduce Motion: still stars in place over the same beat, and no recoil', () => {
    const r = round(W1, { reduced: true });
    bumpNow(r);
    const fx = reactions(r).fx;
    const seen: number[][][] = [];
    for (let i = 0; i < 60 && r.run.state.phase === 'bonk'; i++) {
      r.frame();
      if (r.run.state.phase !== 'bonk') break;
      const o = along(r);
      expect(Math.hypot(o.x, o.z)).toBeLessThan(1e-9);
      expect(fx.leaves.visible).toBe(false);
      expect(fx.stars.visible).toBe(true);
      seen.push(starMatrices(fx.stars));
    }
    expect(seen.length).toBeGreaterThan(20);
    for (const m of seen) expect(m).toEqual(seen[0]);
    r.stage.dispose();
  });

  it('on the last heart plays a longer bonk with dizzy stars before the result card', () => {
    const r = round();
    r.run.state = { ...r.run.state, lives: { ...r.run.state.lives, hearts: 1 } };
    bumpNow(r);
    expect(r.run.state.phase).toBe('ending');
    expect(ENDING_MS / 1000).toBeGreaterThanOrEqual(1.1);
    expect(ENDING_MS / 1000).toBeLessThanOrEqual(1.4);
    const fx = reactions(r).fx, head = new Box3();
    let t = 0, dizzy = 0, cardBefore = false;
    const yaws: number[] = [];
    while (r.run.state.phase === 'ending' && t < 2) {
      r.frame();
      t += FRAME;
      if (r.done() > 0 && r.run.state.phase === 'ending') cardBefore = true;
      if (t > DIZZY_FROM + 0.05 && r.run.state.phase === 'ending') {
        // Three gold stars circle wholly above the top of the head.
        head.setFromObject(r.stage.garden.islander.head);
        if (starsOf(fx.stars).filter((p) => p.at.y - p.reach > head.max.y).length >= 3) dizzy++;
        yaws.push(r.stage.garden.islander.root.rotation.y);
      }
    }
    expect(t).toBeGreaterThan(1.1);
    expect(dizzy).toBeGreaterThan(30);
    expect(Math.max(...yaws) - Math.min(...yaws)).toBeGreaterThan(0.1);
    expect(cardBefore).toBe(false);
    expect(r.run.state.phase).toBe('over');
    expect(r.done()).toBe(1);
    r.stage.dispose();
  });

  it('circles the dizzy stars clear above the head\'s real top, in the tallest hair and hats too (review S-1)', () => {
    const tallest = tallestLooks(3), looks = [{ look: defaultLook }, ...tallest];
    // The tallest reach well past the neck joint the stars once circled from.
    expect(tallest[0].top).toBeGreaterThan(2.4);
    for (const reduced of [false, true]) for (const { look } of looks) {
      const where = `${look.hairStyle}/${look.hat}${reduced ? ' (Reduce Motion)' : ''}`;
      const r = round(W1, { look, reduced });
      r.run.state = { ...r.run.state, lives: { ...r.run.state.lives, hearts: 1 } };
      bumpNow(r);
      const fx = reactions(r).fx, head = new Box3();
      let frames = 0, gap = Infinity;
      for (let t = 0; r.run.state.phase === 'ending' && t < 2; t += FRAME) {
        r.frame();
        if (t <= DIZZY_FROM + 0.05 || r.run.state.phase !== 'ending') continue;
        head.setFromObject(r.stage.garden.islander.head);
        const stars = starsOf(fx.stars);
        expect(stars, where).toHaveLength(3);
        for (const p of stars) gap = Math.min(gap, p.at.y - p.reach - head.max.y);
        frames++;
      }
      expect(frames, where).toBeGreaterThan(30);
      // Each star's lowest point stays clear of the head's bounding box, hair and hat included.
      expect(gap, where).toBeGreaterThan(0.05);
      r.stage.dispose();
    }
  });

  /** Bumps in each of the four ways, driven as a player would: a swipe, and on until the fence. */
  const BUMPS: [string, ('up' | 'left' | 'right' | 'down')[], number, number][] = [
    ['up', ['up'], 0, -1], ['left', ['up', 'left'], -1, 0], ['right', ['right'], 1, 0], ['down', ['down'], 0, 1],
  ];
  it.each([false, true])('bursts the bonk\'s stars where the camera sees them clear of the Islander, bumping each way (Reduce Motion %s; review S-2)', (reduced) => {
    for (const [way, swipes, dc, dr] of BUMPS) {
      const r = round(W1, { reduced, look: { ...defaultLook, hairStyle: 'top-knot' } });
      r.frame();
      r.run.turn(swipes[0]);
      r.frame();
      if (swipes[1]) { for (let i = 0; i < 20; i++) r.frame(); r.run.turn(swipes[1]); }
      for (let i = 0; i < 60 * 15 && r.run.state.phase !== 'bonk'; i++) r.frame();
      expect(r.run.state.phase, way).toBe('bonk');
      const impact = r.run.state.impact!, head = r.run.state.body[0];
      expect([impact.col - head.col, impact.row - head.row], way).toEqual([dc, dr]);
      const fx = reactions(r).fx, f = r.stage.garden.framing!;
      let clear = 0, all = 0, frames = 0;
      while (r.run.state.phase === 'bonk') {
        r.frame();
        if (r.run.state.phase !== 'bonk' || !fx.stars.visible) continue;
        const box = screenBoxOf(r, f);
        let out = 0;
        for (const { at } of starsOf(fx.stars)) {
          const p = projectPoint(f, at.x, at.y, at.z);
          if (p.x < box.left || p.x > box.right || p.y < box.top || p.y > box.bottom) out++;
          // On screen, below the top bar, and never under the ground.
          expect(p.x, way).toBeGreaterThan(0);
          expect(p.x, way).toBeLessThan(f.width);
          expect(p.y, way).toBeGreaterThan(f.header);
          expect(p.y, way).toBeLessThan(f.height);
          expect(at.y, way).toBeGreaterThan(STAR_REACH);
        }
        // Most of the burst is clear of the Islander in every frame of it.
        expect(out / fx.stars.count, way).toBeGreaterThanOrEqual(0.6);
        clear += out;
        all += fx.stars.count;
        frames++;
      }
      expect(frames, way).toBeGreaterThan(20);
      expect(clear / all, way).toBeGreaterThanOrEqual(0.85);
      r.stage.dispose();
    }
  });
});

describe('protection after a bump', () => {
  function protectedWalk(reduced: boolean) {
    const r = round(W1, { reduced });
    bumpNow(r);
    for (let i = 0; i < 60 && r.run.state.phase === 'bonk'; i++) r.frame();
    const turns = ['up', 'right', 'left', 'down'] as const;
    for (const d of turns) { r.run.turn(d); r.frame(); if (r.run.state.phase === 'step') break; }
    expect(r.run.state.lives.invulnerable).toBeGreaterThan(0);
    return r;
  }

  it('blinks the Islander, at most 3 times a second, while protected and moving', () => {
    const r = protectedWalk(false);
    const root = r.stage.garden.islander.root, seen: boolean[] = [];
    for (let i = 0; i < 60 && r.run.state.lives.invulnerable > 0 && r.run.state.phase === 'step'; i++) { r.frame(); seen.push(root.visible); }
    const hides = seen.filter((v, i) => !v && (i === 0 || seen[i - 1])).length;
    expect(seen.filter((v) => !v).length).toBeGreaterThan(3);
    expect(hides).toBeGreaterThanOrEqual(1);
    expect(hides).toBeLessThanOrEqual(Math.ceil((seen.length / 60) * 3));
    expect(BLINK_HZ).toBeLessThanOrEqual(3);
    expect(reactions(r).outline.shown).toBe(false);
    r.stage.dispose();
  });

  it('with Reduce Motion shows a steady outline instead, and the Islander never blinks', () => {
    const r = protectedWalk(true);
    const root = r.stage.garden.islander.root, outline = reactions(r).outline;
    let frames = 0;
    for (let i = 0; i < 60 && r.run.state.lives.invulnerable > 0 && r.run.state.phase === 'step'; i++) {
      r.frame();
      expect(root.visible).toBe(true);
      expect(outline.shown).toBe(true);
      frames++;
    }
    expect(frames).toBeGreaterThan(10);
    const lines: Mesh[] = [];
    root.traverse((o) => { if ((o as Mesh).isMesh && (o as Mesh).material === outline.material) lines.push(o as Mesh); });
    expect(lines.length).toBeGreaterThan(0);
    expect(steadyOutline({ phase: 'step', lives: { hearts: 2, maxHearts: 3, invulnerable: 0.5, hit: 1 } }, false)).toBe(false);
    expect(blinkHidden({ phase: 'wait', lives: { hearts: 2, maxHearts: 3, invulnerable: 0.9, hit: 1 } }, false)).toBe(false);
    r.stage.dispose();
  });
});

describe('a pickup', () => {
  it('leans the Islander in and perks Rilla up as they near a mango, and lets go after it', () => {
    const r = round();
    r.run.turn('up');
    r.frame();
    const s = r.run.state, ahead = { col: s.body[0].col, row: s.body[0].row - 3 };
    r.run.state = { ...s, pickup: { ...ahead, kind: 'mango' } };
    const spine = r.stage.garden.islander.spine, body = r.stage.garden.rilla;
    let leanFar = 0, leaned = 0, perked = 0;
    for (let i = 0; i < 60 && r.run.state.collected === 0; i++) {
      r.frame();
      const m = reactions(r).moments, d = Math.hypot(ahead.col - m.head.col, ahead.row - m.head.row);
      if (d > APPROACH_SQUARES + 0.3) leanFar = Math.max(leanFar, -spine.rotation.x);
      leaned = Math.max(leaned, -spine.rotation.x);
      perked = Math.max(perked, body.scale.y);
    }
    expect(leanFar).toBeLessThan(0.01);
    expect(leaned).toBeGreaterThan(0.2);
    expect(perked).toBeGreaterThan(1.05);
    for (let i = 0; i < 30; i++) r.frame();
    expect(-spine.rotation.x).toBeLessThan(0.05);
    r.stage.dispose();
  });

  it('zips the mango into the Islander\'s hand, then hops a ripple down Rilla and the chicks from +0.15 s', () => {
    const r = round();
    mangoAhead(r);
    for (let i = 0; i < 60 && r.run.state.collected === 0; i++) r.frame();
    const fx = reactions(r).fx, lift = r.stage.garden.lift;
    expect(fx.zip.visible).toBe(true);
    const hand = new Vector3();
    r.stage.garden.islander.foreR.getWorldPosition(hand);
    const start = fx.zip.position.clone();
    // t counts from the frame the mango was caught.
    let t = 0, firstRilla = -1, firstChick = -1, zipGone = -1, closest = Infinity;
    while (t < 0.6) {
      r.frame();
      t += FRAME;
      r.stage.garden.islander.foreR.getWorldPosition(hand);
      if (fx.zip.visible) closest = Math.min(closest, fx.zip.position.distanceTo(hand));
      else if (zipGone < 0) zipGone = t;
      if (firstRilla < 0 && lift[1] > 0) firstRilla = t;
      if (firstChick < 0 && lift[2] > 0) firstChick = t;
      expect(lift[0]).toBe(0);
    }
    expect(closest).toBeLessThan(start.distanceTo(hand));
    expect(closest).toBeLessThan(0.25);
    expect(zipGone).toBeGreaterThan(ZIP_SECONDS - 2 * FRAME);
    expect(zipGone).toBeLessThan(ZIP_SECONDS + 2 * FRAME);
    // Google Snake's +150 ms bulge.
    expect(RIPPLE_DELAY).toBe(0.15);
    expect(firstRilla).toBeGreaterThanOrEqual(0.15);
    expect(firstRilla).toBeLessThan(0.15 + 2 * FRAME);
    expect(firstChick).toBeGreaterThan(firstRilla);
    expect(rippleLift(1, RIPPLE_DELAY - 0.001, false)).toBe(0);
    expect(rippleLift(1, RIPPLE_DELAY + 0.05, true)).toBe(0);
    r.stage.dispose();
  });

  it('with Reduce Motion: no zip and no ripple, and the parade steers the same', () => {
    const still = round(W1, { reduced: true }), moving = round(W1);
    for (const r of [still, moving]) mangoAhead(r);
    for (let i = 0; i < 60; i++) {
      for (const r of [still, moving]) r.frame();
      expect(reactions(still).fx.zip.visible).toBe(false);
      expect([...still.stage.garden.lift].every((v) => v === 0)).toBe(true);
      expect(still.run.state).toEqual(moving.run.state);
    }
    expect(still.run.state.collected).toBe(1);
    for (const r of [still, moving]) r.stage.dispose();
  });
});

describe('the nest', () => {
  /** A served W1 round the bot clears, just after its last swipe, so frames take it on to the nest. */
  function nearNest(reduced = false) {
    const seed = paradeServedSeed(W1, 0), proof = proveLevelRun(W1, seed, false);
    expect(proof.ok, proof.reason).toBe(true);
    const r = round(W1, { reduced });
    r.run.state = replay(paradeIn(W1, W1.id), r.run.state, proof.inputs);
    return r;
  }

  it('plays a short warm celebration with Rilla\'s cheer before the result card', () => {
    const r = nearNest();
    for (let i = 0; i < 60 * 60 && r.run.state.phase !== 'cleared'; i++) r.frame();
    expect(r.run.state.phase).toBe('cleared');
    expect(r.heard).toEqual(expect.arrayContaining(['nest', 'cheer']));
    expect(r.run.cheers).toBe(1);
    const fx = reactions(r).fx, lift = r.stage.garden.lift;
    let t = FRAME, glow = 0, hop = 0, cheer = 0;
    expect(fx.glow.visible).toBe(true);
    while (r.done() === 0 && t < 1) {
      if (fx.glow.visible) glow++;
      if (lift[0] > 0 && lift[1] > 0) hop++;
      if (rilla(r).cheerAge !== null) cheer++;
      r.frame();
      t += FRAME;
    }
    expect(t).toBeGreaterThan(NEST_BEAT - 2 * FRAME);
    expect(t).toBeLessThan(NEST_BEAT + 3 * FRAME);
    expect(glow).toBeGreaterThan(15);
    expect(hop).toBeGreaterThan(10);
    expect(cheer).toBeGreaterThan(15);
    r.stage.dispose();
  });

  it('with Reduce Motion: a still warm glow and no hop', () => {
    const r = nearNest(true);
    for (let i = 0; i < 60 * 60 && r.run.state.phase !== 'cleared'; i++) r.frame();
    const fx = reactions(r).fx, scales: number[] = [];
    for (let i = 0; i < 15; i++) {
      expect(fx.glow.visible).toBe(true);
      expect(fx.stars.visible).toBe(false);
      expect([...r.stage.garden.lift].every((v) => v === 0)).toBe(true);
      scales.push(fx.glow.scale.x);
      r.frame();
    }
    expect(new Set(scales).size).toBe(1);
    r.stage.dispose();
  });
});

describe('the moments\' cost', () => {
  it('stays within 120 draw calls and 120,000 triangles through a bump, the last heart and a pickup', () => {
    const r = round();
    r.run.state = { ...r.run.state, lives: { ...r.run.state.lives, hearts: 1 } };
    mangoAhead(r);
    for (let i = 0; i < 40; i++) {
      r.frame();
      const st = r.stage.garden.measureFrameStats();
      expect(st.drawCalls).toBeLessThanOrEqual(120);
    }
    bumpNow(r);
    for (let i = 0; i < 90; i++) {
      r.frame();
      const st = r.stage.garden.measureFrameStats();
      expect(st.drawCalls).toBeLessThanOrEqual(120);
      expect(st.triangles).toBeLessThanOrEqual(120000);
    }
    r.stage.dispose();
  });
});
