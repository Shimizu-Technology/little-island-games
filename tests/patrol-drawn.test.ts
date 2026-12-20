/**
 * PP1.06: what the 3D board draws, on the real rules and PP1.05's real grove (play/scene.ts). Covers the
 * 1.5 s curved swoop entries with the 0.5 s warm canopy glow before side arcs, every dive's 0.60 s (0.75 s
 * with Helper) upward 24 u loop-out with its golden rim, the 15 s breather regrouping divers into safe
 * slots, Endless power-ups only from Wave 4, and no GPU memory kept over ten rounds.
 */
import { describe, expect, it, vi } from 'vitest';

import type { BufferGeometry, InstancedMesh, Material, Mesh, Texture } from 'three';
import { defaultLook } from '../src/islander/look';
import { courseFor, fixedCourse, patrolLevel, type PatrolLevel } from '../src/arcade/games/palm-patrol/patrol/levels';
import { viewIn, BREATHER_NOTICE, patrolView, type PatrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import { createPatrol, patrolIn, patrolStep, type PatrolState } from '../src/arcade/games/palm-patrol/patrol/engine';
import { GLOW_SHARE, TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import { PatrolStage, groveFrameOf, type StageView } from '../src/arcade/games/palm-patrol/play/scene';
import { patrolServedSeed } from '../src/arcade/games/palm-patrol/play/seeds';
import { sceneryCycle } from '../src/arcade/games/palm-patrol/play/scenery';
import { launcherFor } from '../src/arcade/games/palm-patrol/play/launchers';
import { gpuResourcesOf, texturesOf } from '../src/arcade/games/palm-patrol/three/dispose';
import { outfitIds } from '../src/arcade/progress';

// The Islander rig's look pulls in the 2D art module, which the node tests stand in for as PP1.05's tests do.
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const TICK = { type: 'tick' } as const;
const at = (o: Partial<StageView> = {}): StageView => ({ width: 390, height: 844, overlayTop: 48, clock: 1, reducedMotion: false, cheer: null, launcher: 'island', ...o });
type Inside = { swoops: [Mesh, Mesh]; rims: { mesh: InstancedMesh } };
const inside = (s: PatrolStage) => s.grove as unknown as Inside;

/** A round of a served level, stepped one 60 fps frame at a time. */
function served(level: PatrolLevel | 'endless', helper = false) {
  let s: PatrolState = createPatrol(level, patrolServedSeed(level, 1), helper);
  const step = (seconds: number, each?: (s: PatrolState) => void) => {
    for (let t = 0; t < seconds - 1e-9; t += FRAME) { s = patrolStep(s, TICK, FRAME); each?.(s); }
    return s;
  };
  return { get s() { return s; }, step };
}

describe('swoop entries', () => {
  it('swoops every wave in along curved 1.5 s arcs, and glows warm amber at the upper side for 0.5 s before side arcs', () => {
    const stage = new PatrolStage(defaultLook, { launcher: 'island' });
    for (const id of ['w1-1', 'w1-6'] as const) {
      const r = served(patrolLevel(id)!);
      const side = r.s.stage === 'entry' && courseFor(patrolLevel(id)!, r.s.seed).wave(1).entry.from === 'side';
      const paths = new Map<number, { x: number; y: number }[]>();
      const glow: boolean[] = [];
      let entryTicks = 0;
      r.step(1.6, (s) => {
        if (s.stage === 'entry') entryTicks = s.tick;
        const v = patrolView(s);
        for (const b of v.beetles) if (b.entering) (paths.get(b.id) ?? paths.set(b.id, []).get(b.id)!).push({ x: b.x, y: b.y });
        stage.update(v, at());
        const drawn = inside(stage).swoops.some((m) => m.visible);
        expect(drawn).toBe(groveFrameOf(v, at()).swoopGlow !== null);
        glow.push(drawn);
      });
      expect(entryTicks / TICKS_PER_SECOND, id).toBeCloseTo(1.5, 1);
      expect(r.s.stage).toBe('fight');
      // Each arc bends: somewhere along it the beetle is well off the straight line from its start to its slot.
      for (const [beetle, path] of paths) {
        const a = path[0], b = path[path.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
        const off = Math.max(...path.map((m) => Math.abs((b.x - a.x) * (a.y - m.y) - (a.x - m.x) * (b.y - a.y)) / len));
        expect(off, `${id} beetle ${beetle}`).toBeGreaterThan(8);
        for (const p of path) expect(p.y).toBeLessThanOrEqual(208);
      }
      const lit = glow.filter(Boolean).length * FRAME;
      if (side) {
        expect(lit, id).toBeCloseTo(1.5 * GLOW_SHARE, 1);
        // The glow comes first: it is off once the side arcs fly.
        expect(glow.slice(0, 20).every(Boolean)).toBe(true);
        expect(glow.slice(40).some(Boolean)).toBe(false);
      } else expect(lit, id).toBe(0);
    }
    expect(courseFor(patrolLevel('w1-6')!, 1).wave(1).entry.from).toBe('side');
    stage.dispose();
  });
});

describe('dive telegraphs', () => {
  /** Endless Wave 4, the first wave with dives, as the only wave of a course. */
  const diving = (helper: boolean) => {
    const course = fixedCourse([courseFor('endless', 5).wave(4)]), e = patrolIn(course);
    let s = e.create(5, helper);
    const step = (each: (s: PatrolState, v: PatrolView) => boolean) => {
      for (let i = 0; i < 60 * 30; i++) {
        s = e.step(s, TICK, FRAME);
        if (each(s, viewIn(course, s))) return;
      }
      throw new Error('no dive');
    };
    return { step, get s() { return s; } };
  };

  it('loops every diver up 24 u for 0.60 s (0.75 s with Helper) with a golden rim before it descends', () => {
    const stage = new PatrolStage(defaultLook, { launcher: 'island' });
    for (const helper of [false, true]) {
      const r = diving(helper);
      let id = -1, y0 = 0, top = Infinity, frames = 0, rimmed = 0;
      r.step((s, v) => {
        const tele = v.beetles.filter((b) => b.telegraph !== null);
        stage.update(v, at());
        expect(inside(stage).rims.mesh.count).toBe(tele.length);
        if (id < 0 && tele.length) { id = tele[0].id; y0 = s.beetles.find((b) => b.id === id)!.y0; }
        if (id < 0) return false;
        const b = v.beetles.find((x) => x.id === id)!;
        if (b.telegraph !== null) {
          frames++;
          top = Math.min(top, b.y);
          const drawn = groveFrameOf(v, at()).beetles.find((g) => Math.abs(g.x - b.x) < 1e-9 && Math.abs(g.y - b.y) < 1e-9)!;
          expect(drawn.telegraph).toBe(b.telegraph);
          if (inside(stage).rims.mesh.count > 0) rimmed++;
          return false;
        }
        return b.mode === 'dive';
      });
      expect(frames * FRAME, `helper ${helper}`).toBeCloseTo(helper ? 0.75 : 0.6, 1);
      expect(rimmed).toBe(frames);
      expect(y0 - top).toBeGreaterThan(22);
      expect(y0 - top).toBeLessThanOrEqual(24 + 1e-9);
      expect(y0).toBeLessThanOrEqual(208);
    }
    stage.dispose();
  });
});

describe('the breather', () => {
  it('rests 2 s after 15 s of play with "The beetles rest a moment", every diver back in a safe slot', () => {
    const course = fixedCourse([courseFor('endless', 5).wave(4)]), e = patrolIn(course);
    let s = e.create(5, false), sawDiver = false;
    for (let i = 0; i < 60 * 15 && s.stage !== 'breather'; i++) {
      s = e.step(s, TICK, FRAME);
      if (s.beetles.some((b) => b.mode === 'dive' || b.mode === 'tele')) sawDiver = true;
    }
    expect(sawDiver).toBe(true);
    expect(s.stage).toBe('breather');
    const v = viewIn(course, s);
    expect(v.notice).toBe(BREATHER_NOTICE);
    expect(BREATHER_NOTICE).toBe('The beetles rest a moment');
    expect(s.beetles.filter((b) => b.mode !== 'net').every((b) => b.mode === 'return' || b.mode === 'slot')).toBe(true);
    for (let i = 0; i < 60 * 2 && s.stage === 'breather'; i++) {
      s = e.step(s, TICK, FRAME);
      if (s.stage === 'breather' && i > 100) for (const b of s.beetles) if (b.mode !== 'net') expect(b.y).toBeLessThanOrEqual(208);
    }
    expect(s.stage).toBe('fight');
  });
});

describe('Endless and the world around it', () => {
  it('drops no power-ups in Endless Waves 1 to 3, one from Wave 4, plays Endless in Coconut Cove while only World 1 is on, and through all six worlds as it ships', () => {
    const course = courseFor('endless', 3);
    for (const w of [1, 2, 3]) expect(course.wave(w).drop).toBeNull();
    for (const w of [4, 5, 9, 16]) expect(course.wave(w).drop).toBe(3);
    // The checkpoint build's set: Endless stays in Coconut Cove, and so does World 1.
    const checkpoint = new Set(['w1', 'endless'] as const);
    expect(sceneryCycle('endless', checkpoint)).toEqual(['w1']);
    expect(sceneryCycle(patrolLevel('w1-3')!, checkpoint)).toEqual(['w1']);
    // The gate build ships every world on (PP1.16), so Endless moves through all six.
    expect(sceneryCycle('endless')).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    for (const o of outfitIds) expect(launcherFor(o)).toBe(o);
  });

  it('draws falling bubbles, Twin Toss, worn and missing shields and the breeze shield as the rules say', () => {
    const base = patrolView(createPatrol('endless', 1));
    const v: PatrolView = {
      ...base,
      bubbles: [{ kind: 'twin', x: 100, y: 300 }, { kind: 'repair', x: 200, y: 320 }],
      twin: 4,
      shields: [{ x: 72, bumps: 3, max: 3, gap: false }, { x: 180, bumps: 1, max: 3, gap: false }, { x: 288, bumps: 0, max: 3, gap: true }],
      breeze: { kind: 'heart', seconds: 1 },
    };
    const f = groveFrameOf(v, at({ overlayTop: 100 }));
    expect(f.powerUps).toEqual([{ x: 100, y: 300, kind: 'twin-toss' }, { x: 200, y: 320, kind: 'leaf-repair' }]);
    expect(f.twinToss).toBe(true);
    expect(f.shields).toEqual([{ wear: 3, gap: false }, { wear: 1, gap: false }, { wear: 0, gap: true }]);
    expect(f.breezeShield).toBe(true);
    // Only the safe area above the 48 pt bar is an inset: the grove frames the bar itself.
    expect(f.insets).toEqual({ top: 52, bottom: 0 });
    expect(groveFrameOf(base, at({ overlayTop: 0 })).insets).toEqual({ top: 0, bottom: 0 });
  });
});

describe('GPU memory', () => {
  it('frees every geometry, material and texture of each of ten consecutive rounds', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const live = new Set<BufferGeometry | Material | Texture>();
    const held: number[] = [];
    for (let round = 0; round < 10; round++) {
      const level = round % 2 ? 'endless' : patrolLevel('w1-5')!;
      const stage = new PatrolStage(defaultLook, { launcher: outfitIds[round % 4], atmosphere: { timeOfDay: 'day', weather: round % 3 ? 'clear' : 'rain' } });
      const r = served(level);
      r.step(2, (s) => stage.update(patrolView(s), at({ clock: s.tick / TICKS_PER_SECOND, launcher: outfitIds[round % 4] })));
      const { geometries, materials, textures } = gpuResourcesOf(stage.grove.scene), owned = stage.grove.ownedResources();
      // Textures too: the grove draws with none today, so any texture a later change adds must be freed as well.
      const ownTextures = owned.materials.flatMap(m => texturesOf(m));
      const mine = new Set<BufferGeometry | Material | Texture>([...geometries, ...materials, ...textures, ...owned.geometries, ...owned.materials, ...ownTextures]);
      for (const r of mine) { live.add(r); r.addEventListener('dispose', () => live.delete(r)); }
      held.push(mine.size);
      stage.dispose();
      expect(live.size, `round ${round + 1}`).toBe(0);
    }
    // Every round holds the same: nothing builds up from one round to the next.
    expect(Math.max(...held) - Math.min(...held)).toBeLessThanOrEqual(4);
    warn.mockRestore();
  });
});
