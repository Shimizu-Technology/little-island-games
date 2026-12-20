import { describe, expect, it, vi } from 'vitest';
import type { BufferGeometry, Mesh } from 'three';
import { createRun, placeSection, runFrame, runTransition, shellGoal, validRun, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import { buildSection, TEMPLATES } from '../src/arcade/games/lagoon-run/track/course';
import { runLevel, runLevels } from '../src/arcade/games/scrolling/content';
import { LagoonWorld } from '../src/arcade/games/lagoon-run/three/LagoonWorld';
import { defaultLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DT = 1 / 60;

// Independent review of PR #161 (Neon, 17 Dec 2026).
describe('Lagoon Run review fixes', () => {
  it('the three-star card names the shell count the engine requires', () => {
    for (const level of runLevels.filter(l => l.world !== 'learn')) {
      const shown = Number(level.goals[2].match(/collect (\d+) shells/)?.[1]);
      expect(shown, level.id).toBe(shellGoal(level));
    }
  });

  it('a second side bump is absorbed by the Turtle Shield and ends the wobble', () => {
    const bump = (shield: boolean) => {
      let s: RunState = { ...createRun(runLevel('w1-2'), 3), learned: 7 };
      s = runFrame(s, [], DT);
      const at = s.distance + .3;
      s = { ...s, wobble: 3, shield, sections: [{ id: 999, template: 'test', start: at - 1, length: 10, obstacles: [{ id: 1, kind: 'stack', lane: 2, at, length: 4, speed: 0, cars: 0, look: 0 }], shells: [], pickups: [] }] };
      s = runTransition(s, { type: 'right' });
      for (let i = 0; i < 20; i++) s = runFrame(s, [], DT);
      return s;
    };
    const shielded = bump(true), bare = bump(false);
    expect(shielded.lives.hearts).toBe(shielded.lives.maxHearts);
    expect(shielded.shield).toBe(false);
    expect(shielded.wobble).toBe(0);
    expect(bare.lives.hearts).toBe(bare.lives.maxHearts - 1);
    expect(bare.wobble).toBe(0);
  });

  it('a crash slowdown does not move oncoming trams', () => {
    const s = createRun(runLevel('w3-4'), 5);
    const template = TEMPLATES.findIndex((_, i) => buildSection(i, false, 0, 1, 0).obstacles.some(o => o.speed > 0));
    expect(template).toBeGreaterThanOrEqual(0);
    const section = buildSection(template, false, s.distance + 150, 1, 0);
    expect(section.obstacles.some(o => o.speed > 0)).toBe(true);
    const slowed: RunState = { ...s, crash: .5, slow: .75 };
    expect(placeSection(slowed, section)).not.toEqual(section);
    expect(placeSection(slowed, section)).toEqual(placeSection(s, section));
  });

  it('validRun accepts real runs and rejects states that would crash the engine', () => {
    for (const id of ['w1-1', 'w2-5', 'w6-8']) {
      let s = createRun(runLevel(id as never), 11);
      const moves: Parameters<typeof runTransition>[1][] = [{ type: 'left' }, { type: 'jump' }, { type: 'right' }, { type: 'duck' }, { type: 'right' }];
      for (let f = 0; f < 60 * 40 && s.status === 'playing'; f++) {
        s = runFrame(s, f % 45 === 0 ? [moves[(f / 45) % moves.length]] : [], DT);
        if (f % 120 === 0) expect(validRun(s), `${id} @${f}`).toBe(true);
      }
    }
    const s = createRun(runLevel('w1-2'), 2);
    expect(validRun(s)).toBe(true);
    expect(validRun({ ...s, laneSeconds: 0 })).toBe(false);
    expect(validRun({ ...s, taken: 'x' })).toBe(false);
    expect(validRun({ ...s, cue: 'boom' })).toBe(false);
    expect(validRun({ ...s, sections: [{ ...s.sections[0], length: 0 }] })).toBe(false);
    // Every level, learning included, starts valid (round 2: learning runs were rejected).
    for (const level of runLevels) expect(validRun(createRun(level, 3)), level.id).toBe(true);
    expect(validRun(createRun('endless', 3))).toBe(true);
    const learn = createRun(runLevels.find(l => l.world === 'learn')!, 2);
    expect(validRun(learn)).toBe(true);
    expect(validRun({ ...learn, status: 'stumbled' })).toBe(false);
    expect(validRun({ ...learn, gates: [{ ...learn.gates[0], fact: { bad: true } }] })).toBe(false);
  });

  it('LagoonWorld frees every geometry it built', () => {
    const world = new LagoonWorld('w1', 'island', defaultLook);
    let s = createRun(runLevel('w1-2'), 4);
    for (let f = 0; f < 60; f++) { s = runFrame(s, [], DT); world.update(s, DT, .46, false); }
    const geometries = new Set<BufferGeometry>();
    world.scene.traverse(o => { const m = o as Mesh; if (m.isMesh) geometries.add(m.geometry); });
    const freed = new Set<BufferGeometry>();
    for (const g of geometries) g.addEventListener('dispose', () => freed.add(g));
    world.dispose();
    expect(geometries.size).toBeGreaterThan(20);
    expect(freed.size).toBe(geometries.size);
  });

  it('a hit shakes the camera once, even when a later cue replaces the crash cue', () => {
    const world = new LagoonWorld('w1', 'island', defaultLook) as unknown as { update: LagoonWorld['update']; cam: { shake: number } };
    const s = { ...createRun(runLevel('w1-2'), 4), bumps: 0 };
    world.update(s, DT, .46, false);
    // Round 2: a shell picked up in a later substep of the same frame overwrote the 'crash' cue.
    world.update({ ...s, bumps: 1, cue: 'shell' }, DT, .46, false);
    expect(world.cam.shake).toBeGreaterThan(0);
    for (let f = 0; f < 40; f++) world.update({ ...s, bumps: 1, cue: 'crash' }, DT, .46, false);
    expect(world.cam.shake).toBe(0);
  });
});
