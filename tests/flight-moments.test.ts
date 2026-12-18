/**
 * p2.08 (issue #192): no cue is lost when two come together. One tick of the rules can make several
 * cues (a trail's last fruit and its whole line, a cloud and a gust, a leaf brush and a hit), and the
 * engine's own `cue` keeps only the last. The flight (play/controller.ts) hears every one, in order,
 * with where it happened: a trail fruit's place in its line, a hit's touch and its tree.
 */
import { describe, expect, it } from 'vitest';
import { fly } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { courseFor } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { flightIn, hearing, type FlightCue, type FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { DT, TICKS_PER_SECOND } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { momentsOf, type FlightMoment } from '../src/arcade/games/fruit-bat-flight/play/moments';

const W11 = flightLevel('w1-1')!;

type Heard = { frame: number; moment: FlightMoment };
const SECOND = TICKS_PER_SECOND;
/** A real flight through the controller, one tick a frame (the finest a frame can cut time), tapping where `taps` says. */
function flown(run: FlightRun, taps: (frame: number) => boolean, frames = 30 * SECOND) {
  const heard: Heard[] = [];
  let frame = 0;
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: (cue, moment) => { expect(moment.cue).toBe(cue); heard.push({ frame, moment }); }, onEnd: () => {} });
  const lost: { frame: number; made: number; heard: number }[] = [];
  for (; frame < frames && !run.result(); frame++) {
    if (taps(frame)) run.tap();
    const before = run.state.event, count = heard.length;
    run.step(DT);
    // Every cue the rules made this frame was heard: the engine counts each one in `event`.
    if (run.state.event - before !== heard.length - count) lost.push({ frame, made: run.state.event - before, heard: heard.length - count });
    expect(run.moments.map(m => m.cue)).toEqual(heard.slice(count).map(h => h.moment.cue));
  }
  return { heard, lost, frames: frame };
}

/** The planning bot's own taps for a seed, replayed as fingers on the board. */
function botFlight(level: typeof W11 | 'endless', entropy: number, frames = 30 * SECOND) {
  const run = new FlightRun(level, entropy, false);
  const engine = flightIn(courseFor(level, run.seed), level === 'endless' ? null : level);
  const plan = fly(engine, engine.create(run.seed, false), { stop: s => s.time >= frames });
  const at = new Set(plan.steps.filter(s => s.input === 'tap').map(s => s.time));
  const first = { done: false };
  return flown(run, () => {
    if (run.state.phase === 'start') return !first.done && (first.done = true);
    return at.has(run.state.time) && run.state.phase === 'fly';
  }, frames);
}

describe('every cue is heard, each on its own', () => {
  it('hears a whole trail\'s last fruit and its line on the same tick, and every fruit of a line climbs one step', () => {
    let together = 0, lines = 0;
    for (const entropy of [0, 1, 2, 3]) {
      const { heard, lost } = botFlight(W11, entropy);
      expect(lost).toEqual([]);
      let last = 0;
      for (let i = 0; i < heard.length; i++) {
        const h = heard[i];
        if (h.moment.cue === 'trail') {
          // Each small fruit climbs one step from the last in its line; a new line starts again at 1.
          expect([1, last + 1]).toContain(h.moment.inLine);
          last = h.moment.inLine;
        }
        if (h.moment.cue !== 'line') continue;
        lines++;
        // The line's last fruit is heard just before it, on the same frame: a whole line is 3 to 5 fruit.
        const prev = heard[i - 1];
        if (prev.moment.cue === 'trail' && prev.frame === h.frame) together++;
        expect(last).toBeGreaterThanOrEqual(3);
        expect(last).toBeLessThanOrEqual(5);
      }
    }
    expect(lines).toBeGreaterThan(3);
    expect(together).toBe(lines);
  });

  it('loses nothing over clumsy flights either: hits, hovers, clouds, leaves, the landing and Game Over', () => {
    const seen = new Set<FlightCue>();
    for (const level of [W11, flightLevel('w1-8')!, 'endless' as const]) {
      // A tap every 0.1 s climbs to the clouds; one every 1.2 s sinks to the leaves; between, trees are passed, hit and brushed.
      for (const gap of [0.1, 0.18, 0.3, 0.5, 1.2]) {
        const every = Math.round(gap * SECOND), run = new FlightRun(level, every, false);
        const { heard, lost } = flown(run, f => run.state.phase === 'start' || run.state.phase === 'hover' || f % every === 0);
        expect(lost, `${level === 'endless' ? 'endless' : level.id} ${gap}`).toEqual([]);
        for (const h of heard) seen.add(h.moment.cue);
      }
    }
    for (const cue of ['lift', 'cloud', 'leaves', 'bump', 'land', 'over'] as const) expect(seen, cue).toContain(cue);
  });

  it('hears every gust in Endless, from tree 40, with nothing lost on the way', () => {
    const { heard, lost } = botFlight('endless', 0, 80 * SECOND);
    expect(lost).toEqual([]);
    expect(heard.filter(h => h.moment.cue === 'gust').length).toBeGreaterThan(0);
  });

  it('gives a hit the touch just before the hover and the centre of the tree that was hit', () => {
    const run = new FlightRun(W11, 0, false);
    // One tap, then nothing: the glider falls to the leaves, brushes along them and meets the first trunk.
    const { heard } = flown(run, f => f === 0, 20 * SECOND);
    const bump = heard.find(h => h.moment.cue === 'bump')!.moment;
    const tree = run.view().trees.find(t => t.index === run.state.hit)!;
    expect(bump.treeX).toBeCloseTo(tree.x, 9);
    expect(Math.abs(bump.x - tree.x)).toBeLessThan(tree.width / 2 + 0.05);
    expect(bump.y).toBeLessThan(tree.mid - tree.open / 2);
    expect(heard.map(h => h.moment.cue)).toEqual(['lift', 'leaves', 'bump']);
    expect(run.currentHud.tapToFly).toBe(true);
  });

  it('listening changes no state: the same flight with and without a listener ends identically', () => {
    const level = W11, engine = flightIn(courseFor(level, 5), level);
    let a = engine.create(5), b = engine.create(5);
    const heard: FlightCue[] = [];
    for (let i = 0; i < 30 * SECOND; i++) {
      const input = i % 70 === 0 ? { type: 'tap' as const } : { type: 'tick' as const };
      a = input.type === 'tap' ? engine.reduce(a, input) : engine.step(a, input, DT);
      b = hearing(heard, () => (input.type === 'tap' ? engine.reduce(b, input) : engine.step(b, input, DT)));
    }
    expect(b).toEqual(a);
    expect(heard.length).toBe(a.event);
  });
});

describe('where a moment happened', () => {
  it('keeps every cue of a hit\'s tick where the Islander touched the tree, not where the hit lifts them', () => {
    // A leaf brush on the leaf floor and a hit on the same tick; the hit leaves hearts and lifts to hover.
    const before = { x: 0.78, y: 0.031, phase: 'fly', hit: null, trees: [], first: 0 } as unknown as FlightState;
    const after = { x: 0.85, y: 0.553, phase: 'hover', hit: 0, trees: [], first: 0 } as unknown as FlightState;
    const [leaves, bump] = momentsOf(before, after, ['leaves', 'bump'], () => 0.85);
    expect(leaves).toMatchObject({ cue: 'leaves', x: 0.78, y: 0.031 });
    expect(bump).toMatchObject({ cue: 'bump', x: 0.78, y: 0.031, treeX: 0.85 });
    // Without a hit, a cue is where the tick left the Islander.
    const flown = { ...after, phase: 'fly', hit: null } as unknown as FlightState;
    expect(momentsOf(before, flown, ['leaves'], () => 0)[0]).toMatchObject({ x: 0.85, y: 0.553 });
  });
});
