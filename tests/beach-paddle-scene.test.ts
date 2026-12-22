/**
 * BB1.16 (issue #284): the paddle design a child chose reaches Seat 0's 3D paddle in play, and nothing else. Each of
 * the four saved IDs goes through the round's own path: the play entry, the board's frame builder and the real beach.
 * Seat 1 plays plain driftwood, for Bibi and for Player 2. The exported switch stays empty; the entry is handed a set.
 */
import type { Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BEACH_3D } from '../src/arcade/games/beach-ball/play/choose';
import { beach3DBoard } from '../src/arcade/games/beach-ball/play/entry';
import { beachLevel } from '../src/arcade/games/beach-ball/play/levels';
import { createBeachPlay } from '../src/arcade/games/beach-ball/play/engine';
import { beachScene, boardInsets } from '../src/arcade/games/beach-ball/play/scene';
import { BEACH_ACTORS, BeachWorld, PADDLE_DESIGNS, paddleDesignFor, type BeachEffectKind, type PaddleDesignId } from '../src/arcade/games/beach-ball/three';
import * as look from '../src/arcade/games/beach-ball/three/paddleLook';
import { outfitIds } from '../src/arcade/progress';
import type { ArcadeBoardProps } from '../src/arcade/plays';
import { defaultLook, type IslanderLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const checkpoint = new Set(['w1', 'endless'] as const);
// The gate build (BB1.24) ships every world, Counting Coast and Free Play on.
const gate = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
const child: IslanderLook = { ...defaultLook, skinTone: 'cocoa', hairStyle: 'afro-puffs', outfit: 'overalls', hat: 'flower-crown' };
const partner: IslanderLook = { ...defaultLook, hairStyle: 'bob' };
const modes = ['solo', 'together'] as const;

/** The outfit the 3D board gets from the arcade for this saved choice. */
function boardDesign(outfit: PaddleDesignId, level: 'w1-1' | 'endless', mode: (typeof modes)[number]): PaddleDesignId {
  const props = { level: level === 'endless' ? level : beachLevel(level), seed: 7, helper: false, active: true, outfit, width: 390, height: 844, overlayTop: 48, scores: [],
    onResult: () => {}, family: { mode, strength: 'gentle', names: ['Wren Atoll', 'Juno Reef'] } } as unknown as ArcadeBoardProps;
  expect(beach3DBoard(props, new Set()), 'an empty switch').toBeNull();
  const board = beach3DBoard(props, checkpoint)!.props as { children: { props: { outfit: PaddleDesignId } } };
  // The shipped switch, the gate build's, holds World 1 and Free Play too, so it hands the 3D board the same design.
  const shipped = beach3DBoard(props)!.props as { children: { props: { outfit: PaddleDesignId } } };
  expect(shipped.children.props.outfit, 'the shipped switch').toBe(board.children.props.outfit);
  return board.children.props.outfit;
}
const frameOf = (design: PaddleDesignId, level: 'w1-1' | 'endless', mode: (typeof modes)[number], helper = false) =>
  beachScene(createBeachPlay(level, 7, helper, mode, 'gentle', 0), { width: 390, height: 844, insets: boardInsets(mode === 'solo' ? 48 : 0), clock: 1, reducedMotion: true, design });
/** Every colour an Islander is painted with, in order, to see that a paddle changes none of them. */
function painted(world: BeachWorld, seat: 0 | 1): string {
  const out: string[] = [];
  world.rig(seat)!.root.traverse(o => {
    const colour = (o as Mesh).geometry?.getAttribute('color');
    if (colour) out.push(Array.from(colour.array as ArrayLike<number>, v => v.toFixed(3)).join());
  });
  return out.join('|');
}
const paddleMesh = (world: BeachWorld, seat: 0 | 1) => (world as unknown as { paddles: { lit: Mesh }[] }).paddles[seat].lit.geometry;

describe('the chosen paddle design in play', () => {
  it('ships with the gate-build switch, every world, Counting Coast and Free Play', () => expect([...BEACH_3D]).toEqual(gate));

  it('gives Seat 0 each saved ID\'s own design, and Seat 1 plain driftwood, in World 1 and Free Play, solo and together', () => {
    for (const mode of modes) for (const level of ['w1-1', 'endless'] as const) {
      const bodies = new Set<unknown>();
      let islander = '';
      for (const id of outfitIds) {
        const where = `${id} ${level} ${mode}`;
        const design = boardDesign(id, level, mode);
        expect(design, where).toBe(id);
        const world = new BeachWorld(child, mode === 'together' ? partner : null, { designs: [design] });
        const frame = frameOf(design, level, mode);
        expect(frame.seats.map(s => s.design), where).toEqual([id, 'island']);
        world.update(frame);
        expect([world.paddleDesign(0), world.paddleDesign(1)], where).toEqual([id, 'island']);
        const tones = JSON.stringify(Array.from(paddleMesh(world, 0).getAttribute('color').array as ArrayLike<number>));
        bodies.add(tones);
        // The Islander holding it is the same child every time.
        const now = painted(world, 0);
        expect(now.length, where).toBeGreaterThan(0);
        if (islander) expect(now === islander, `${where} Islander`).toBe(true);
        islander = now;
        expect(world.rig(1) === null, where).toBe(mode === 'solo');
        world.dispose();
      }
      expect(bodies.size, `${level} ${mode}`).toBe(outfitIds.length);
    }
  });

  it('keeps the design when Helper widens the paddle, and changes only Seat 0 when another design is chosen', () => {
    const world = new BeachWorld(child, null, { designs: ['island'] });
    const bibi = paddleMesh(world, 1);
    for (const id of outfitIds) {
      world.update(frameOf(id, 'w1-1', 'solo', true));
      expect([world.paddleDesign(0), world.paddleDesign(1)]).toEqual([id, 'island']);
      expect(paddleMesh(world, 1)).toBe(bibi);
    }
    world.dispose();
  });

  it('shares one set of designs and emblem colours between the 3D paddle and the pictures', () => {
    expect(PADDLE_DESIGNS).toBe(look.PADDLE_DESIGNS);
    expect([BEACH_ACTORS.emblemTeal, BEACH_ACTORS.emblemCoral, BEACH_ACTORS.emblemRing]).toEqual([look.PADDLE_EMBLEM.teal, look.PADDLE_EMBLEM.coral, look.PADDLE_EMBLEM.ring]);
    expect(look.SEA_GLASS[0]).toBe(PADDLE_DESIGNS.explorer.accent);
    for (const colour of [...look.SEA_GLASS, ...Object.values(look.PADDLE_EMBLEM)]) expect(colour).toMatch(/^#[0-9A-F]{6}$/);
    for (const { id, name, ...colours } of Object.values(PADDLE_DESIGNS)) {
      for (const colour of Object.values(colours)) expect(colour, `${id} ${name}`).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(paddleDesignFor(undefined).id).toBe('island');
  });

  it('stays within 120 draw calls and 120,000 triangles with every design, two Islanders and every effect pool full', () => {
    const report: string[] = [];
    for (const id of outfitIds) {
      const world = new BeachWorld(child, partner, { designs: [id], atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      const balls = [0, 1].map(i => ({ x: 120 + i * 90, y: 260 + i * 60, spin: 1, trail: Array.from({ length: 8 }, (_, k) => ({ x: 120 + i * 90 - k * 4, y: 260 + i * 60 + k * 9 })) }));
      const effects = (Object.entries(world.effectPools) as [BeachEffectKind, { capacity: number }][]).flatMap(([kind, pool]) => Array.from({ length: pool.capacity }, (_, i) => ({ kind, x: 20 + (i * 37) % 320, y: 40 + (i * 53) % 520 })));
      world.update({ ...frameOf(id, 'endless', 'together', true), balls, effects, ring: { x: 180 }, reducedMotion: false });
      const full = world.measureFrameStats();
      world.update(frameOf(id, 'w1-1', 'together'));
      const plain = world.measureFrameStats();
      expect(full.drawCalls, id).toBeLessThanOrEqual(120);
      expect(full.triangles, id).toBeLessThanOrEqual(120_000);
      report.push(`${id}: ${full.drawCalls} draw calls and ${full.triangles} triangles at full load; ${plain.drawCalls} and ${plain.triangles} at the serve`);
      // Every geometry and material the world made is freed once.
      const owned = world.ownedResources();
      let freed = 0;
      const all = [...new Set([...owned.geometries, ...owned.materials])];
      for (const r of all) (r as { addEventListener: (type: 'dispose', f: () => void) => void }).addEventListener('dispose', () => { freed++; });
      world.dispose();
      expect(freed, `${id} freed`).toBe(all.length);
    }
    console.log(report.join('\n'));
  });
});
