import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { accessories, defaultLook, hairColors, hairStyles, hats, outfits, shoes, skinTones, type IslanderLook } from '../src/islander/look';
import { buildRunner, kiteModel } from '../src/arcade/games/lagoon-run/three/runner';
import { islanderStyle } from '../src/arcade/kit3d/islander';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { KITES } from '../src/arcade/games/lagoon-run/kites';
import { outfitIds } from '../src/arcade/progress';
import { closetTitle } from '../src/arcade/presentation';
import { arcadeGames } from '../src/arcade/registry';
import { swipeReset, swipeStep, swipeTrack, SWIPE_START, SWIPE_TURN } from '../src/arcade/games/lagoon-run/three/laneSwipe';

// The rig reads garment rules from the SVG wardrobe module; no SVG is drawn here.
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

// Family feedback, Build 18: the runner must be the Islander the child built, not a stock character.
describe('Lagoon Run 3D runner wears the saved Islander', () => {
  const mats = createMaterials({ curved: true });
  it('takes skin, hair and outfit colours from the look', () => {
    const look: IslanderLook = { ...defaultLook, skinTone: 'cocoa', hairColor: 'pink', outfit: 'pirate', shoes: 'boots', shoeColor: 'lilac' };
    const style = islanderStyle(look);
    expect(style.skin).toBe(skinTones.cocoa);
    expect(style.hair).toBe(hairColors.pink);
    expect(style.shirt).toBe('#C4473F');
    expect(style.shoeStyle).toBe('boots');
    expect(style.shoe).toBe('#B5A1C9');
  });
  it('gives dresses a skirt and trousers long legs', () => {
    expect(islanderStyle({ ...defaultLook, outfit: 'sundress' }).skirt).not.toBeNull();
    expect(islanderStyle({ ...defaultLook, outfit: 'sundress' }).legs).toBe('bare');
    expect(islanderStyle({ ...defaultLook, outfit: 'hoodie' }).legs).toBe('long');
    expect(islanderStyle({ ...defaultLook, outfit: 'hoodie' }).sleeve).toBe('long');
    expect(islanderStyle({ ...defaultLook, outfit: 'mix', top: 'tank', bottom: 'skirt' }).skirt?.length).toBeGreaterThan(0);
  });
  it('builds a rig for every wardrobe choice', () => {
    const looks: IslanderLook[] = [
      ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle })),
      ...outfits.map(outfit => ({ ...defaultLook, outfit, ...(outfit === 'mix' ? { top: 'hoodie-top' as const, bottom: 'trousers' as const } : {}) })),
      ...hats.map(hat => ({ ...defaultLook, hat })),
      ...accessories.map(accessory => ({ ...defaultLook, accessory })),
      ...shoes.map(s => ({ ...defaultLook, shoes: s })),
    ];
    for (const look of looks) {
      const rig = buildRunner(look, 'island', mats);
      let meshes = 0;
      rig.root.traverse(o => { if ((o as { isMesh?: boolean }).isMesh) meshes++; });
      expect(meshes).toBeGreaterThan(10);
    }
  });
  it('carries a backpack only when the child chose one', () => {
    const count = (accessory: IslanderLook['accessory']) => {
      let n = 0;
      buildRunner({ ...defaultLook, accessory }, 'island', mats).spine.children.forEach(o => { const g = (o as { geometry?: { getAttribute(n: string): { count: number } } }).geometry; if (g) n += g.getAttribute('position').count; });
      return n;
    };
    expect(count('backpack')).toBeGreaterThan(count('none'));
  });
});

// Lagoon Run's star unlocks are kites, never a costume over the child's Islander.
describe('Lagoon Run kites', () => {
  it('has a distinct kite for every unlock', () => {
    for (const id of outfitIds) expect(KITES[id]).toBeDefined();
    expect(new Set(outfitIds.map(id => KITES[id].pattern)).size).toBe(outfitIds.length);
    for (const id of outfitIds) expect(kiteModel(KITES[id]).getAttribute('position').count).toBeGreaterThan(30);
  });
  it('dresses no stock hero: the closet is called Kites', () => {
    expect(closetTitle({ id: 'lagoon-run', hero: 'Your Islander, the lagoon runner' })).toBe('Kites');
    // Fruit Bat's closet has its own row at its step 2, as it ships: "Saddles", whatever the hero is called.
    expect(closetTitle({ id: 'fruit-bat-flight', hero: 'Poko the fruit bat' })).toBe('Saddles');
    // A game with no closet row of its own still gets the outfit closet, named for its hero.
    const crab = arcadeGames.find(g => g.id === 'crab-crossing')!;
    expect(crab.hero).toBe('Kiko the land crab');
    expect(closetTitle(crab)).toBe('Dress Kiko');
  });
});

// Family feedback, Build 18: a quick swipe went two lanes, skipping the middle one.
describe('Lagoon Run 3D swipe', () => {
  const stroke = (points: [number, number][]) => { const t = swipeTrack(); return points.map(([x, y]) => swipeStep(t, x, y)).filter(Boolean); };
  it('fires once the finger passes the start distance', () => {
    expect(stroke([[SWIPE_START - 1, 0]])).toEqual([]);
    expect(stroke([[SWIPE_START + 1, 0]])).toEqual(['right']);
  });
  it('moves one lane for a long, fast flick', () => {
    expect(stroke([[20, 1], [60, 3], [140, 6], [260, 9]])).toEqual(['right']);
    expect(stroke([[-25, -2], [-90, -4], [-200, -3], [-320, 2]])).toEqual(['left']);
  });
  it('ignores the small bounce at the end of a flick', () => {
    expect(stroke([[30, 0], [120, 0], [110, 2], [100, 0]])).toEqual(['right']);
  });
  it('still fires a clear turn in the same stroke', () => {
    expect(stroke([[30, 0], [80, 0], [82, -SWIPE_TURN - 4]])).toEqual(['right', 'jump']);
  });
  // Build 19: the reset reassigned the tracker inside a worklet, so a second right never fired.
  it('fires the same direction again on the next stroke', () => {
    const t = swipeTrack(), moves: unknown[] = [];
    for (const dir of [-1, 1, 1, -1, -1]) { swipeReset(t); for (const x of [25, 80, 160]) { const m = swipeStep(t, x * dir, 2); if (m) moves.push(m); } }
    expect(moves).toEqual(['left', 'right', 'right', 'left', 'left']);
  });
  it('resets one tracker in place rather than replacing it', () => {
    const board = readFileSync('src/arcade/games/lagoon-run/three/Board3D.tsx', 'utf8');
    expect(board).toMatch(/const track = swipeTrack\(\)/);
    expect(board).toMatch(/onBegin\(\(\) => swipeReset\(track\)\)/);
  });
  it('does not treat diagonal drift as a turn', () => {
    expect(stroke([[30, 0], [70, -30], [110, -60]])).toEqual(['right']);
  });
});
