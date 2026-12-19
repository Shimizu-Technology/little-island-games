/**
 * p1.03: Rail Parade's 3D board joined to the app, below React: the touch and key layers, the round
 * controller (input on the next frame, Pause, "Tap to go", the count, Helper, the ending's beat),
 * the stage that joins the engine to the garden, and the words around the round. Driven the way a
 * player drives them: touches, keys and time in; what the engine, the HUD and the scene show out.
 */
import { describe, expect, it, vi } from 'vitest';
import { BufferGeometry, InstancedMesh, Material, type Mesh, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import { proveLevelRun } from '../src/arcade/games/rail-parade/parade/prove';
import { replay } from '../src/arcade/games/rail-parade/parade/bot';
import { paradeIn, paradeView, validParade, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { paradeLevel, paradeLevels, paradeServedSeed, type ParadeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { COUNT_MS } from '../src/arcade/games/rail-parade/parade/tuning';
import { RailGarden } from '../src/arcade/games/rail-parade/three/GardenWorld';
import type { RailGardenFrame, RailSquare } from '../src/arcade/games/rail-parade/three/frame';
import { ParadeRun, type ParadeEnding } from '../src/arcade/games/rail-parade/play/controller';
import { SwipeGesture, swipeDirection, SWIPE_PX } from '../src/arcade/games/rail-parade/play/gesture';
import { paradeKey } from '../src/arcade/games/rail-parade/play/keys';
import type { ParadeHud } from '../src/arcade/games/rail-parade/play/hud';
import { describeTally, emptyTally, FrameClock, showFrameMeter, SLOW_MS, tallyFrame } from '../src/arcade/games/rail-parade/play/meter';
import { NEST_BEAT, paradeSounds, type ParadeSound } from '../src/arcade/games/rail-parade/play/reactions';
import { ParadeStage } from '../src/arcade/games/rail-parade/play/scene';
import { paradeDetail, paradeGoal, paradeTerminal } from '../src/arcade/games/rail-parade/play/words';
import { validTerminalResult } from '../src/arcade/terminal';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W1 = paradeLevel('w1-1')!;

function round(level: ParadeLevel | 'endless' = W1, helper = false, entropy = 0) {
  const run = new ParadeRun(level, paradeServedSeed(level, entropy), helper);
  const huds: ParadeHud[] = [], cues: ParadeSound[] = [], ends: ParadeEnding[] = [];
  let done = 0;
  const configure = (active: boolean, help = run.helper) =>
    run.configure({ active, helper: help, onHud: (h) => huds.push(h), onSound: (c) => cues.push(c), onEnd: (e) => ends.push(e), onDone: () => done++ });
  configure(true, helper);
  return { run, huds, cues, ends, configure, done: () => done };
}
const frames = (run: ParadeRun, seconds: number, dt = FRAME) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) run.step(dt);
};
/** A swipe by finger 1 from the middle of the screen. */
function swipe(run: ParadeRun, dx: number, dy: number) {
  run.touchDown(1, 200, 400);
  run.touchMove(1, 200 + dx, 400 + dy);
  run.touchUp(1);
}
/** Steer straight into the fence and wait out the bump: one heart. */
function bump(run: ParadeRun) {
  const hits = run.state.lives.hit;
  for (const d of ['up', 'left', 'right', 'down'] as const) {
    run.turn(d);
    run.step(FRAME);
    if (run.state.phase !== 'wait') break;
  }
  for (let i = 0; i < 60 * 10 && run.state.lives.hit === hits; i++) run.step(FRAME);
  expect(run.state.lives.hit).toBe(hits + 1);
  // The bonk plays, then the line regroups and waits for a swipe.
  for (let i = 0; i < 60 * 2 && run.state.phase === 'bonk'; i++) run.step(FRAME);
}
/** A served W1 round the bot clears, set just after its last swipe, so frames take it on to the nest. */
function nearNest(helper = false) {
  const seed = paradeServedSeed(W1, 0), proof = proveLevelRun(W1, seed, helper);
  expect(proof.ok, proof.reason).toBe(true);
  const r = round(W1, helper);
  r.run.state = replay(paradeIn(W1, W1.id), r.run.state, proof.inputs);
  expect(r.run.state.phase).toBe('step');
  return r;
}

describe('the touch layer', () => {
  it('turns once the finger has moved 18 points one way, before it lifts', () => {
    expect(swipeDirection(SWIPE_PX - 1, 0)).toBeNull();
    expect(swipeDirection(SWIPE_PX, 3)).toBe('right');
    expect(swipeDirection(-SWIPE_PX, 0)).toBe('left');
    expect(swipeDirection(2, -SWIPE_PX)).toBe('up');
    expect(swipeDirection(0, SWIPE_PX)).toBe('down');
    const g = new SwipeGesture();
    expect(g.start(1, 0, 0)).toBe(true);
    expect(g.move(1, 0, -10)).toBeNull();
    expect(g.move(1, 0, -SWIPE_PX)).toBe('up');
    // A finger that keeps going turns again from where it last turned: a quick hook queues two turns.
    expect(g.move(1, 5, -SWIPE_PX - 10)).toBeNull();
    expect(g.move(1, SWIPE_PX + 1, -SWIPE_PX)).toBe('right');
    // Carrying on the same way is not a new turn.
    expect(g.move(1, 2 * SWIPE_PX + 2, -SWIPE_PX)).toBeNull();
    expect(g.end(1)).toBeNull();
  });

  it('reads a lift with no swipe as a tap, and follows only the first finger', () => {
    const g = new SwipeGesture();
    g.start(1, 10, 10);
    expect(g.start(2, 50, 50)).toBe(false);
    expect(g.move(2, 50, 0)).toBeNull();
    expect(g.end(2)).toBeNull();
    expect(g.end(1)).toBe('tap');
    g.start(3, 0, 0);
    g.cancel(3);
    expect(g.end(3)).toBeNull();
  });
});

describe('keys on the web', () => {
  it('turns with the arrows and WASD, and goes with Space or Enter, leaving fields and buttons their own keys', () => {
    for (const [code, direction] of [['ArrowUp', 'up'], ['KeyW', 'up'], ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowDown', 'down'], ['KeyS', 'down'], ['ArrowRight', 'right'], ['KeyD', 'right']] as const)
      expect(paradeKey(code, null)).toEqual({ kind: 'turn', direction });
    expect(paradeKey('Space', null)).toEqual({ kind: 'go' });
    expect(paradeKey('Enter', null)).toEqual({ kind: 'go' });
    expect(paradeKey('KeyQ', null)).toBeNull();
    const field = { closest: (sel: string) => (sel.includes('input') ? {} : null) };
    const button = { closest: (sel: string) => (sel.includes('button') ? {} : null) };
    expect(paradeKey('ArrowUp', field)).toBeNull();
    expect(paradeKey('ArrowUp', button)).toEqual({ kind: 'turn', direction: 'up' });
    expect(paradeKey('Space', button)).toBeNull();
  });
});

describe('the round', () => {
  it('waits for the first swipe, then turns on the very next frame', () => {
    const { run, cues } = round();
    frames(run, 2);
    expect(run.state.phase).toBe('wait');
    // A lift with no swipe starts nothing.
    run.touchDown(1, 100, 100);
    run.touchUp(1);
    run.step(FRAME);
    expect(run.state.phase).toBe('wait');
    swipe(run, 0, -SWIPE_PX);
    expect(run.state.phase).toBe('wait');
    run.step(FRAME);
    expect(run.state.phase).toBe('step');
    expect(run.state.direction).toBe('up');
    expect(cues).toContain('go');
    // A second swipe, mid-step, turns at the next square.
    swipe(run, SWIPE_PX, 0);
    run.step(FRAME);
    expect(run.state.queue).toEqual(['right']);
  });

  it('takes nothing while inactive', () => {
    const { run, configure } = round();
    configure(false);
    run.turn('up');
    swipe(run, 0, -SWIPE_PX);
    configure(true);
    run.step(FRAME);
    expect(run.state.phase).toBe('wait');
  });

  it('keeps an idle wait waiting through Pause, with no "Tap to go" and no count', () => {
    const { run, configure, huds } = round();
    frames(run, 0.5);
    const before = run.state;
    configure(false);
    expect(run.state).toBe(before);
    configure(true);
    expect(run.currentHud.hold).toBeNull();
    expect(huds.every((h) => h.hold === null)).toBe(true);
    run.turn('up');
    run.step(FRAME);
    expect(run.state.phase).toBe('step');
  });

  it('freezes a moving parade on Pause; "Tap to go", then 3, 2, 1 with the heading, then on from the same spot', () => {
    const { run, configure } = round();
    run.turn('up');
    frames(run, 0.4);
    expect(run.state.phase).toBe('step');
    configure(false);
    expect(run.state.hold).toEqual({ stage: 'held', left: 0, pending: null });
    const frozen = paradeView(run.state);
    // Paused frames pass 0: nothing changes at all.
    for (let i = 0; i < 30; i++) run.step(0);
    expect(paradeView(run.state)).toEqual(frozen);
    expect(frozen.next).not.toBeNull();
    expect(frozen.progress).toBeGreaterThan(0);
    configure(true);
    expect(run.currentHud.hold).toBe('held');
    // Time passes on the "Tap to go" card without moving anything.
    frames(run, 1);
    expect(paradeView(run.state)).toEqual(frozen);
    // A tap starts the count.
    run.touchDown(1, 50, 50);
    run.touchUp(1);
    run.step(FRAME);
    expect(run.currentHud).toMatchObject({ hold: 'count', count: 3, heading: 'up' });
    frames(run, 0.55);
    expect(run.currentHud.count).toBe(2);
    // Only the last swipe during the count is kept, and the arrow shows it.
    run.turn('left');
    run.step(FRAME);
    run.turn('right');
    run.step(FRAME);
    expect(run.currentHud.heading).toBe('right');
    expect(paradeView(run.state)).toEqual(frozen);
    for (let i = 0; i < (COUNT_MS / 1000) * 60 + 2 && run.state.hold; i++) run.step(FRAME);
    // The count is over: the parade goes on from where it stood, with the child's choice as its next turn.
    expect(run.state.hold).toBeNull();
    expect(run.currentHud.hold).toBeNull();
    expect(run.state.queue).toEqual(['right']);
    expect(run.state.body[0]).toEqual(frozen.body[0]);
    expect(run.state.move!.elapsed).toBeLessThan(frozen.progress * run.state.move!.ms + 20);
  });

  it('holds a moving parade when the screen turns, as Pause does', () => {
    const { run } = round();
    run.turn('up');
    frames(run, 0.3);
    run.hold();
    expect(run.state.hold?.stage).toBe('held');
    expect(run.currentHud.hold).toBe('held');
    // A swipe on "Tap to go" is the tap: it starts the count and does not turn.
    run.turn('left');
    run.step(FRAME);
    expect(run.state.hold?.stage).toBe('count');
    expect(run.state.hold?.pending).toBeNull();
  });

  it('lets go of a finger held through a turn of the screen: lifting it is not the tap on "Tap to go"', () => {
    const { run } = round();
    run.turn('up');
    frames(run, 0.3);
    // A finger is down, and a turn waits for the next frame, when the screen turns.
    run.touchDown(1, 200, 400);
    run.turn('left');
    run.hold();
    expect(run.state.hold?.stage).toBe('held');
    run.touchUp(1);
    run.step(FRAME);
    expect(run.state.hold).toEqual({ stage: 'held', left: 0, pending: null });
    // Drifting the same finger across the swipe distance is not a swipe either.
    run.touchMove(1, 200 - SWIPE_PX * 2, 400);
    run.touchUp(1);
    frames(run, 0.5);
    expect(run.state.hold?.stage).toBe('held');
    // A fresh tap still starts the count.
    run.touchDown(2, 50, 50);
    run.touchUp(2);
    run.step(FRAME);
    expect(run.state.hold?.stage).toBe('count');
  });

  it('ends at once when Helper goes off on the Pause sheet after three hits, with no beat', () => {
    const { run, configure, ends, done } = round(W1, true);
    for (let i = 0; i < 3; i++) bump(run);
    expect(run.state.lives).toMatchObject({ hit: 3, hearts: 2, maxHearts: 5 });
    configure(false, true);
    expect(ends).toHaveLength(0);
    configure(false, false);
    expect(ends).toHaveLength(1);
    expect(ends[0].result).toMatchObject({ end: 'helper', helped: true, cleared: false, outcome: 'game-over' });
    // No frame is needed: closing Pause shows the result.
    expect(done()).toBe(1);
    expect(run.state.hold).toBeNull();
  });

  it('plays the out-of-hearts bonk in the engine and shows the result on the frame it ends', () => {
    const { run, ends, done } = round();
    for (let i = 0; i < 2; i++) bump(run);
    run.turn('up');
    run.step(FRAME);
    for (let i = 0; i < 60 * 10 && !ends.length; i++) run.step(FRAME);
    expect(ends[0].result).toMatchObject({ end: 'hearts', helped: false, stars: 0 });
    expect(ends[0].bumps).toBe(3);
    expect(done()).toBe(1);
  });

  it('plays the nest\'s warm moment on playing frames only, through Pause and back', () => {
    const { run, configure, ends, done } = nearNest();
    for (let i = 0; i < 60 * 20 && !ends.length; i++) run.step(FRAME);
    expect(ends).toHaveLength(1);
    expect(ends[0].result).toMatchObject({ end: 'nest', cleared: true, stars: 3, helped: false });
    expect(done()).toBe(0);
    frames(run, NEST_BEAT / 2);
    configure(false);
    for (let i = 0; i < 100; i++) run.step(0);
    expect(done()).toBe(0);
    configure(true);
    frames(run, NEST_BEAT / 2 + FRAME);
    expect(done()).toBe(1);
    frames(run, 1);
    expect(done()).toBe(1);
    expect(ends).toHaveLength(1);
  });

  it('reports helped from the engine: Helper on is helped at three stars, a bumpy clear without it is not', () => {
    const helped = nearNest(true);
    for (let i = 0; i < 60 * 30 && !helped.ends.length; i++) helped.run.step(FRAME);
    expect(helped.ends[0].result).toMatchObject({ cleared: true, stars: 3, helped: true });
    // Helper switched off again before the end still counts.
    const off = nearNest(true);
    off.configure(true, false);
    for (let i = 0; i < 60 * 30 && !off.ends.length; i++) off.run.step(FRAME);
    expect(off.ends[0].result).toMatchObject({ cleared: true, helped: true });
  });

  it('ends Endless with Finish, keeping the score, with no beat', () => {
    const { run, ends, done } = round('endless');
    run.finish();
    run.step(FRAME);
    expect(ends[0].result).toMatchObject({ outcome: 'stopped', end: 'finish', score: 0, stars: 0 });
    expect(done()).toBe(1);
    // Finish only belongs to Endless.
    const level = round();
    level.run.finish();
    level.run.step(FRAME);
    expect(level.ends).toHaveLength(0);
  });

  it('chirps for a chick gathered on a square where the parade turns at once', () => {
    // World 1's first mango sits three squares straight ahead; a turn queued for that square
    // decides the next step on the same tick the chick joins.
    const { run, cues } = round();
    run.turn('right');
    run.step(FRAME);
    expect(run.state.phase).toBe('step');
    for (let i = 0; i < 60 * 10 && run.state.collected === 0; i++) {
      if (run.state.body[0].col === 6 && !run.state.queue.length) run.turn('up');
      run.step(FRAME);
    }
    expect(run.state.collected).toBe(1);
    // The engine's last word on that tick was the turn, yet the chirp still played. The turn's swoosh
    // came earlier, when the swipe was taken (#382), and is not played again at the square.
    expect(run.state.cue).toBe('turn');
    expect(cues.slice(-2)).toEqual(['turn', 'mango']);
    expect(cues.filter((c) => c === 'turn')).toHaveLength(1);
  });

  it('keeps every state it makes valid, and plays the garden\'s own sounds for its cues', () => {
    const { run, cues } = round(W1, true);
    bump(run);
    run.turn('right');
    frames(run, 3);
    expect(validParade(run.state)).toBe(true);
    expect(cues).toEqual(expect.arrayContaining(['go', 'grace', 'bump', 'regroup']));
    expect(paradeSounds('mango', 'up')).toEqual([{ key: 'rail-mango', haptic: true }, { key: 'rail-chick', haptic: false }]);
    expect(paradeSounds('nest', 'up')).toEqual([{ key: 'rail-cozy', haptic: true }]);
    expect(paradeSounds('bump', 'up')).toEqual([{ key: 'rail-bonk', haptic: true }]);
    expect(paradeSounds('turn', 'left')).toEqual([{ key: 'rail-swoosh-left', haptic: true }]);
    expect(paradeSounds('hold', 'up')).toEqual([]);
  });
});

describe('the HUD', () => {
  it('shows chicks to the nest in a level and an open count in Endless, hearts and score', () => {
    expect(round().run.currentHud).toMatchObject({ collected: 0, target: 6, score: 0, hearts: 3, max: 3, waiting: true, hold: null, over: false });
    expect(round(W1, true).run.currentHud).toMatchObject({ hearts: 5, max: 5 });
    expect(round('endless').run.currentHud).toMatchObject({ target: null, hearts: 3 });
    const { run, huds } = round();
    bump(run);
    expect(huds.at(-1)).toMatchObject({ hearts: 2, waiting: true });
  });

  it('stays quiet on plain steps: React hears nothing while the parade only walks on', () => {
    const { run, huds } = round();
    run.turn('down');
    run.step(FRAME);
    const shown = (s: ParadeState) => [s.collected, s.score, s.lives.hearts, s.lives.maxHearts, s.phase === 'wait', s.hold?.stage ?? null, s.phase === 'over'].join();
    let squares = 0;
    for (let i = 0; i < 60 * 3 && run.state.phase === 'step'; i++) {
      const before = shown(run.state), heard = huds.length, head = run.state.body[0];
      run.step(FRAME);
      if (run.state.body[0] !== head) squares++;
      if (shown(run.state) === before) expect(huds.length, `frame ${i}`).toBe(heard);
    }
    // The parade walked on, square by square, with no new HUD.
    expect(squares).toBeGreaterThanOrEqual(2);
  });
});

describe('the frame meter', () => {
  it('counts playing frames only, and calls a frame slower than 33 ms slow', () => {
    const t = emptyTally(), clock = new FrameClock();
    clock.frame(0, true, t);
    clock.frame(16, true, t);
    clock.frame(56, true, t);
    clock.frame(72, false, t);
    clock.frame(5000, true, t);
    clock.frame(5016, true, t);
    expect(t).toEqual({ frames: 3, slow: 1, ms: 72 });
    expect(SLOW_MS).toBe(33);
    expect(tallyFrame(emptyTally(), 2000)).toEqual(emptyTally());
    expect(describeTally({ frames: 100, slow: 1, ms: 59600 }).text).toBe('1 min 0 s measured · 1.0% of frames slower than 33 ms (JS timing)');
    expect(showFrameMeter({ extra: { lagoonMeasurement: true } })).toBe(true);
    expect(showFrameMeter({ extra: {} })).toBe(false);
  });
});

describe('cards and words', () => {
  it('promises no snake in World 1\'s first four levels, and gives the new names', () => {
    for (const l of paradeLevels) {
      expect(paradeGoal(l), l.id).toMatch(l.world === 'w1' && l.index <= 4 ? /^Lead the chicks home\. Swipe to turn\.$/ : /tree snake/);
      expect([l.name, ...l.goals].join(' '), l.id).not.toMatch(/Mama|steps?\b|snake/i);
      expect(l.rulesVersion).toBe(3);
    }
    expect(paradeLevel('w1-3')!.name).toBe('Follow the leader');
    expect(paradeGoal('endless')).toMatch(/tree snake/);
  });

  it('writes the result line as chicks gathered and bumps, and saves only the shared fields', () => {
    expect(paradeDetail(1, 0)).toBe('1 chick gathered · 0 bumps');
    expect(paradeDetail(7, 1)).toBe('7 chicks gathered · 1 bump');
    const { run, ends } = round('endless');
    run.finish();
    run.step(FRAME);
    const r = paradeTerminal(ends[0].result, ends[0].collected, ends[0].bumps);
    expect(Object.keys(r).sort()).toEqual(['cleared', 'detail', 'facts', 'helped', 'outcome', 'score', 'stars']);
    expect(validTerminalResult(r)).toBe(true);
    expect(validTerminalResult(ends[0].result)).toBe(false);
  });
});

// ——— The stage: the engine joined to the garden ———

const meshes = (root: Object3D) => {
  const out: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); });
  return out;
};
const update = (stage: ParadeStage, s: ParadeState, dt = FRAME) => stage.update(s, dt, 390, 844, false);

describe('the stage', () => {
  it('wears Garden Parade\'s scenery in World 1 and in Endless', () => {
    for (const level of [W1, 'endless' as const]) {
      const stage = new ParadeStage({ world: level === 'endless' ? 'w1' : level.world, look: defaultLook, outfit: 'sunhat' });
      expect(stage.garden.look.id).toBe('w1');
      stage.dispose();
    }
  });

  it('draws the frozen pose while paused: nothing in the garden moves on a paused frame', () => {
    const { run, configure } = round();
    const stage = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'island' });
    run.turn('up');
    for (let i = 0; i < 20; i++) { run.step(FRAME); update(stage, run.state); }
    // Swiped mid-step: the Islander is turning when Pause comes.
    run.turn('right');
    for (let i = 0; i < 60 && run.state.direction !== 'right'; i++) { run.step(FRAME); update(stage, run.state); }
    run.step(FRAME); update(stage, run.state);
    configure(false);
    const root = stage.garden.islander.root, rilla = stage.garden.rilla;
    update(stage, run.state, 0);
    const at = { x: root.position.x, z: root.position.z, yaw: root.rotation.y, rx: rilla.position.x, rz: rilla.position.z };
    for (let i = 0; i < 30; i++) { run.step(0); update(stage, run.state, 0); }
    expect({ x: root.position.x, z: root.position.z, yaw: root.rotation.y, rx: rilla.position.x, rz: rilla.position.z }).toEqual(at);
    stage.dispose();
  });

  it('keeps the garden still on "Tap to go" and through the count, though those frames run', () => {
    const level = paradeLevel('w1-5')!;
    const { run } = round(level);
    const stage = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'island' });
    run.turn('up');
    for (let i = 0; i < 20; i++) { run.step(FRAME); update(stage, run.state); }
    // Swiped mid-step: the Islander is still easing round when the screen turns.
    run.turn('right');
    for (let i = 0; i < 60 && run.state.direction !== 'right'; i++) { run.step(FRAME); update(stage, run.state); }
    run.step(FRAME); update(stage, run.state);
    run.hold();
    const g = stage.garden as unknown as { snakeHead: Object3D; mango: Object3D };
    const root = stage.garden.islander.root;
    const pose = () => ({
      x: root.position.x, z: root.position.z, yaw: root.rotation.y,
      snake: [g.snakeHead.position.x, g.snakeHead.position.z, g.snakeHead.rotation.y],
      mango: [g.mango.position.x, g.mango.position.y, g.mango.position.z, g.mango.rotation.y],
    });
    update(stage, run.state);
    expect(g.snakeHead.visible).toBe(true);
    expect(g.mango.visible).toBe(true);
    const at = pose();
    // "Tap to go": live frames, a still garden.
    for (let i = 0; i < 30; i++) { run.step(FRAME); update(stage, run.state); }
    expect(run.state.hold?.stage).toBe('held');
    expect(pose()).toEqual(at);
    // The count: live frames, a still garden, until it ends.
    run.go();
    for (let i = 0; i < 60 * 3 && run.state.hold; i++) {
      run.step(FRAME);
      if (run.state.hold) { update(stage, run.state); expect(pose(), `count frame ${i}`).toEqual(at); }
    }
    expect(run.state.hold).toBeNull();
    // Play again: the garden moves on.
    for (let i = 0; i < 10; i++) { run.step(FRAME); update(stage, run.state); }
    expect(pose()).not.toEqual(at);
    stage.dispose();
  });

  it('starts the walk afresh on a regroup, even one right next to where the bump was', () => {
    const { run } = round();
    const stage = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'island' });
    const restart = vi.spyOn(stage.garden, 'restart');
    // Down to the bottom row and into the fence, beside the square the line regroups on.
    run.turn('down');
    for (let i = 0; i < 60 * 10 && run.state.phase !== 'bonk'; i++) { run.step(FRAME); update(stage, run.state); }
    expect(run.state.phase).toBe('bonk');
    const bumped = run.state.body[0];
    expect(restart).not.toHaveBeenCalled();
    for (let i = 0; i < 60 * 3 && run.state.phase === 'bonk'; i++) { run.step(FRAME); update(stage, run.state); }
    expect(run.state.cue).toBe('regroup');
    const regrouped = run.state.body[0];
    // One square apart: a jump the head alone cannot tell from a step.
    expect(Math.abs(bumped.col - regrouped.col) + Math.abs(bumped.row - regrouped.row)).toBeLessThanOrEqual(1);
    expect(restart).toHaveBeenCalledTimes(1);
    // Once only: the next frames are play as usual.
    for (let i = 0; i < 10; i++) { run.step(FRAME); update(stage, run.state); }
    expect(restart).toHaveBeenCalledTimes(1);
    stage.dispose();
  });

  it('starts the walk afresh on a Clever Chicks unfold, even one whose Islander lands right next to where it stood', () => {
    const e = paradeIn(paradeLevel('learn-3')!, 'learn-3');
    const s0 = e.create(7);
    const stage = new ParadeStage({ world: 'learn', look: defaultLook, outfit: 'island' });
    const restart = vi.spyOn(stage.garden, 'restart');
    // Coiled with the Islander on (4, 6); the unfold lays the same five along row 7, Islander on (4, 7):
    // one square away and no shorter, so only the unfold's own cue can tell it from a step.
    const coiled: ParadeState = { ...s0, body: [{ col: 4, row: 6 }, { col: 3, row: 6 }, { col: 3, row: 5 }, { col: 4, row: 5 }, { col: 5, row: 5 }], cue: 'turn', event: s0.event + 1 };
    update(stage, coiled);
    update(stage, coiled);
    expect(restart).not.toHaveBeenCalled();
    const straight: ParadeState = { ...coiled, body: [0, 1, 2, 3, 4].map((i) => ({ col: 4 - i, row: 7 })), direction: 'right', cue: 'unfold', event: coiled.event + 1 };
    update(stage, straight);
    expect(restart).toHaveBeenCalledTimes(1);
    update(stage, straight);
    expect(restart).toHaveBeenCalledTimes(1);
    stage.dispose();
  });

  it('stays within 120 draw calls and 120,000 triangles while playing', () => {
    for (const level of [paradeLevel('w1-8')!, 'endless' as const]) {
      const { run } = round(level);
      const stage = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'starlight' });
      run.turn('up');
      for (let f = 0; f < 60 * 4; f++) {
        if (f % 40 === 0) run.turn(f % 80 ? 'left' : 'right');
        run.step(FRAME);
        update(stage, run.state);
        const st = stage.garden.measureFrameStats();
        expect(st.drawCalls).toBeLessThanOrEqual(120);
        expect(st.triangles).toBeLessThanOrEqual(120000);
      }
      stage.dispose();
    }
  });

  it('frees every GPU object it made, ten rounds in a row', () => {
    const freedGeos = new Set<BufferGeometry>(), freedMats = new Set<Material>(), freedInst = new Set<InstancedMesh>();
    const g1 = vi.spyOn(BufferGeometry.prototype, 'dispose').mockImplementation(function (this: BufferGeometry) { freedGeos.add(this); });
    const g2 = vi.spyOn(Material.prototype, 'dispose').mockImplementation(function (this: Material) { freedMats.add(this); });
    const g3 = vi.spyOn(InstancedMesh.prototype, 'dispose').mockImplementation(function (this: InstancedMesh) { freedInst.add(this); return this; });
    try {
      let first = -1;
      for (let n = 0; n < 10; n++) {
        const { run } = round(n % 2 ? 'endless' : W1, false, n);
        const stage = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'explorer', atmosphere: { timeOfDay: n % 3 ? 'day' : 'night', weather: 'rain' } });
        const geos = new Set<BufferGeometry>(), mats = new Set<Material>(), inst = new Set<InstancedMesh>();
        run.turn('up');
        for (let f = 0; f < 120; f++) {
          if (f % 30 === 0) run.turn(f % 60 ? 'left' : 'right');
          run.step(FRAME);
          update(stage, run.state);
          for (const m of meshes(stage.garden.scene)) {
            geos.add(m.geometry);
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mat);
            if ((m as unknown as InstancedMesh).isInstancedMesh) inst.add(m as unknown as InstancedMesh);
          }
        }
        stage.dispose();
        expect([...geos].filter((g) => !freedGeos.has(g)), `round ${n} geometries`).toEqual([]);
        expect([...mats].filter((m) => !freedMats.has(m)), `round ${n} materials`).toEqual([]);
        expect([...inst].filter((m) => !freedInst.has(m)), `round ${n} instanced buffers`).toEqual([]);
        // Each round builds the same garden: nothing is carried over from one round into the next.
        if (first < 0) first = geos.size;
        expect(geos.size, `round ${n}`).toBe(first);
      }
    } finally {
      g1.mockRestore(); g2.mockRestore(); g3.mockRestore();
    }
  });
});

describe('the garden on a paused frame', () => {
  const sq = (col: number, row: number): RailSquare => ({ col, row });
  const frame = (body: RailSquare[], next: RailSquare | null, progress: number): RailGardenFrame => ({
    cols: 12, rows: 16, body, next, progress, tailHold: false, snake: null, hedges: [], pickup: null, tiles: [],
    helper: false, reduceMotion: false, learning: false, arrows: false, width: 390, height: 844,
  });
  it('keeps an unfinished turn\'s eased facing when dt is 0, and eases on when time runs again', () => {
    const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
    const yaw = () => g.islander.root.rotation.y;
    // Walking right, then turning up at the next square.
    const body = [sq(5, 10), sq(4, 10), sq(3, 10)];
    g.update(frame(body, sq(6, 10), 0.5), FRAME);
    const right = yaw();
    const turned = [sq(6, 10), sq(5, 10), sq(4, 10)];
    g.update(frame(turned, sq(6, 9), 0.05), FRAME);
    const easing = yaw();
    expect(easing).not.toBeCloseTo(right, 3);
    // Held mid-turn: redrawn with dt 0, the facing stays exactly where it was.
    for (let i = 0; i < 5; i++) g.update(frame(turned, sq(6, 9), 0.05), 0);
    expect(yaw()).toBe(easing);
    g.update(frame(turned, sq(6, 9), 0.1), FRAME);
    expect(Math.abs(yaw() - easing)).toBeGreaterThan(1e-4);
    g.dispose();
  });
});
