/**
 * PP1.14 (every way to play) on the real 3D grove: Reduce Motion keeps exactly what the spec keeps (aiming, swoop
 * entries, breathing, dives and telegraphs, all drawn where the rules put them) and removes exactly what it
 * removes (cloud and canopy drift, any beetle wobble, sparkle bursts, confetti and the cheer's recoil bounce),
 * with a steady breeze-shield outline and a steady warm telegraph outline. And every Home sky and weather, in all
 * six worlds, every Endless ease between two of them and Number Grove, keeps the beetles, husks, shields and
 * numbers high-contrast: measured over every combination, with the floors printed.
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import { patrolLevel } from '../src/arcade/games/palm-patrol/patrol/levels';
import { patrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import { groveFrameOf } from '../src/arcade/games/palm-patrol/play/scene';
import type { GroveBurst, GroveSceneFrame } from '../src/arcade/games/palm-patrol/three/frame';
import { GroveWorld } from '../src/arcade/games/palm-patrol/three/GroveWorld';
import { GROVE_ACTORS, resolveGroveLook, type GroveWorldId } from '../src/arcade/games/palm-patrol/three/look';
import { GROVE_WORLDS, groveLookOf } from '../src/arcade/games/palm-patrol/three/worlds';
import { contrast, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { botRound } from './helpers/palm-drive';
import { visibleTones } from './helpers/palm-tones';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

type Batch = { mesh: InstancedMesh; count: number };
type Outlined = { lit: Batch; ink: Batch };
type Inside = {
  beetles: Outlined; armored: Outlined; cracked: Outlined; crownBeetles: Outlined; husks: Outlined; rims: Batch; drift: Batch; crowns: Batch;
  shields: Record<1 | 2 | 3, Outlined>; pieces: Record<string, Batch>; breeze: Mesh; breezeMat: MeshBasicMaterial;
  islander: { body: { position: { y: number } } };
};
const inside = (w: GroveWorld) => w as unknown as Inside;
const PHONE = { w: 390, h: 844, top: 47, bottom: 34 };

/** Every instance matrix of a batch, as numbers. */
function matrices(b: Batch): number[][] {
  const m = new Matrix4(), out: number[][] = [];
  for (let i = 0; i < b.mesh.count; i++) { b.mesh.getMatrixAt(i, m); out.push(m.toArray().map((v) => Math.round(v * 1e6) / 1e6)); }
  return out;
}

describe('Reduce Motion: what it keeps and what it removes, on the grove itself', () => {
  // A real W2-6 round, played by the bot until a beetle is telegraphing a dive while others hold the formation.
  const level = patrolLevel('w2-6')!;
  const bot = botRound(level, 0, false, { until: (s) => s.beetles.some((b) => b.mode === 'tele') && s.beetles.some((b) => b.mode === 'dive' || b.mode === 'tele') });
  // Netted beetles wear their dizzy stars (kept under Reduce Motion, as PP1.09 drew them), so they are left out here.
  const seen = patrolView(bot.state), view = { ...seen, beetles: seen.beetles.filter((b) => b.netted === null) };
  const bursts: GroveBurst[] = [
    { kind: 'hit', x: 120, y: 150, t: 0.1, seed: 1 }, { kind: 'ring', x: 200, y: 160, t: 0.1, seed: 2 },
    { kind: 'confetti', x: 180, y: 120, t: 0.3, seed: 3 }, { kind: 'catch-twin', x: 180, y: 500, t: 0.1, seed: 4 },
  ];
  const draw = (world: GroveWorld, rm: boolean, clock: number) => {
    const f: GroveSceneFrame = {
      ...groveFrameOf(view, { width: PHONE.w, height: PHONE.h, overlayTop: PHONE.top + 48, clock, reducedMotion: rm, cheer: { reason: 'wave-clear', t: clock - 1 }, launcher: 'island' }),
      bursts, breezeShield: true,
    };
    world.update(f);
    const w = inside(world);
    return {
      beetles: matrices(w.beetles.lit), rims: matrices(w.rims), drift: matrices(w.drift), crowns: matrices(w.crowns), husks: w.husks.lit.mesh.count,
      pieces: Object.values(w.pieces).reduce((n, b) => n + b.mesh.count, 0), breeze: w.breezeMat.opacity, bounce: w.islander.body.position.y, breezeShown: w.breeze.visible,
    };
  };

  it('keeps aiming, swoops, breathing, dives and the telegraph\'s step-up exactly where the rules put them', () => {
    expect(view.beetles.some((b) => b.telegraph !== null)).toBe(true);
    const world = new GroveWorld(defaultLook);
    const still = draw(world, true, 1.0), moving = draw(world, false, 1.0);
    // The beetles are drawn in the same places with and without Reduce Motion, telegraphing and diving ones included.
    expect(still.beetles.length).toBe(view.beetles.length);
    expect(still.beetles).toEqual(moving.beetles);
    // The telegraph's step-up is the rules' own loop up and out, so it is drawn the same way either way.
    const tele = bot.state.beetles.find((b) => b.mode === 'tele')!;
    expect(view.beetles.find((b) => b.id === tele.id)!.telegraph).not.toBeNull();
    world.dispose();
  });

  it('removes drift, canopy sway, wobble, bursts, confetti and the recoil bounce, and holds the outlines steady', () => {
    const world = new GroveWorld(defaultLook);
    const a = draw(world, true, 1.2), b = draw(world, true, 1.47);
    // Held still: shadows, canopy fronds and every beetle stay put as time passes under Reduce Motion.
    expect(b.drift).toEqual(a.drift);
    expect(b.crowns).toEqual(a.crowns);
    expect(b.beetles).toEqual(a.beetles);
    // A steady warm telegraph outline and a steady breeze-shield outline.
    expect(b.rims).toEqual(a.rims);
    expect(a.rims.length).toBeGreaterThan(0);
    expect([a.breezeShown, b.breezeShown]).toEqual([true, true]);
    expect(b.breeze).toBe(a.breeze);
    // No sparkle burst or confetti piece at all, and no cheer bounce.
    expect([a.pieces, b.pieces]).toEqual([0, 0]);
    expect([a.bounce, b.bounce]).toEqual([0, 0]);
    // With motion on, every one of those moves.
    const c = draw(world, false, 1.2), d = draw(world, false, 1.47);
    expect(d.drift).not.toEqual(c.drift);
    expect(d.crowns).not.toEqual(c.crowns);
    expect(d.rims).not.toEqual(c.rims);
    expect(d.breeze).not.toBe(c.breeze);
    expect(c.pieces).toBeGreaterThan(0);
    expect(Math.abs(c.bounce) + Math.abs(d.bounce)).toBeGreaterThan(0);
    // Beetles never wobble, motion or not: their drawn places come from the rules alone.
    expect(d.beetles).toEqual(c.beetles);
    world.dispose();
  });
});

describe('every Home sky and weather keeps beetles, husks, shields and numbers high-contrast', () => {
  it('in all six worlds, every Endless ease between two and Number Grove: measured over all', () => {
    const probe = new GroveWorld(defaultLook);
    const p = inside(probe);
    // Each figure's own visible tones, most visible first: its body fill is the first. The cracked armored beetle is
    // the armored one after its first hit, warm gold with dark cracks.
    const tonesOf = (o: Outlined) => visibleTones(o.lit.mesh.geometry).map((t) => t.rgb as Rgb);
    const figures: { name: string; tones: Rgb[]; fills: Rgb[] }[] = [
      ...([['beetle', p.beetles], ['armored beetle', p.armored], ['cracked armored beetle', p.cracked], ['Crown Beetle', p.crownBeetles], ['husk', p.husks]] as const)
        .map(([name, o]) => ({ name, tones: tonesOf(o), fills: tonesOf(o).slice(0, 1) })),
      // A leaf shield is all leaf: every tone it shows counts as its fill.
      ...([1, 2, 3] as const).map((wear) => ({ name: `leaf shield wear ${wear}`, tones: tonesOf(p.shields[wear]), fills: tonesOf(p.shields[wear]) })),
    ];
    const ink = rgb(`#${probe.materials.ink.color.getHexString()}`);
    probe.dispose();
    // The six worlds on their own, each ease Endless makes between one world and the next, and Number Grove's grove.
    type Case = { name: string; from: GroveWorldId; to: GroveWorldId; t: number };
    const cases: Case[] = [
      ...GROVE_WORLDS.map((w) => ({ name: w, from: w, to: w, t: 0 })),
      ...GROVE_WORLDS.map((w, i) => ({ name: `Endless ${w}→${GROVE_WORLDS[(i + 1) % GROVE_WORLDS.length]}`, from: w, to: GROVE_WORLDS[(i + 1) % GROVE_WORLDS.length], t: 0.5 })),
      { name: 'Number Grove', from: 'w1', to: 'w1', t: 0 },
    ];
    expect(GROVE_WORLDS).toHaveLength(6);
    const floors: Record<string, { c: number; at: string }> = {};
    const note = (kind: string, c: number, at: string) => { if (!floors[kind] || c < floors[kind].c) floors[kind] = { c: Math.round(c * 100) / 100, at }; };
    let combos = 0;
    for (const k of cases) {
      const world = k.name === 'Number Grove' ? new GroveWorld(defaultLook) : new GroveWorld(defaultLook, { world: k.from, worlds: [k.from, k.to] });
      for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
        const atmosphere: Atmosphere = { timeOfDay, weather };
        world.update({ islander: { x: 180 }, beetles: [], husks: [], powerUps: [], shields: [{ wear: 3 }, { wear: 3 }, { wear: 3 }], width: PHONE.w, height: PHONE.h,
          insets: { top: PHONE.top, bottom: PHONE.bottom }, clock: 1, reducedMotion: true, atmosphere, ...(k.name === 'Number Grove' ? {} : { scenery: { from: k.from, to: k.to, t: k.t } }) });
        combos++;
        const at = `${k.name} ${timeOfDay}/${weather}`;
        const from = resolveGroveLook(atmosphere, groveLookOf(k.from)).sky, to = resolveGroveLook(atmosphere, groveLookOf(k.to)).sky;
        const ease = (key: 'sand' | 'sandRipple') => { const a = rgb(from[key]), b = rgb(to[key]); return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k.t) as unknown as Rgb; };
        const light = lightOn(world.scene);
        const sand = lit(ease('sand'), light), ripple = lit(ease('sandRipple'), light);
        // The dry sand also carries wind ripples and the drifting cloud and leaf shadows, laid over the lit sand at
        // the sky's own strength, a ripple under a shadow too: a figure may stand on any of the four.
        const shade = from.driftShadow + (to.driftShadow - from.driftShadow) * k.t;
        const shadow = rgb('#24402E');
        const grounds: [string, Rgb][] = [['sand', sand], ['sand ripple', ripple], ['drift shadow', laid(shadow, sand, shade)], ['ripple under a drift shadow', laid(shadow, ripple, shade)]];
        const on = (colour: Rgb, lighting: Rgb | null) => (lighting ? lit(colour, lighting) : colour);
        const check = (kind: string, colour: Rgb, floor: number, lighting: Rgb | null = light) => {
          for (const [ground, under] of grounds) {
            const c = contrast(on(colour, lighting), under);
            note(kind, c, `${at} ${ground}`);
            expect(c, `${kind} on ${at} ${ground}`).toBeGreaterThanOrEqual(floor);
          }
        };
        for (const f of figures) {
          // On the plain sand every fill keeps 3:1 by itself, except the cracked armored beetle's warm gold, which
          // shows the hit it took and is told apart by its outline and dark cracks (checked below).
          for (const fill of f.fills) {
            const c = contrast(lit(fill, light), sand);
            note(`${f.name} fill on sand`, c, at);
            if (f.name !== 'cracked armored beetle') expect(c, `${f.name} on ${at} sand`).toBeGreaterThanOrEqual(3);
            for (const [ground, under] of grounds.slice(1)) note(`${f.name} fill on ripple or shadow`, contrast(lit(fill, light), under), `${at} ${ground}`);
          }
          // On every ground, ripples and shadows included, each figure still shows a tone of its own at 3:1 or
          // more (a dark binding, deep leaf, crack or shell), inside its ink outline, which is checked next.
          for (const [ground, under] of grounds) {
            const best = Math.max(...f.tones.map((t) => contrast(lit(t, light), under)));
            note(`${f.name} best own tone`, best, `${at} ${ground}`);
            expect(best, `${f.name} on ${at} ${ground}`).toBeGreaterThanOrEqual(3);
          }
        }
        check('ink outline', ink, 3, null);
        // Numbers: Number Grove's badges are drawn over the grove, not lit by it, so the rim is measured as drawn
        // against every ground, and the digits on the badge's cream disc.
        check('number badge rim', rgb(GROVE_ACTORS.badgeRim), 3, null);
        const digits = contrast(rgb(GROVE_ACTORS.badgeDigit), rgb(GROVE_ACTORS.badge));
        note('number badge digits', digits, at);
        expect(digits).toBeGreaterThanOrEqual(7);
        // The math prompt and "Try another": dark ink on their cream plates, laid over this sand.
        const plate = laid(rgb('#FFF8E8'), sand, 0.9);
        const prompt = contrast(rgb('#173D4A'), plate);
        note('math prompt on its plate', prompt, at);
        expect(prompt, `prompt on ${at}`).toBeGreaterThanOrEqual(7);
      }
      world.dispose();
    }
    expect(combos).toBe(cases.length * timesOfDay.length * weatherKinds.length);
    // The worked hint's dots and words sit on their own solid cream card, the same under every sky.
    for (const [kind, ink] of [['hint words', '#294D43'], ['first group dots', '#246858'], ['second group dots', '#99452F'], ['crossed-out dots', '#89796E']] as const) {
      const c = contrast(rgb(ink), rgb('#FFF5D8'));
      note(kind, c, 'every sky');
      expect(c, kind).toBeGreaterThanOrEqual(kind === 'hint words' ? 7 : 3);
    }
    console.log(`contrast floors over ${combos} world, sky and weather combinations:`, floors);
  });
});
