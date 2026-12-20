/**
 * BB1.22 (issue #290), every way to play: the 3D Beach Ball board as the arcade mounts it on the web build, in all
 * six worlds, Counting Coast by twos and by fives, and Free Play. Whole real matches are played from the first serve
 * to the result by touch and by keyboard, one player and two, on every listed phone and iPad, with the network
 * refused. The touch matches run with a screen reader on, as a device (the web never reports one: screenReader.ts). It also covers Space and Enter after a pause, Helper switched on and off mid-rally
 * and during the 1.60 s celebration, Reduce Motion reaching the beach with the count in place, and the board's own
 * words at the largest text. Rotation is in tests/beach-access-turn.test.tsx. All names here are made up.
 */
import { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mode, Seat } from '../src/arcade/games/beach-ball/play/controls';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { BEACH_DEVICES } from './helpers/beach-devices';
import { flat, HUD_VIEWS } from './helpers/beach-hud';
import { all, board, frame, framing, has, key, mount, place, pointer, rectOf, runtime, setUp, state, tearDown, update, words } from './helpers/beach-mounted';
import { childAt, midRally, MODES, ROUNDS } from './helpers/beach-rounds';
import { nunitoLines, nunitoWidth } from './helpers/nunito';

vi.mock('react-native', async () => (await import('./helpers/beach-mounted')).reactNative);
vi.mock('expo-constants', async () => (await import('./helpers/beach-mounted')).constants);
vi.mock('../src/components/motion', async () => (await import('./helpers/beach-mounted')).motion);
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', async () => (await import('./helpers/beach-mounted')).ui);
vi.mock('../src/components/readerFocus', async () => (await import('./helpers/beach-mounted')).focus);
vi.mock('../src/islander/active', async () => (await import('./helpers/beach-mounted')).islander);
vi.mock('../src/arcade/kit3d/GLStage', async () => (await import('./helpers/beach-mounted')).glStage);
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', async () => (await import('./helpers/beach-mounted')).beachWorld);
vi.mock('../src/arcade/games/beach-ball/play/scene', async original => (await import('./helpers/beach-mounted')).scene(await original()));
// This is the web build's own touch surface, in place of the one for type checking.
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => import('../src/arcade/games/beach-ball/play/Surface.web'));

const { courtToScreen, rectsOverlap } = await import('../src/arcade/games/beach-ball/play/framing');
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');
const { resetOpening } = await import('../src/arcade/games/beach-ball/play/opening');
const { ballAt } = await import('../src/arcade/games/beach-ball/play/shape');

beforeEach(() => { setUp(); resetTip(); resetOpening(); });
afterEach(tearDown);

/** Whole matches run at 30 frames a second, so each file stays quick. The rules are the same at any frame rate. */
const SLOW = 1 / 30;
const ROW_Y = [535, 65] as const;
const seatsOf = (mode: Mode): readonly Seat[] => (mode === 'solo' ? [0] : [0, 1]);
const who = (mode: Mode) => (mode === 'solo' ? 'one player' : 'two players');
const finishButton = () => all('beach-finish')[0].node.findAll(n => (n.type as unknown) === 'Button')[0];

/** This plays on, with `steer` moving each seat's paddle, until the match reports its result. */
async function playOut(steer: (s: BeachPlayState) => Promise<void>) {
  const free = board.round.target[board.mode] === null;
  for (let f = 0; f < 30 * 400 && !board.results.length; f++) {
    if (free && state().points[0] >= 5) await act(async () => finishButton().props.onPress());
    else await steer(state());
    await frame(SLOW);
  }
}
/** The finished match told the shared screen once when its result was fixed and once when it ended, the same both times. */
function finishedCleanly(tag: string) {
  const s = state(), { round, mode, ends, results } = board, target = round.target[mode];
  expect([ends.length, results.length], tag).toEqual([1, 1]);
  expect(results[0], tag).toEqual({ result: ends[0].result, helped: ends[0].helped, winner: ends[0].winner });
  const score = `${s.points[0] * round.countBy} : ${s.points[1] * round.countBy} · best rally ${s.ballRally}`;
  expect(results[0].result.detail, tag).toBe(score);
  expect(s.hits, tag).toBeGreaterThan(5);
  if (target === null) expect(results[0], tag).toMatchObject({ result: { outcome: 'stopped', cleared: false, stars: 0, score: s.score }, winner: null });
  else {
    expect(s.points[s.winner!], tag).toBe(target);
    expect(results[0], tag).toMatchObject({ result: { outcome: 'cleared', cleared: true }, winner: 0 });
  }
  // The board has put its own words, notices and Finish away.
  for (const id of ['beach-tap', 'beach-count', 'beach-tip', 'beach-finish']) expect(has(id), `${tag} ${id}`).toBe(false);
  const { said } = runtime;
  if (runtime.os === 'web') return expect(said, tag).toEqual([]);
  // The screen reader heard the match start, every point, and the result last.
  const names = mode === 'solo' ? 'Wren Atoll against Bibi, Gentle' : 'Wren Atoll against Juno Reef';
  expect(said[0], tag).toContain(names);
  expect(said.join(' ').match(/scores!/g), tag).toHaveLength(s.points[0] + s.points[1]);
  expect(said.at(-1), tag).toContain(target === null ? `Your score is ${s.score}.` : `Wren Atoll wins the match, ${target * round.countBy} to ${s.points[1] * round.countBy}!`);
}

describe('whole matches by touch, offline, with a screen reader on', () => {
  ROUNDS.forEach((round, i) => MODES.forEach((mode, k) => {
    // Every listed screen takes its turn, once for one player and once for two.
    const d = BEACH_DEVICES[(i + k * 4) % BEACH_DEVICES.length];
    it(`${round.tag}, ${who(mode)}, at ${d.label}`, async () => {
      Object.assign(runtime, { os: 'ios', readerOn: true });
      await mount(round, mode, { w: d.w, h: d.h - d.top - d.bottom });
      const f = await framing();
      for (const seat of seatsOf(mode)) {
        const p = courtToScreen(f, 180, ROW_Y[seat]);
        await pointer('Down', seat + 1, p.x, p.y);
      }
      await playOut(async s => {
        for (const seat of seatsOf(mode)) {
          const x = childAt(s, seat);
          if (x === null) continue;
          const p = courtToScreen(f, x, ROW_Y[seat]);
          await pointer('Move', seat + 1, p.x, p.y);
        }
      });
      finishedCleanly(round.tag);
    });
  }));
});

const SLIDES = [['ArrowLeft', 'ArrowRight'], ['KeyA', 'KeyD']] as const;
describe('whole matches by keyboard on the web build', () => {
  for (const round of ROUNDS) for (const mode of MODES) {
    it(`${round.tag}, ${who(mode)}: ${mode === 'solo' ? 'the arrow keys' : 'the arrow keys and A and D together'}`, async () => {
      runtime.readerOn = true;
      await mount(round, mode);
      const held: (string | null)[] = [null, null], moved = [0, 0];
      await playOut(async s => {
        for (const seat of seatsOf(mode)) {
          const x = childAt(s, seat), off = x === null ? 0 : x - s.paddles[seat].x;
          // A held key slides 12 u in one of these frames, and a fresh press adds its 18 u nudge.
          const want = Math.abs(off) < 12 ? null : SLIDES[seat][off < 0 ? 0 : 1];
          if (want === held[seat]) continue;
          if (held[seat]) await key('keyup', held[seat]!);
          if (want) await key('keydown', want);
          if (want) moved[seat]++;
          held[seat] = want;
        }
      });
      finishedCleanly(round.tag);
      expect(moved[0], round.tag).toBeGreaterThan(3);
      if (mode === 'together') expect(moved[1], round.tag).toBeGreaterThan(3);
    });
  }

  it('gives each player only their own keys, and Bibi none, in every round', async () => {
    for (const round of ROUNDS) for (const mode of MODES) {
      await mount(round, mode);
      const s = midRally(round, mode);
      for (const seat of [0, 1] as const) for (const [k, code] of SLIDES[seat].entries()) {
        place({ ...s, paddles: [{ x: 180, pvx: 0, finger: null, glide: false }, { x: 180, pvx: 0, finger: null, glide: false }], bibi: { ...s.bibi, scripted: true, aim: 180 } });
        await key('keydown', code);
        for (let f = 0; f < 6; f++) await frame();
        await key('keyup', code);
        await frame();
        const went = state().paddles.map(p => Math.sign(Math.round(p.x - 180)));
        const own = mode === 'solo' && seat === 1 ? 0 : k === 0 ? -1 : 1;
        expect(went, `${round.tag} ${mode} ${code}`).toEqual(seat === 0 ? [own, 0] : [0, own]);
      }
    }
  });
});

describe('Space and Enter after a pause mid-rally', () => {
  for (const round of ROUNDS) it(`${round.tag}`, async () => {
    for (const mode of MODES) for (const code of ['Space', 'Enter']) {
      const tag = `${mode} ${code}`;
      await mount(round, mode);
      place(midRally(round, mode));
      await frame();
      await update({ active: false });
      const { tick, balls, points } = state();
      // Neither key does anything behind the Pause sheet.
      await key('keydown', code);
      await frame();
      expect(state().hold, tag).toBe('paused');
      await update({ active: true });
      expect(words('beach-tap'), tag).toBe('Tap to continue');
      for (let f = 0; f < 10; f++) await frame();
      expect([state().tick, state().balls], tag).toEqual([tick, balls]);
      await key('keydown', code);
      await frame();
      const counts = new Set<string>();
      for (let f = 0; f < 100 && has('beach-count'); f++) {
        counts.add(words('beach-count'));
        expect(state().tick, tag).toBe(tick);
        await frame();
      }
      expect([...counts], tag).toEqual(['3', '2', '1']);
      await frame();
      expect(state().tick, tag).toBeGreaterThan(tick);
      expect(state().points, tag).toEqual(points);
    }
  });
});

/** This pauses, flips Helper on the Pause sheet, comes back, and runs the tap and the count until play goes on. */
async function helperOnTheSheet(on: boolean) {
  await update({ active: false });
  await frame();
  await update({ helper: on });
  await frame();
  expect(state().hold).toBe('paused');
  const held = structuredClone(state());
  await update({ active: true });
  await key('keydown', 'Space');
  for (let f = 0; f < 120 && state().hold !== 'none'; f++) await frame();
  expect(state().hold).toBe('none');
  return held;
}
const speed = (b: { vx: number; vy: number }) => Math.hypot(b.vx, b.vy);

describe('Helper, switched on the Pause sheet', () => {
  for (const round of ROUNDS) for (const mode of MODES) {
    it(`${round.tag}, ${who(mode)}: on and off mid-rally, and a match won afterwards stays a helped one`, async () => {
      await mount(round, mode);
      place(midRally(round, mode));
      await frame();
      let helped = false;
      for (const on of [true, false, true, false]) {
        // Whatever the rally did in between, both ways start from a live rally.
        place({ ...midRally(round, mode), helper: state().helper, helped });
        await frame();
        const before = structuredClone(state()), after = await helperOnTheSheet(on);
        helped ||= on;
        expect([after.helper, after.helped]).toEqual([on, helped]);
        // The score, the rally, the clock, the tier and every ball's place are the match's own, untouched.
        for (const k of ['points', 'score', 'hits', 'ballRally', 'tick', 'tideClock', 'tier', 'pendingTier', 'rng'] as const) expect(after[k], k).toEqual(before[k]);
        expect(after.balls.map(b => [b.x, b.y, b.rally, b.goals])).toEqual(before.balls.map(b => [b.x, b.y, b.rally, b.goals]));
        // These are the spec's numbers: 0.84 times the speed within 378 u/s with Helper, and back up within 450 u/s without.
        after.balls.forEach((b, i) => expect(speed(b)).toBeCloseTo(Math.min(on ? 378 : 450, speed(before.balls[i]) * (on ? 0.84 : 1 / 0.84)), 6));
        // Seat 0 widens, and Player 2 with them. Bibi never does.
        expect(runtime.frame!.seats.map(s => !!s.helper)).toEqual([on, mode === 'together' && on]);
        const half = on ? 58 : 43;
        for (const seat of seatsOf(mode)) expect(Math.abs(state().paddles[seat].x - 180)).toBeLessThanOrEqual(180 - half + 1e-9);
      }
      const target = round.target[mode];
      if (target === null) await act(async () => finishButton().props.onPress());
      else place({ points: [target - 1, 0], balls: state().balls.map((b, i) => (i === 0 ? ballAt(180, -13.9, 0, -300, 0, b.serve, b.goals, null) : b)) });
      for (let f = 0; f < 110; f++) await frame();
      expect(board.results).toHaveLength(1);
      expect(board.results[0].helped).toBe(true);
    });
  }

  it('during the 1.60 s celebration changes only the next round, in every round that has one', async () => {
    for (const round of ROUNDS) for (const mode of MODES) for (const was of [false, true]) {
      const target = round.target[mode], tag = `${round.tag} ${mode} Helper ${was ? 'off' : 'on'} during the celebration`;
      if (target === null) continue;
      await mount(round, mode, undefined, { helper: was });
      const rally = midRally(round, mode, undefined, was);
      place({ ...rally, points: [target - 1, 1], balls: rally.balls.map((b, i) => (i === 0 ? ballAt(180, -13.9, 0, -300, 0, b.serve, b.goals, null) : b)) });
      await frame();
      expect(state().phase, tag).toBe('celebrate');
      for (let f = 0; f < 20; f++) await frame();
      await update({ active: false });
      await update({ helper: !was });
      await frame();
      expect([state().phase, state().helper, state().helped], tag).toEqual(['celebrate', was, was]);
      expect(board.results, tag).toHaveLength(0);
      await update({ active: true });
      await frame();
      // Coming back ends the celebration at once, with no tap and no count, and the result fixed when it began.
      expect(board.results, tag).toHaveLength(1);
      expect(board.results[0], tag).toEqual({ result: board.ends[0].result, helped: was, winner: 0 });
      expect(has('beach-tap') || has('beach-count'), tag).toBe(false);
      // The next round is dealt with the new choice.
      await mount(round, mode, undefined, { helper: !was, seed: 21 });
      expect([state().helper, state().helped], tag).toEqual([!was, !was]);
      expect(runtime.frame!.seats.map(s => !!s.helper), tag).toEqual([!was, mode === 'together' && !was]);
    }
  });
});

describe('Reduce Motion on the board', () => {
  for (const round of ROUNDS) it(`${round.tag}: the beach is told on every frame, and the 3, 2, 1 count ticks in place`, async () => {
    runtime.reduced = true;
    for (const mode of MODES) {
      await mount(round, mode);
      const rally = midRally(round, mode);
      place(rally);
      await frame();
      await update({ active: false });
      await update({ active: true });
      await key('keydown', 'Space');
      await frame();
      const spots = new Set<string>();
      for (let f = 0; f < 100 && has('beach-count'); f++) {
        const label = all('beach-count')[0].node.findAll(n => (n.type as unknown) === 'Text')[0];
        spots.add(JSON.stringify([flat(all('beach-count')[0].node.props.style), flat(label.props.style).transform]));
        expect(runtime.frame!.reducedMotion).toBe(true);
        await frame();
      }
      expect(spots.size, mode).toBe(1);
      expect([...spots][0], mode).toContain('{"scale":1}');
      // The balls and the paddle still travel, with no trail, rolling spin, gust or loose sparks drawn.
      // The paddle starts in the middle of its rail, so a held key has real room to slide it.
      place({ paddles: [{ ...state().paddles[0], x: 250 }, state().paddles[1]] });
      await frame();
      const { balls } = runtime.frame!;
      await key('keydown', 'ArrowLeft');
      for (let f = 0; f < 12; f++) await frame();
      await key('keyup', 'ArrowLeft');
      const now = runtime.frame!;
      expect(now.balls[0].y, mode).not.toBe(balls[0].y);
      expect(now.seats[0].x, mode).toBeLessThan(250 - 40);
      for (const b of now.balls) expect([b.trail, b.spin], mode).toEqual([undefined, undefined]);
      expect(now.gust, mode).toBe(0);
      expect((now.effects ?? []).filter(e => ['confetti', 'wind-streak', 'spark'].includes(e.kind)), mode).toEqual([]);
    }
  });
});

describe('the board\'s own words at the largest text', () => {
  /** This is how a line of the board's text draws at twice the system size, with its own cap, padding and place. */
  function drawnText(id: string, scale = 1) {
    const d = all(id)[0], label = d.node.findAll(n => (n.type as unknown) === 'Text')[0], s = flat(label.props.style), box = flat(d.node.props.style);
    const size = (s.fontSize as number) * Math.min(2, label.props.maxFontSizeMultiplier), pad = 2 * ((s.paddingHorizontal as number) ?? 0);
    const left = box.left as number, room = (box.width as number | undefined) ?? board.props.width - left - ((box.right as number) ?? 0);
    // The app draws these words heavier than the measured weight, so each line is taken 8% wider. Nunito has no arrows or discs, so
    // those are measured as its widest capital.
    const lines = nunitoLines(words(id).replace(/[\u2190-\u21ff\u25a0-\u25ff]/g, 'W'), size * 1.08, room - pad), width = Math.min(room, Math.max(...lines.map(l => nunitoWidth(l, size * 1.08))) + pad);
    const height = lines.length * size * 1.4 + 2 * ((s.paddingVertical as number) ?? 0);
    // A scaled line grows about its own middle.
    return { x: left + (room - width * scale) / 2, y: (box.top as number) - (height * (scale - 1)) / 2, width: width * scale, height: height * scale };
  }

  it('keeps the drag hint, "Tap to continue" and the count on the court and off Pause, the scores and Finish, on every screen', async () => {
    const learn = ROUNDS.find(r => r.countBy === 5)!, free = ROUNDS.find(r => r.id === 'endless')!;
    const problems: string[] = [];
    for (const v of HUD_VIEWS.filter(view => view.insets === null)) for (const round of [learn, free]) {
      resetTip();
      await mount(round, v.mode, { w: v.width, h: v.height });
      const f = await framing();
      const check = (id: string, scale = 1) => {
        const r = drawnText(id, scale), tag = `${v.tag} ${round.tag} ${id}`;
        if (r.x < f.court.x - 1e-6 || r.x + r.width > f.court.x + f.court.width + 1e-6) problems.push(`${tag} runs off the court`);
        if (r.y < f.court.y || r.y + r.height > f.court.y + f.court.height) problems.push(`${tag} runs past the court's end`);
        for (const other of ['beach-pause', 'beach-scores', 'beach-score-0', 'beach-score-1', 'beach-count-by', 'beach-finish']) {
          if (has(other) && rectsOverlap(r, rectOf(other))) problems.push(`${tag} covers ${other}`);
        }
        expect(all(id)[0].node.props.pointerEvents, tag).toBe('none');
      };
      check('beach-tip');
      // Player 2 reads the same hint turned round at their own end.
      expect(has('beach-tip-top'), v.tag).toBe(v.mode === 'together');
      if (v.mode === 'together') check('beach-tip-top');
      place(midRally(round, v.mode));
      await frame();
      await update({ active: false });
      await update({ active: true });
      check('beach-tap');
      await key('keydown', 'Space');
      await frame();
      // Each number starts at 1.25 times its size and settles, so it is checked at its largest.
      const { transform } = flat(all('beach-count')[0].node.findAll(n => (n.type as unknown) === 'Text')[0].props.style) as { transform: { scale: number }[] };
      expect(transform[0].scale, v.tag).toBeGreaterThan(1.2);
      expect(transform[0].scale, v.tag).toBeLessThanOrEqual(1.25);
      check('beach-count', 1.25);
    }
    expect(problems).toEqual([]);
  });
});
