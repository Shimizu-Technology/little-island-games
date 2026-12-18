/**
 * PR #183 review fixes: the native touch wiring, the rows the scene asks for, sounds a queued hop
 * used to overwrite, the web keyboard after an arrow click, the hook points for p1.08 to p1.10, and
 * the small per-frame and wording fixes. Each test drives the real code the way a player does.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { CrossingRun, type CrossingSound } from '../src/arcade/games/crab-crossing/play/controller';
import { CrossingStage, type CrossingRound } from '../src/arcade/games/crab-crossing/play/scene';
import { feedTouches, managerStep, packTouches, type TouchHandlers, type TouchKind } from '../src/arcade/games/crab-crossing/play/touchSurface';
import { ArrowPresses, BUTTONS, keyHop, PRESS_SPAN_MS, TEXT_FIELDS } from '../src/arcade/games/crab-crossing/play/keys';
import { Companion } from '../src/arcade/games/crab-crossing/play/companion';
import { IslanderReactions } from '../src/arcade/games/crab-crossing/play/reactions';
import { LearningRows } from '../src/arcade/games/crab-crossing/play/learning';
import { describeTally, emptyTally } from '../src/arcade/games/crab-crossing/play/meter';
import { endlessMarkRow } from '../src/arcade/games/crab-crossing/play/mark';
import { crossingLevel, crossingSeed, type CrossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { crossingResult, type CrossingResult, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { cameraPose, visibleRowBounds } from '../src/arcade/games/crab-crossing/three/camera';
import type { CrossingSceneFrame } from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import { validTerminalResult } from '../src/arcade/terminal';
import { arcadeTransition, emptyArcade, validArcade } from '../src/arcade/progress';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const SURFACE = resolve(__dirname, '../src/arcade/games/crab-crossing/play/Surface.native.tsx');
const TOUCH = resolve(__dirname, '../src/arcade/games/crab-crossing/play/touchSurface.ts');

function round(level: CrossingLevel | 'endless' = crossingLevel('w1-1')!, seed?: number, helper = false) {
  const run = new CrossingRun(level, seed ?? crossingSeed(level, 0), helper);
  const sounds: CrossingSound[] = [];
  const ends: CrossingResult[] = [];
  const huds: unknown[] = [];
  run.configure({ active: true, helper, onHud: (h) => huds.push(h), onSound: (s) => sounds.push(s), onEnd: (r) => ends.push(r) });
  return { run, sounds, ends, huds };
}
const settle = (run: CrossingRun, seconds: number) => {
  for (let t = 0; t < seconds; t += FRAME) run.step(FRAME);
};

describe('native touch: the order and counting the UI-thread gesture uses', () => {
  /** Feeds events the way the native surface does: the manager step on the UI side, then the touches to the round. */
  function surface(run: CrossingRun) {
    const handlers: TouchHandlers = {
      down: (id, x, y, t) => run.touchDown(id, x, y, t),
      move: (id, x, y, t) => run.touchMove(id, x, y, t),
      up: (id) => run.touchUp(id),
      cancel: (id) => run.touchCancel(id),
    };
    const steps: (string | null)[] = [];
    let fingers = 0;
    const event = (kind: TouchKind, ids: number[], time = 0) => {
      const points = ids.map((id) => ({ id, absoluteX: 100, absoluteY: 400 }));
      if (kind === 'down') fingers += ids.length;
      // Lifted fingers are still in the event's list of all touches.
      const all = fingers;
      if (kind === 'up') fingers -= ids.length;
      if (kind === 'cancel' || kind === 'finalize') fingers = 0;
      steps.push(managerStep(kind, ids.length, all));
      feedTouches(handlers, kind, kind === 'finalize' ? [] : packTouches(points), time);
    };
    return { event, steps };
  }

  it('begins on the first finger, ends only when the last lifts, and fails on cancel', () => {
    expect(managerStep('down', 1, 1)).toBe('activate');
    expect(managerStep('down', 1, 2)).toBeNull();
    expect(managerStep('down', 2, 2)).toBe('activate');
    expect(managerStep('up', 1, 2)).toBeNull();
    expect(managerStep('up', 1, 1)).toBe('end');
    expect(managerStep('up', 2, 2)).toBe('end');
    expect(managerStep('cancel', 1, 1)).toBe('fail');
    expect(managerStep('move', 1, 1)).toBeNull();
    expect(managerStep('finalize', 0, 0)).toBeNull();
  });

  it('keeps the hop of a lift when the finalize that follows lets go of everything', () => {
    const { run } = round();
    const { event, steps } = surface(run);
    event('down', [1]);
    expect(run.held).toBe(true);
    event('up', [1]);
    event('finalize', []);
    expect(steps).toEqual(['activate', 'end', null]);
    expect(run.held).toBe(false);
    run.step(FRAME);
    expect(run.state.hop?.dir).toBe('up');
  });

  it('plays on with two fingers: the first hops, the second never ends the gesture early, and the next tap works', () => {
    const { run } = round();
    const { event, steps } = surface(run);
    event('down', [1]);
    event('down', [2]);
    event('up', [1]);
    // The second finger is still down: the gesture stays active.
    expect(steps).toEqual(['activate', null, null]);
    event('up', [2]);
    event('finalize', []);
    expect(steps.slice(3)).toEqual(['end', null]);
    run.step(FRAME);
    expect(run.state.hop?.dir).toBe('up');
    expect(run.state.queue).toEqual([]);
    event('down', [3]);
    event('up', [3]);
    event('finalize', []);
    run.step(FRAME);
    expect(run.state.queue).toEqual(['up']);
  });

  it('lets go of the crouch without a hop when the gesture is disabled or interrupted', () => {
    for (const end of ['finalize', 'cancel'] as const) {
      const { run } = round();
      const { event, steps } = surface(run);
      event('down', [1]);
      event(end, end === 'cancel' ? [1] : []);
      if (end === 'cancel') event('finalize', []);
      expect(steps[1]).toBe(end === 'cancel' ? 'fail' : null);
      expect(run.held).toBe(false);
      event('up', [1]);
      run.step(FRAME);
      expect(run.state.hop).toBeNull();
    }
  });

  it('hands every touch of one event over, in order, with the time read where it arrived', () => {
    const calls: string[] = [];
    const to: TouchHandlers = {
      down: (id, x, y, t) => calls.push(`down ${id} ${x} ${y} ${t}`),
      move: (id, x, y, t) => calls.push(`move ${id} ${x} ${y} ${t}`),
      up: (id) => calls.push(`up ${id}`),
      cancel: (id) => calls.push(`cancel ${id}`),
    };
    const two = packTouches([{ id: 4, absoluteX: 1, absoluteY: 2 }, { id: 5, absoluteX: 3, absoluteY: 4 }]);
    feedTouches(to, 'down', two, 77);
    feedTouches(to, 'move', two, 90);
    feedTouches(to, 'up', two, 0);
    feedTouches(to, 'finalize', [], 0);
    expect(calls).toEqual(['down 4 1 2 77', 'down 5 3 4 77', 'move 4 1 2 90', 'move 5 3 4 90', 'up 4', 'up 5', 'cancel null']);
  });

  it('runs every gesture callback on the UI thread and reaches the round only through scheduleOnRN', () => {
    const source = readFileSync(SURFACE, 'utf8');
    expect(source).not.toMatch(/runOnJS/);
    const file = ts.createSourceFile(SURFACE, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const callbacks: string[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^on(Touches|Finalize|Begin|Start|End|Update)/.test(node.expression.name.text)) {
        const fn = node.arguments[0];
        expect(fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)), node.expression.name.text).toBe(true);
        const body = (fn as ts.ArrowFunction).body;
        const first = ts.isBlock(body) ? body.statements[0] : undefined;
        expect(first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'worklet', `${node.expression.name.text} is a worklet`).toBe(true);
        // The round's handlers are JS functions: inside a worklet they are only ever scheduled.
        const text = body.getText();
        expect(text, node.expression.name.text).not.toMatch(/\b(down|move|up|cancel)\(/);
        expect(text, node.expression.name.text).toMatch(/scheduleOnRN\(feed,/);
        callbacks.push(node.expression.name.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    expect(callbacks.sort()).toEqual(['onFinalize', 'onTouchesCancelled', 'onTouchesDown', 'onTouchesMove', 'onTouchesUp']);
    expect(source).toMatch(/manager\.begin\(\);\s*manager\.activate\(\);/);
  });

  it('builds the counting helpers as worklets with the shipped transform', () => {
    const hostRequire = createRequire(import.meta.url);
    const babel = hostRequire('@babel/core') as { transformSync: (code: string, options: object) => { code: string } };
    const out = babel.transformSync(readFileSync(TOUCH, 'utf8'), {
      filename: TOUCH,
      babelrc: false,
      configFile: false,
      plugins: [hostRequire.resolve("react-native-worklets/plugin"), hostRequire.resolve("@babel/plugin-transform-typescript")],
    }).code;
    for (const name of ['managerStep', 'packTouches']) expect(out, name).toMatch(new RegExp(`${name}[\\s\\S]*?__workletHash`));
  });
});

describe('the rows the scene asks for', () => {
  const SIZES = [
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 932, height: 430 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1600, height: 600 },
  ];
  const frameOf = (stage: CrossingStage) => (stage as unknown as { frame: CrossingSceneFrame }).frame;
  /** Every row the world can draw this frame, and the neighbour it reads past each edge, is one the scene gave it. */
  const covered = (stage: CrossingStage, size: { width: number; height: number }) => {
    const cam = stage.world.cameraState,
      pose = cameraPose(cam, size.width, size.height),
      b = visibleRowBounds(cam.camRow, pose.rowsVisible, pose.frustumWidth, undefined, cam.sideOffset ?? 0),
      have = new Set(frameOf(stage).rows.map((r) => r.row));
    const missing: number[] = [];
    for (let r = b.minRow - 1; r <= b.maxRow + 1; r++) if (!have.has(r)) missing.push(r);
    return missing;
  };

  it('covers every row the world draws, at every column and size, standing and hopping', () => {
    const { run } = round(crossingLevel('w1-8')!);
    for (const size of SIZES)
      for (let col = 0; col < 9; col++)
        for (const row of [0, 6, 20]) {
          const state: CrossingState = { ...run.state, row, furthest: row, x: col };
          const stage = new CrossingStage(state, 'w1', defaultLook, null, 'island');
          const standing: CrossingRound = { state, held: false, idle: 0 };
          for (let f = 0; f < 90; f++) {
            stage.update(standing, FRAME, size.width, size.height, false);
            expect(covered(stage, size), `${size.width}x${size.height} column ${col} row ${row} frame ${f}`).toEqual([]);
          }
          // Mid-hop forward and back, with the camera still catching up.
          for (const [to, t] of [[row + 1, 12], [Math.max(0, row - 1), 20]] as const) {
            const hopping: CrossingRound = { state: { ...state, hop: { dir: to > row ? 'up' : 'down', fromRow: row, fromX: col, toRow: to, toX: col, t, travel0: state.travel } }, held: false, idle: 0 };
            for (let f = 0; f < 3; f++) {
              stage.update(hopping, FRAME, size.width, size.height, false);
              expect(covered(stage, size), `${size.width}x${size.height} column ${col} hop to ${to}`).toEqual([]);
            }
          }
          stage.dispose();
        }
  });
});

describe('sounds a queued hop used to overwrite', () => {
  /** w1-6, seed 252083438: keep two hops queued, so each landing starts the next hop on the same tick. */
  function play(queue: number) {
    const { run, sounds } = round(crossingLevel('w1-6')!, 252083438);
    let overlapped = 0;
    for (let f = 0; f < 60 * 60 && run.state.phase === 'play'; f++) {
      if (!run.state.hop && run.state.queue.length === 0) for (let i = 0; i <= queue; i++) run.hop('up');
      const shells = run.state.shells,
        n = sounds.length;
      run.step(FRAME);
      if (run.state.shells > shells && sounds.slice(n).some((s) => s.cue === 'hop')) overlapped++;
    }
    const count = (cue: string) => sounds.filter((s) => s.cue === cue).length;
    return { s: run.state, overlapped, shell: count('shell'), stretch: count('stretch') };
  }

  it('plays the shell and the clean stretch even when a queued hop starts on that tick', () => {
    const r = play(2);
    expect(r.overlapped, 'a queued hop started on the tick a shell was picked up').toBeGreaterThan(0);
    expect(r.s.shells).toBeGreaterThan(0);
    expect(r.shell).toBe(r.s.shells);
    expect(r.s.clean).toBeGreaterThan(0);
    expect(r.stretch).toBe(r.s.clean);
  });

  it('plays each once when nothing is queued and the cue survives', () => {
    const r = play(0);
    expect(r.overlapped).toBe(0);
    expect(r.s.shells).toBeGreaterThan(0);
    expect(r.shell).toBe(r.s.shells);
    expect(r.stretch).toBe(r.s.clean);
  });
});

describe('web keyboard after an on-screen arrow is clicked', () => {
  /** A focused element: which of the two selectors it sits inside. */
  const focus = (kind: 'text' | 'button' | 'surface' | 'page') => ({
    closest: (selector: string) => ((selector === TEXT_FIELDS && kind === 'text') || (selector === BUTTONS && kind === 'button') ? {} : null),
  });

  it('hops on arrows and WASD with an arrow focused; Space and Enter stay the button’s', () => {
    expect(keyHop('ArrowUp', focus('button'))).toBe('up');
    expect(keyHop('KeyA', focus('button'))).toBe('left');
    expect(keyHop('ArrowRight', focus('button'))).toBe('right');
    expect(keyHop('KeyS', focus('button'))).toBe('down');
    expect(keyHop('Space', focus('button'))).toBeNull();
    expect(keyHop('Enter', focus('button'))).toBeNull();
  });

  it('hops with Space on the game surface or with nothing focused; a text field keeps every key', () => {
    expect(keyHop('Space', focus('surface'))).toBe('up');
    expect(keyHop('Space', focus('page'))).toBe('up');
    expect(keyHop('ArrowLeft', null)).toBe('left');
    expect(keyHop('ArrowUp', focus('text'))).toBeNull();
    expect(keyHop('KeyW', focus('text'))).toBeNull();
    expect(keyHop('Space', focus('text'))).toBeNull();
    expect(keyHop('KeyQ', focus('page'))).toBeNull();
  });

  it('lets an arrow hop once for a touch, a mouse, a key or VoiceOver, never twice', () => {
    const click = (detail: number) => ({ nativeEvent: { type: 'click', detail } });
    const a = new ArrowPresses();
    // Touch or mouse: the press-in hops, its click does not.
    expect(a.pressIn(0)).toBe(true);
    expect(a.press(click(1), 120)).toBe(false);
    // Space or Enter on the focused arrow: press-in on key down, nothing on key up.
    expect(a.pressIn(1000)).toBe(true);
    expect(a.press({ nativeEvent: { type: 'keyup', detail: 0 } }, 1100)).toBe(false);
    // A touch whose click carries no count still hops only once.
    expect(a.pressIn(2000)).toBe(true);
    expect(a.press(click(0), 2050)).toBe(false);
    // VoiceOver: a click with no press-in hops once.
    expect(a.press(click(0), 5000)).toBe(true);
    // A press-in long ago (a finger slid off) does not swallow it.
    a.pressIn(6000);
    expect(a.press(click(0), 6000 + PRESS_SPAN_MS + 1)).toBe(true);
    // A mouse click without a press-in never hops.
    expect(a.press(click(1), 9000)).toBe(false);
  });

  it('hops once when TalkBack or Switch Access presses an arrow on Android, and never again when a long hold lifts', () => {
    const a = new ArrowPresses();
    expect(a.press({ nativeEvent: { target: 12 } }, 100)).toBe(true);
    expect(a.press({}, 2000)).toBe(true);
    a.pressIn(3000);
    expect(a.press({ nativeEvent: { target: 12, touches: [], changedTouches: [], identifier: 0 } }, 3000 + PRESS_SPAN_MS * 3)).toBe(false);
    // The web: Enter held for a long time, then let go.
    a.pressIn(9000);
    expect(a.press({ nativeEvent: { type: 'keyup', detail: 0 } }, 9000 + PRESS_SPAN_MS * 3)).toBe(false);
  });
});

describe('hook points for hits, Kiko and Number Lagoon', () => {
  afterEach(() => vi.restoreAllMocks());

  it('builds each piece with the scene, updates it every frame and disposes it with the round', () => {
    const calls: string[] = [];
    const seen = { outfit: '', scenes: new Set<unknown>() };
    const companionUpdate = vi.spyOn(Companion.prototype, 'update');
    const learningUpdate = vi.spyOn(LearningRows.prototype, 'update');
    const reactionUpdate = vi.spyOn(IslanderReactions.prototype, 'update');
    for (const C of [Companion, LearningRows, IslanderReactions]) vi.spyOn(C.prototype, 'dispose').mockImplementation(function (this: { scene: unknown; outfit?: string }) {
      calls.push(C.name);
      seen.scenes.add(this.scene);
      if (this.outfit) seen.outfit = this.outfit;
    });
    const { run } = round();
    const stage = new CrossingStage(run.state, 'w1', defaultLook, null, 'starlight');
    run.hop('up');
    run.step(FRAME);
    stage.update(run, FRAME, 390, 844, true);
    stage.update(run, 0, 390, 844, true);
    stage.update(run, 0, 844, 390, true);
    expect(companionUpdate).toHaveBeenCalledTimes(3);
    const [view, dt, clock, reduced, short] = companionUpdate.mock.calls[0];
    expect(view.row).toBe(run.state.row);
    expect([dt, clock, reduced, short]).toEqual([FRAME, FRAME, true, false]);
    expect(companionUpdate.mock.calls[1].slice(1)).toEqual([0, FRAME, true, false]);
    // A landscape view is a short one: Kiko keeps to rows it still shows.
    expect(companionUpdate.mock.calls[2].slice(1)).toEqual([0, FRAME, true, true]);
    expect(learningUpdate).toHaveBeenCalledTimes(3);
    expect(learningUpdate.mock.calls[0][1]).toBe(stage.rows);
    expect(stage.rows.maxRow).toBeGreaterThan(stage.rows.minRow);
    expect(reactionUpdate).toHaveBeenCalledTimes(3);
    stage.dispose();
    expect(calls.sort()).toEqual(['Companion', 'IslanderReactions', 'LearningRows']);
    expect([...seen.scenes]).toEqual([stage.world.scene]);
    expect(seen.outfit).toBe('starlight');
  });

  it('lets a reaction move, turn, squash and hide the Islander', () => {
    const { run } = round();
    const pose = (react?: (f: IslanderReactions['frame']) => void) => {
      const original = IslanderReactions.prototype.update;
      const spy = vi.spyOn(IslanderReactions.prototype, 'update').mockImplementation(function (this: IslanderReactions, ...args) {
        const out = original.apply(this, args);
        react?.(out);
        return out;
      });
      const stage = new CrossingStage(run.state, 'w1', defaultLook, null, 'island');
      stage.update(run, FRAME, 390, 844, false);
      const root = stage.world.islander.root;
      const got = { x: root.position.x, y: root.position.y, z: root.position.z, yaw: root.rotation.y, sy: root.scale.y, sx: root.scale.x, visible: root.visible };
      stage.dispose();
      spy.mockRestore();
      return got;
    };
    const rest = pose();
    const moved = pose((f) => {
      f.offset.x = 0.5;
      f.offset.y = 0.25;
      f.turn = 1;
      f.scale.y = 0.5;
      f.scale.x = 1.5;
      f.visible = false;
    });
    expect(moved.x).toBeCloseTo(rest.x + 0.5, 6);
    expect(moved.y).toBeCloseTo(rest.y + 0.25, 6);
    expect(moved.z).toBeCloseTo(rest.z, 6);
    expect(moved.yaw).toBeCloseTo(rest.yaw + 1, 6);
    expect(moved.sy).toBeCloseTo(rest.sy * 0.5, 6);
    expect(moved.sx).toBeCloseTo(rest.sx * 1.5, 6);
    expect(moved.visible).toBe(false);
    expect(rest.visible).toBe(true);
  });
});

describe('per frame, nothing new when nothing changed', () => {
  it('keeps the waiting list and the HUD as they are on frames with no input', () => {
    const { run, huds } = round();
    const waiting = (run as unknown as { waiting: unknown[] }).waiting;
    const hud = run.currentHud;
    settle(run, 1);
    expect(huds).toHaveLength(0);
    expect(run.currentHud).toBe(hud);
    expect((run as unknown as { waiting: unknown[] }).waiting).toBe(waiting);
    run.hop('left');
    run.step(FRAME);
    expect((run as unknown as { waiting: unknown[] }).waiting).toBe(waiting);
    expect(waiting).toHaveLength(0);
  });
});

describe('words', () => {
  it('never prints 60 seconds or 60 in the seconds of a minute', () => {
    const at = (ms: number) => describeTally({ ...emptyTally(), frames: 1, ms }).text.split(' measured')[0];
    expect(at(59_400)).toBe('59 s');
    expect(at(59_600)).toBe('1 min 0 s');
    expect(at(60_000)).toBe('1 min 0 s');
    expect(at(119_400)).toBe('1 min 59 s');
    expect(at(119_600)).toBe('2 min 0 s');
    expect(at(125_000)).toBe('2 min 5 s');
  });

  it('says 1 bump, and 2 bumps', () => {
    const { run } = round('endless');
    run.finish();
    run.step(FRAME);
    const stopped = run.state;
    const detail = (hit: number) => crossingResult({ ...stopped, lives: { ...stopped.lives, hit } })!.detail;
    expect(detail(1)).toMatch(/· 1 bump$/);
    expect(detail(2)).toMatch(/· 2 bumps$/);
    expect(detail(0)).toMatch(/· 0 bumps$/);
  });
});

describe('an Endless round, saved and read back', () => {
  it('saves a score above zero under the chosen name and keeps the scores already there', () => {
    let found: { run: CrossingRun; ends: CrossingResult[] } | null = null;
    for (let e = 0; e < 10 && !found; e++) {
      const r = round('endless', crossingSeed('endless', e));
      for (let f = 0; f < 60 * 4 && r.run.state.furthest < 3 && r.run.state.phase === 'play'; f++) {
        if (f % 20 === 0) r.run.hop('up');
        r.run.step(FRAME);
      }
      if (r.run.state.furthest > 0 && r.run.state.phase === 'play') found = r;
    }
    expect(found, 'an Endless seed where the first hops land').not.toBeNull();
    const { run, ends } = found!;
    run.finish();
    run.step(FRAME);
    expect(ends).toHaveLength(1);
    const result = ends[0];
    expect(result.score).toBeGreaterThan(0);
    expect(validTerminalResult(result)).toBe(true);

    let save = emptyArcade();
    save = arcadeTransition(save, 'family', { type: 'finish', game: 'crab-crossing', level: 'endless', stars: 0, score: 40, round: 'old-1', name: 'Mia' });
    save = arcadeTransition(save, 'family', { type: 'finish', game: 'lagoon-run', level: 'endless', stars: 0, score: 900, round: 'old-2', name: 'Kai' });
    save = arcadeTransition(save, 'family', { type: 'finish', game: 'crab-crossing', level: 'endless', stars: result.stars, score: result.score, round: 'new-1', name: 'Kai' });
    // The payload as it is written and read back.
    const back = JSON.parse(JSON.stringify(save));
    expect(validArcade(back)).toBe(true);
    expect(back.scores).toContainEqual({ game: 'crab-crossing', name: 'Kai', score: result.score });
    expect(back.scores).toContainEqual({ game: 'crab-crossing', name: 'Mia', score: 40 });
    expect(back.scores).toContainEqual({ game: 'lagoon-run', name: 'Kai', score: 900 });
    expect(endlessMarkRow(back.scores, 'Kai')).toBe(Math.floor(result.score / 10) || null);
  });
});
