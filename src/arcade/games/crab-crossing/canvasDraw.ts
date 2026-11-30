import type { Draw2D, Point2D } from '../../../gamekit/draw2d';
import { crabFraming, crabProject } from './camera';
import { crabConfig, crabHopHeight, crabLanes, crabLearning, crabPosition, laneObjects, waterLane, type Lane } from './engine';
import { crabShape, type CrabRuntime } from './presentation';
import type { OutfitId } from '../../progress';

type Actor = { x: number; y: number; kind: 'hero' | 'palm' | 'rock' | 'home' | 'traffic' | 'stone'; lane?: Lane; number?: number; correct?: boolean };
export function crabCanvasUnit(width: number, height: number) {
  'worklet';
  return Math.min(crabFraming(width, height).unit, width / 9.6);
}
export function crabAnchor(x: number, y: number, z = 0) {
  'worklet';
  const p = crabProject(x + .5, y + .5);
  return { x: p.x, y: p.y - z };
}
/** Painter order uses world row Y, with stable X ties. Every actor remains upright. */
export function crabDepthOrder(a: { x: number; y: number }, b: { x: number; y: number }) {
  'worklet';
  return a.y - b.y || a.x - b.x;
}
function quad(ctx: Draw2D, points: Point2D[], color: string) {
  'worklet';
  ctx.fillPolygon(points, color);
}
function tile(ctx: Draw2D, x: number, y: number, w: number, d: number, z: number, thickness: number, top: string, front: string, side: string) {
  'worklet';
  const a = crabAnchor(x, y, z), b = crabAnchor(x + w, y, z);
  const c = crabAnchor(x + w, y + d, z), e = crabAnchor(x, y + d, z);
  quad(ctx, [e, c, { x: c.x, y: c.y + thickness }, { x: e.x, y: e.y + thickness }], front);
  quad(ctx, [b, c, { x: c.x, y: c.y + thickness }, { x: b.x, y: b.y + thickness }], side);
  quad(ctx, [a, b, c, e], top);
}
function ground(ctx: Draw2D, r: CrabRuntime, row: number, lane: Lane | undefined, learning: boolean, reduced: boolean) {
  'worklet';
  const water = learning ? row > 0 && row < 10 : !!lane && waterLane(lane), road = !!lane && !water;
  const meadow = row < 1 || row > 10, sand = !water && !road && !meadow;
  tile(ctx, -23, row - .5, 52, .99, 0, water ? .08 : .19,
    water ? (row % 2 ? '#29BCC5' : '#38C8C7') : road ? '#657581' : meadow ? '#89BA73' : '#F4D390',
    water ? '#1B929F' : road ? '#465661' : meadow ? '#51845B' : '#C49A61', '#56736A');
  if (road) {
    tile(ctx, -23, row + .37, 52, .10, .035, .09, '#EAD8AE', '#A3977F', '#918875');
    for (let x = -20; x < 26; x += 1.8) tile(ctx, x, row - .06, .8, .045, .005, 0, '#F9E5B4', '#F9E5B4', '#F9E5B4');
  } else if (water) {
    for (let i = 0; i < 30; i++) {
      const time = reduced ? 0 : r.clock;
      const x = -15 + i * 1.4 + Math.sin(time * .8 + row) * .13;
      const y = row - .32 + ((i * 7 + row * 3) % 5) * .13;
      const p = crabAnchor(x, y), q = crabAnchor(x + .3 + Math.sin(time * 2 + i) * .09, y);
      ctx.strokeLine(p.x, p.y, q.x, q.y, i % 3 ? '#91ECE0' : '#E2FFF1', .025);
    }
  } else {
    for (let i = 0; i < 40; i++) {
      const x = -12 + i * .78, y = row - .3 + (i * 7 % 5) * .13, p = crabAnchor(x, y);
      ctx.fillOval(p.x, p.y, .085, .035, meadow ? '#6B9C63' : '#DCB576');
      if (sand && i % 4 === 0) {
        ctx.fillOval(p.x, p.y - .015, .12, .075, '#FFF0C8');
        ctx.strokeLine(p.x + .02, p.y + .02, p.x + .07, p.y + .01, '#CB9F81', .012);
      }
    }
  }
}
function palm(ctx: Draw2D, x: number, y: number) {
  'worklet';
  const p = crabAnchor(x, y);
  ctx.fillOval(p.x - .35, p.y - .04, 1.0, .22, '#416D6540');
  quad(ctx, [{ x: p.x - .09, y: p.y }, { x: p.x - .02, y: p.y - 1.5 }, { x: p.x + .10, y: p.y - 1.7 }, { x: p.x + .15, y: p.y }], '#9F7248');
  ctx.strokeLine(p.x + .06, p.y - .12, p.x + .07, p.y - 1.48, '#D0A268', .065);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, dx = Math.cos(a) * .78, dy = Math.sin(a) * .30;
    quad(ctx, [{ x: p.x + .06, y: p.y - 1.58 }, { x: p.x + dx * .62, y: p.y - 1.85 + dy }, { x: p.x + dx, y: p.y - 1.48 + dy }, { x: p.x + dx * .30, y: p.y - 1.50 }], i % 2 ? '#257C60' : '#56A868');
  }
  ctx.fillCircle(p.x + .02, p.y - 1.48, .09, '#BB874C');
  ctx.fillCircle(p.x + .17, p.y - 1.49, .08, '#E3B568');
}
function rock(ctx: Draw2D, x: number, y: number) {
  'worklet';
  const p = crabAnchor(x, y);
  ctx.fillOval(p.x - .28, p.y - .03, .65, .17, '#396C6540');
  quad(ctx, [{ x: p.x - .32, y: p.y }, { x: p.x - .2, y: p.y - .35 }, { x: p.x + .1, y: p.y - .43 }, { x: p.x + .34, y: p.y - .18 }, { x: p.x + .25, y: p.y + .02 }], '#829A94');
  quad(ctx, [{ x: p.x - .32, y: p.y }, { x: p.x - .2, y: p.y - .35 }, { x: p.x + .1, y: p.y - .43 }, { x: p.x + .02, y: p.y - .11 }], '#B7C4AB');
}
function home(ctx: Draw2D, r: CrabRuntime, x: number) {
  'worklet';
  const p = crabAnchor(x, 0);
  ctx.fillOval(p.x - .5, p.y - .12, 1.1, .32, '#608D6145');
  ctx.fillOval(p.x - .48, p.y - .69, .96, .82, '#DDAE70');
  ctx.fillOval(p.x - .42, p.y - .71, .79, .66, '#FFDF99');
  ctx.fillRRect(p.x - .22, p.y - .35, .44, .42, .20, '#795649');
  ctx.fillOval(p.x - .17, p.y - .30, .34, .35, '#453F3C');
  ctx.fillText('HOME', p.x, p.y - .43, .12, '#845F47', 'center');
  if (r.homes.includes(x)) {
    ctx.fillOval(p.x - .17, p.y - .21, .34, .22, '#F38A64');
    ctx.fillCircle(p.x - .08, p.y - .24, .04, '#FFF6D7'); ctx.fillCircle(p.x + .08, p.y - .24, .04, '#FFF6D7');
  }
}
function traffic(ctx: Draw2D, r: CrabRuntime, actor: Actor, reduced: boolean) {
  'worklet';
  const lane = actor.lane!, x = actor.x, y = actor.y, span = lane.span;
  const p = crabAnchor(x, y), water = waterLane(lane);
  if (water) {
    let dip = 0;
    for (const ring of r.ripples) if (!reduced && !ring.splash && ring.age < .5 && Math.abs(ring.y - y) < .1 && Math.abs(ring.x - x) < span / 2) dip = Math.max(dip, Math.sin(ring.age * Math.PI * 2) * .1);
    ctx.save(); ctx.translate(0, dip);
    tile(ctx, x - span / 2, y - .28, span, .56, .035, .12, lane.kind === 'turtle' ? '#7BA66A' : '#C68D54', '#855E42', '#A17147');
    if (lane.kind === 'turtle') {
      for (let i = 0; i < 4; i++) {
        const a = crabAnchor(x - span / 2 + .4 + i * (span - .8) / 3, y);
        ctx.fillOval(a.x - .29, a.y - .27, .58, .36, '#397A65');
        ctx.fillOval(a.x - .19, a.y - .25, .36, .23, '#A9BE6C');
        ctx.fillCircle(a.x + .28 * Math.sign(lane.speed), a.y - .08, .1, '#629565');
      }
    } else if (lane.kind === 'island') {
      tile(ctx, x - span / 2, y - .28, span, .56, .12, .16, '#95BF71', '#B68A60', '#97724E');
    } else {
      for (let i = 0; i < 3; i++) {
        const a = crabAnchor(x - span / 2 + .12, y - .20 + i * .16), b = crabAnchor(x + span / 2 - .12, y - .20 + i * .16);
        ctx.strokeLine(a.x, a.y - .04, b.x, b.y - .04, i % 2 ? '#E3B275' : '#98663D', .028);
      }
      ctx.fillOval(p.x - .22, p.y - .12, .31, .08, '#93643E');
    }
    ctx.restore(); return;
  }
  const bus = lane.kind === 'bus', bike = lane.kind === 'bike';
  const color = bus ? '#EFBB53' : bike ? '#E27E72' : '#E47E61';
  const front = bus ? '#C77D3B' : '#AB5149';
  ctx.fillOval(p.x - span * .48, p.y - .04, span * .94, .26, '#233F4840');
  // Raised chassis, dark wheels, a separately extruded cabin and a sunlit roof.
  for (const dx of [-span * .31, span * .31]) {
    const wheel = crabAnchor(x + dx, y + .22);
    ctx.fillOval(wheel.x - .10, wheel.y - .16, .20, .26, '#30444C');
    ctx.fillCircle(wheel.x, wheel.y - .025, .045, '#ACBBC0');
  }
  tile(ctx, x - span * .48, y - .25, span * .96, .53, .22, .22, color, front, '#D3964E');
  tile(ctx, x - span * (bus ? .39 : .1), y - .22, span * (bus ? .76 : .5), .44, bus ? .64 : .54, .32, '#F6D386', color, front);
  for (let i = 0; i < (bus ? 4 : 1); i++) {
    const a = crabAnchor(x - span * (bus ? .31 : .03) + i * span * .16, y + .24, .52);
    ctx.fillRRect(a.x - .07, a.y - .01, bus ? .19 : .30, .17, .025, '#395D68');
    ctx.strokeLine(a.x - .04, a.y + .01, a.x + .06, a.y + .01, '#ACDDE0', .025);
  }
  const nose = crabAnchor(x + Math.sign(lane.speed) * span * .45, y + .24, .24);
  ctx.fillRRect(nose.x - .06, nose.y, .12, .07, .02, '#FFF5C2');
  ctx.strokeLine(p.x - .3, p.y - .30, p.x + .3, p.y - .47, '#FFE9A6', .025);
  if (bus) ctx.fillText('HÅFA ADAI', p.x, p.y - .08, .09, '#FFF3C2', 'center');
}
function hero(ctx: Draw2D, r: CrabRuntime, unit: number, reduced: boolean, outfit: OutfitId) {
  'worklet';
  const crash = r.crash.age < .72, p = crash ? { x: r.crash.x, y: r.crash.y, arc: 0 } : crabPosition(r.state);
  const at = crabAnchor(p.x, p.y), lift = reduced || crash ? 0 : crabHopHeight(r.state);
  if (!reduced && !crash && !r.state.hop) for (const ring of r.ripples) {
    if (!ring.splash && ring.age < .5 && ring.y === p.y && Math.abs(ring.x - p.x) < .6) at.y += Math.sin(ring.age * Math.PI * 2) * .1;
  }
  ctx.save(); ctx.alpha(.28 - lift * .20);
  ctx.fillOval(at.x - .29 + lift * .08, at.y - .08 + lift * .04, .60 - lift * .24, .20 - lift * .05, '#234D51'); ctx.restore();
  if (crash && r.crash.splash && r.crash.age > .45) return;
  const shape = crabShape(r, reduced);
  ctx.save(); ctx.translate(at.x, at.y - lift + (crash && r.crash.splash ? r.crash.age * .5 : 0));
  ctx.scale(shape.x, shape.y);
  if (crash && r.crash.splash) ctx.alpha(1 - r.crash.age);
  // Legs, claws, shell and eye stalks have independent silhouettes at phone sizes.
  const lookX = r.facing === 'left' ? -.08 : r.facing === 'right' ? .08 : 0;
  const lookY = r.facing === 'up' ? -.035 : .02;
  for (let i = 0; i < 3; i++) {
    const leg = .02 + i * .07, sway = r.state.hop ? (i % 2 ? -.04 : .04) : 0;
    ctx.strokeLine(-.16, -leg, -.34, .025 + sway - leg * .15, '#C45B44', .055);
    ctx.strokeLine(.16, -leg, .34, .025 - sway - leg * .15, '#C45B44', .055);
  }
  ctx.fillOval(-.25, -.29, .5, .32, '#E77850');
  ctx.fillCircle(.06 - lookX * .4, -.37, .235, '#8F563E');
  ctx.fillCircle(.035 - lookX * .4, -.40, .215, '#E7AE69');
  ctx.strokeCircle(.035 - lookX * .4, -.40, .137, '#B9794B', .035);
  ctx.strokeCircle(.05 - lookX * .4, -.40, .065, '#B9794B', .03);
  ctx.fillOval(-.34 + lookX, -.31, .18, .19, '#F28C65');
  ctx.fillOval(.19 + lookX, -.31, .18, .19, '#F28C65');
  ctx.strokeLine(-.24 + lookX, -.30, -.24 + lookX, -.22, '#AB4E40', .025);
  ctx.strokeLine(.28 + lookX, -.30, .28 + lookX, -.22, '#AB4E40', .025);
  for (const x of [-.13, .12]) {
    ctx.strokeLine(x, -.22, x + lookX, -.45 + lookY, '#D4644E', .06);
    ctx.fillCircle(x + lookX, -.44 + lookY, .075, '#FFF4D8');
    ctx.fillCircle(x + lookX * 1.3, -.445 + lookY, .036, '#243F48');
    ctx.fillCircle(x - .012 + lookX * 1.3, -.458 + lookY, .010, '#FFFFFF');
  }
  ctx.strokeLine(-.045, -.18, .045, -.18, '#9C4E43', .018);
  if (outfit !== 'island') {
    const accent = outfit === 'sunhat' ? '#FFDA78' : outfit === 'explorer' ? '#A3F5E0' : '#E3BEFE';
    ctx.fillCircle(.15, -.39, .065, accent);
    ctx.fillCircle(.15, -.39, .026, '#FFF3C8');
  }
  // Keep debug legibility in logical pixels independent of game scale.
  void unit;
  ctx.restore();
}
export function drawCrabWorld(ctx: Draw2D, width: number, height: number, r: CrabRuntime, reduced: boolean, outfit: OutfitId, debug = false) {
  'worklet';
  const unit = crabCanvasUnit(width, height), learning = crabLearning(r.state), lanes = crabLanes(r.state);
  const camera = crabAnchor(r.camera.x, r.camera.y);
  ctx.fillLinearRect(0, 0, width, height, 0, 0, 0, height, ['#9EDDD0', '#59B4B0']);
  ctx.save();
  ctx.translate(width / 2 - camera.x * unit + r.shake.x, height * .76 - camera.y * unit + r.shake.y);
  ctx.scale(unit, unit);
  for (let row = -18; row < 34; row++) ground(ctx, r, row, lanes.find(l => l.row === row), learning, reduced);
  const actors: Actor[] = [];
  for (const lane of lanes) for (const x of laneObjects(lane, r.state.travel)) actors.push({ x, y: lane.row, kind: 'traffic', lane });
  for (const x of [1, 4, 7]) actors.push({ x, y: 0, kind: 'home' });
  for (const y of [0, 5, 10, 12]) for (const x of [-1.3, 9.5]) actors.push({ x, y, kind: y % 2 ? 'rock' : 'palm' });
  if (learning) {
    const config = crabConfig(r.state);
    for (let i = 0; i < config.numbers.length; i++) for (let j = 0; j < 2; j++) actors.push({
      x: j ? (config.stones[i] + 3) % 9 : config.stones[i], y: 9 - i, kind: 'stone',
      number: config.numbers[i] + (j ? config.numbers[i] === 1 ? 2 : 1 : 0), correct: !j && i === r.state.cursor && r.state.helper,
    });
  }
  const p = r.crash.age < .72 ? r.crash : crabPosition(r.state);
  actors.push({ x: p.x, y: p.y + .02, kind: 'hero' });
  actors.sort(crabDepthOrder);
  for (const actor of actors) {
    if (actor.kind === 'traffic') traffic(ctx, r, actor, reduced);
    else if (actor.kind === 'palm') palm(ctx, actor.x, actor.y);
    else if (actor.kind === 'rock') rock(ctx, actor.x, actor.y);
    else if (actor.kind === 'home') home(ctx, r, actor.x);
    else if (actor.kind === 'hero') hero(ctx, r, unit, reduced, outfit);
    else {
      tile(ctx, actor.x - .43, actor.y - .38, .86, .76, .03, .14, actor.correct ? '#FFE09B' : '#FFF2CB', '#91B5A7', '#A8C3AE');
      const at = crabAnchor(actor.x, actor.y);
      ctx.fillText(String(actor.number), at.x, at.y + .065, .34, '#305C60', 'center');
    }
  }
  if (!reduced) {
    for (const ring of r.ripples) if (ring.age < 1) {
      const at = crabAnchor(ring.x, ring.y);
      ctx.save(); ctx.translate(at.x, at.y); ctx.scale(1, .38); ctx.alpha((1 - ring.age) * .8);
      ctx.strokeCircle(0, 0, .2 + ring.age * (ring.splash ? 1.2 : .75), '#E4FFF2', .035);
      ctx.strokeCircle(.08, .03, .12 + ring.age * .6, '#AEF5E4', .025); ctx.restore();
    }
    for (const particle of r.particles.particles) if (particle.life > 0) {
      // Horizontal velocity follows the ground plane; particle Y is true screen-vertical flight.
      const at = crabAnchor(r.crash.x, r.crash.y);
      ctx.save(); ctx.alpha(particle.life / particle.duration);
      const px = at.x + (particle.x - r.crash.x), py = at.y + particle.y - r.crash.y;
      if (particle.kind === 'debris') ctx.fillRect(px, py, particle.radius * 2, particle.radius, particle.color);
      else ctx.fillCircle(px, py, particle.radius, particle.color);
      ctx.restore();
    }
  }
  if (debug) {
    const at = crabAnchor(r.state.x, r.state.y);
    ctx.strokeRRect(at.x - .30, at.y - .22, .60, .44, .1, '#FF3366', .025);
  }
  ctx.restore();
}
