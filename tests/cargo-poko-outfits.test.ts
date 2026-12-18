/**
 * CC1.10 (issue #256): in play, the 3D Poko on the dock wears the outfit chosen in the closet. The shared
 * screen passes the saved outfit to the board (tests/cargo-poko-pictures.test.tsx follows it there from a
 * real save); here the round's stage dresses Poko in it, the child's Islander is drawn from the child's look
 * alone, and every outfit stays within 120 draw calls and 120,000 triangles at the spec's maximum load.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Mesh, Object3D } from 'three';
import { outfitIds, type OutfitId } from '../src/arcade/progress';
import { CargoStage } from '../src/arcade/games/canoe-cargo/play/scene';
import { HarborWorld } from '../src/arcade/games/canoe-cargo/three';
import { DEVICES, frame, fullHold, heaviestKind, heaviestLook, maxLoad } from './helpers/cargo-harbor';
import { defaultLook, type IslanderLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));

const childLook: IslanderLook = { ...defaultLook, skinTone: 'cocoa', hairStyle: 'afro-puffs', hairColor: 'auburn', outfit: 'overalls', hat: 'flower-crown' };

describe("3D Poko's outfit", () => {
  it('is the one the round is given, and changing it never touches the Islander', () => {
    const triangles = new Map<string, number>();
    for (const outfit of outfitIds) {
      const stage = new CargoStage(childLook, outfit);
      expect(stage.world.outfit, outfit).toBe(outfit);
      stage.world.update(frame(DEVICES[1], { outfit }));
      triangles.set(outfit, stage.world.measureFrameStats().triangles);
      stage.dispose();
    }
    // Each outfit is its own model: a hat of its own changes what is drawn.
    expect(new Set(triangles.values()).size).toBeGreaterThan(1);
    // The same child in every outfit: the Islander's own parts are drawn the same however Poko is dressed.
    const islander = (outfit: OutfitId) => {
      const world = new HarborWorld(childLook, { outfit });
      world.update(frame(DEVICES[1], { outfit }));
      const parts: string[] = [];
      // The rig is the harbor's own; its meshes' shapes and colours are what the camera sees of the child.
      (world as unknown as { rig: { root: Object3D } }).rig.root.traverse(o => {
        const g = (o as Mesh).isMesh ? (o as Mesh).geometry : undefined;
        if (!g) return;
        const p = g.getAttribute('position'), c = g.getAttribute('color');
        let sum = 0;
        for (let i = 0; i < p.count; i++) sum += p.getX(i) + p.getY(i) * 3 + p.getZ(i) * 7 + (c ? c.getX(i) + c.getY(i) * 3 + c.getZ(i) * 7 : 0);
        parts.push(`${p.count}:${sum.toFixed(4)}`);
      });
      world.dispose();
      return parts.join('|');
    };
    const first = islander('island');
    expect(first.split('|').length).toBeGreaterThan(5);
    for (const outfit of outfitIds) expect(islander(outfit), outfit).toBe(first);
  });

  it('stays within 120 draw calls and 120,000 triangles at maximum load in every outfit, on every screen', () => {
    const look = heaviestLook(), kind = heaviestKind();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let worst = { drawCalls: 0, triangles: 0, at: '' };
    for (const outfit of outfitIds) {
      const world = new HarborWorld(look, { outfit });
      for (const d of DEVICES) for (const mode of ['normal', 'endless', 'number-voyage'] as const) for (const showButtons of [false, true]) {
        world.update(frame(d, { ...maxLoad(fullHold(kind), kind), mode, showButtons, outfit }));
        const st = world.measureFrameStats();
        expect(st.drawCalls, `${outfit} ${d.label} ${mode}`).toBeLessThanOrEqual(120);
        expect(st.triangles, `${outfit} ${d.label} ${mode}`).toBeLessThanOrEqual(120_000);
        if (st.triangles > worst.triangles) worst = { ...st, at: `${outfit} ${d.label} ${mode}${showButtons ? ' buttons' : ''}` };
        worst.drawCalls = Math.max(worst.drawCalls, st.drawCalls);
      }
      world.dispose();
    }
    warn.mockRestore();
    console.log(`Poko's outfits at maximum load: ${worst.drawCalls} draw calls, ${worst.triangles} triangles at ${worst.at}`);
  });
});
