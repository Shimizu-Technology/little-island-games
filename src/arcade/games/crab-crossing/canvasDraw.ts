import type { Draw2D } from '../../../gamekit/draw2d';
import { CRAB_CAMERA, crabFraming, crabProject } from './camera';
import { crabHopHeight, crabLearning, crabPosition, waterLane, type Lane } from './engine';
import { crabCrashVisible, crabShape, type CrabRuntime } from './presentation';
import type { OutfitId } from '../../progress';

import type { CrabScene, CrabActor as Actor, CrabPoint } from './canvasScene';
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
function sortActors(actors: Actor[]) {
  'worklet';
  // Nearly sorted between frames; insertion sort needs no native sort scratch array.
  for (let i = 1; i < actors.length; i++) {
    const actor = actors[i]; let j = i - 1;
    while (j >= 0 && crabDepthOrder(actors[j], actor) > 0) { actors[j + 1] = actors[j]; j--; }
    actors[j + 1] = actor;
  }
}
/** Mutate private UI drawing scratch instead of allocating point/path input arrays. */
function anchor(out: CrabPoint, x: number, y: number, z = 0) {
  'worklet';
  out.x = CRAB_CAMERA.a * (x + .5) + CRAB_CAMERA.c * (y + .5);
  out.y = CRAB_CAMERA.b * (x + .5) + CRAB_CAMERA.d * (y + .5) - z;
  return out;
}
function quad(ctx: Draw2D, scene: CrabScene, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, color: string) {
  'worklet';
  const p = scene.points;
  p[0].x = ax; p[0].y = ay; p[1].x = bx; p[1].y = by;
  p[2].x = cx; p[2].y = cy; p[3].x = dx; p[3].y = dy;
  ctx.fillPolygon(p, color);
}
function tile(ctx: Draw2D, scene: CrabScene, x: number, y: number, w: number, d: number, z: number, thickness: number, top: string, front: string, side: string) {
  'worklet';
  const a = anchor(scene.anchors[0], x, y, z), b = anchor(scene.anchors[1], x + w, y, z);
  const c = anchor(scene.anchors[2], x + w, y + d, z), e = anchor(scene.anchors[3], x, y + d, z);
  if (thickness > 0) {
    quad(ctx, scene, e.x, e.y, c.x, c.y, c.x, c.y + thickness, e.x, e.y + thickness, front);
    quad(ctx, scene, b.x, b.y, c.x, c.y, c.x, c.y + thickness, b.x, b.y + thickness, side);
  }
  quad(ctx, scene, a.x, a.y, b.x, b.y, c.x, c.y, e.x, e.y, top);
}
/** Logical-pixel fonts avoid CoreText/Skia/Safari minimum-size clamping under world scale. */
function worldText(ctx: Draw2D, unit: number, text: string, x: number, y: number, size: number, color: string) {
  'worklet';
  ctx.save(); ctx.translate(x, y); ctx.scale(1 / unit, 1 / unit);
  ctx.fillText(text, 0, 0, Math.max(8, size * unit), color, 'center'); ctx.restore();
}
function viewportBand(scene: CrabScene, r: CrabRuntime, width: number, height: number, unit: number) {
  'worklet';
  const c = CRAB_CAMERA, det = c.a * c.d - c.b * c.c;
  let lo = Infinity, hi = -Infinity;
  for (let corner = 0; corner < 4; corner++) {
    const dx = ((corner % 2 ? width : 0) - width / 2 - r.shake.x) / unit;
    const dy = ((corner < 2 ? 0 : height) - height * .76 - r.shake.y) / unit;
    const row = r.camera.y + (-c.b * dx + c.a * dy) / det;
    lo = Math.min(lo, row); hi = Math.max(hi, row);
  }
  // One row covers slab depth, screen shake and subpixel rounding at every edge.
  scene.minRow = Math.floor(lo - 1); scene.maxRow = Math.ceil(hi + 1); scene.rowsDrawn = 0;
}
function rowSpan(scene: CrabScene, r: CrabRuntime, row: number, width: number, height: number, unit: number) {
  'worklet';
  const c = CRAB_CAMERA, dy = row - r.camera.y, margin = 1;
  const left = (-width / 2 - r.shake.x) / unit, right = (width / 2 - r.shake.x) / unit;
  const top = (-height * .76 - r.shake.y) / unit, bottom = (height * .24 - r.shake.y) / unit;
  scene.minX = Math.max(r.camera.x + (left - c.c * dy) / c.a - margin, r.camera.x + (bottom - c.d * dy) / c.b - margin);
  scene.maxX = Math.min(r.camera.x + (right - c.c * dy) / c.a + margin, r.camera.x + (top - c.d * dy) / c.b + margin);
}
function ground(ctx: Draw2D, r: CrabRuntime, row: number, lane: Lane | undefined, learning: boolean, reduced: boolean) {
  'worklet';
  const scene = r.scene, minX = scene.minX, maxX = scene.maxX;
  const water = learning ? row > 0 && row < 10 : !!lane && waterLane(lane), road = !!lane && !water;
  const meadow = row < 1 || row > 10, sand = !water && !road && !meadow;
  tile(ctx, scene, minX, row - .5, maxX - minX, .99, 0, water ? .08 : .19,
    water ? (row % 2 ? '#29BCC5' : '#38C8C7') : road ? '#657581' : meadow ? '#89BA73' : '#F4D390',
    water ? '#1B929F' : road ? '#465661' : meadow ? '#51845B' : '#C49A61', '#56736A');
  if (road) {
    tile(ctx, scene, minX, row + .37, maxX - minX, .10, .035, .09, '#EAD8AE', '#A3977F', '#918875');
    for (let x = Math.floor(minX / 1.8) * 1.8; x < maxX; x += 1.8) tile(ctx, scene, x, row - .06, .8, .045, .005, 0, '#F9E5B4', '#F9E5B4', '#F9E5B4');
  } else if (water) {
    for (let i = Math.floor((minX + 15) / 1.4); i <= Math.ceil((maxX + 15) / 1.4); i++) {
      const time = reduced ? 0 : r.clock;
      const x = -15 + i * 1.4 + Math.sin(time * .8 + row) * .13;
      const y = row - .32 + (((i * 7 + row * 3) % 5 + 5) % 5) * .13;
      const p = anchor(scene.anchors[4], x, y), q = anchor(scene.anchors[5], x + .3 + Math.sin(time * 2 + i) * .09, y);
      ctx.strokeLine(p.x, p.y, q.x, q.y, i % 3 ? '#91ECE0' : '#E2FFF1', .025);
    }
  } else {
    for (let i = Math.floor((minX + 12) / .78); i <= Math.ceil((maxX + 12) / .78); i++) {
      const x = -12 + i * .78, y = row - .3 + ((i * 7 % 5 + 5) % 5) * .13, p = anchor(scene.anchors[4], x, y);
      ctx.fillOval(p.x, p.y, .085, .035, meadow ? '#6B9C63' : '#DCB576');
      if (sand && i % 4 === 0) {
        ctx.fillOval(p.x, p.y - .015, .12, .075, '#FFF0C8');
        ctx.strokeLine(p.x + .02, p.y + .02, p.x + .07, p.y + .01, '#CB9F81', .012);
      }
    }
  }
}
function palm(ctx: Draw2D, scene: CrabScene, x: number, y: number) {
  'worklet';
  const p = anchor(scene.anchors[4], x, y);
  ctx.fillOval(p.x - .35, p.y - .04, 1.0, .22, '#416D6540');
  quad(ctx, scene, p.x - .09, p.y, p.x - .02, p.y - 1.5, p.x + .10, p.y - 1.7, p.x + .15, p.y, '#9F7248');
  ctx.strokeLine(p.x + .06, p.y - .12, p.x + .07, p.y - 1.48, '#D0A268', .065);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, dx = Math.cos(a) * .78, dy = Math.sin(a) * .30;
    quad(ctx, scene, p.x + .06, p.y - 1.58, p.x + dx * .62, p.y - 1.85 + dy, p.x + dx, p.y - 1.48 + dy, p.x + dx * .30, p.y - 1.50, i % 2 ? '#257C60' : '#56A868');
  }
  ctx.fillCircle(p.x + .02, p.y - 1.48, .09, '#BB874C');
  ctx.fillCircle(p.x + .17, p.y - 1.49, .08, '#E3B568');
}
function rock(ctx: Draw2D, scene: CrabScene, x: number, y: number) {
  'worklet';
  const p = anchor(scene.anchors[4], x, y);
  ctx.fillOval(p.x - .28, p.y - .03, .65, .17, '#396C6540');
  quad(ctx, scene, p.x - .32, p.y, p.x - .2, p.y - .35, p.x + .1, p.y - .43, p.x + .25, p.y + .02, '#829A94');
  quad(ctx, scene, p.x - .32, p.y, p.x - .2, p.y - .35, p.x + .1, p.y - .43, p.x + .02, p.y - .11, '#B7C4AB');
}
function home(ctx: Draw2D, r: CrabRuntime, x: number, unit: number) {
  'worklet';
  const p = anchor(r.scene.anchors[4], x, 0);
  ctx.fillOval(p.x - .5, p.y - .12, 1.1, .32, '#608D6145');
  ctx.fillOval(p.x - .48, p.y - .69, .96, .82, '#DDAE70');
  ctx.fillOval(p.x - .42, p.y - .71, .79, .66, '#FFDF99');
  ctx.fillRRect(p.x - .22, p.y - .35, .44, .42, .20, '#795649');
  ctx.fillOval(p.x - .17, p.y - .30, .34, .35, '#453F3C');
  worldText(ctx, unit, 'HOME', p.x, p.y - .43, .12, '#845F47');
  if (r.homes.includes(x)) {
    ctx.fillOval(p.x - .17, p.y - .21, .34, .22, '#F38A64');
    ctx.fillCircle(p.x - .08, p.y - .24, .04, '#FFF6D7'); ctx.fillCircle(p.x + .08, p.y - .24, .04, '#FFF6D7');
  }
}
function traffic(ctx: Draw2D, r: CrabRuntime, actor: Actor, reduced: boolean, unit: number) {
  'worklet';
  const scene = r.scene;
  const lane = actor.lane!, x = actor.x, y = actor.y, span = lane.span;
  const p = anchor(scene.anchors[4], x, y), water = waterLane(lane);
  if (water) {
    let dip = 0;
    for (const ring of r.ripples) if (!reduced && !ring.splash && ring.age < .5 && Math.abs(ring.y - y) < .1 && Math.abs(ring.x - x) < span / 2) dip = Math.max(dip, Math.sin(ring.age * Math.PI * 2) * .1);
    ctx.save(); ctx.translate(0, dip);
    tile(ctx, scene, x - span / 2, y - .28, span, .56, .035, .12, lane.kind === 'turtle' ? '#7BA66A' : '#C68D54', '#855E42', '#A17147');
    if (lane.kind === 'turtle') {
      for (let i = 0; i < 4; i++) {
        const a = anchor(scene.anchors[5], x - span / 2 + .4 + i * (span - .8) / 3, y);
        ctx.fillOval(a.x - .29, a.y - .27, .58, .36, '#397A65');
        ctx.fillOval(a.x - .19, a.y - .25, .36, .23, '#A9BE6C');
        ctx.fillCircle(a.x + .28 * Math.sign(lane.speed), a.y - .08, .1, '#629565');
      }
    } else if (lane.kind === 'island') {
      tile(ctx, scene, x - span / 2, y - .28, span, .56, .12, .16, '#95BF71', '#B68A60', '#97724E');
    } else {
      for (let i = 0; i < 3; i++) {
        const a = anchor(scene.anchors[5], x - span / 2 + .12, y - .20 + i * .16), b = anchor(scene.anchors[6], x + span / 2 - .12, y - .20 + i * .16);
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
  for (let side = -1; side <= 1; side += 2) {
    const dx = side * span * .31;
    const wheel = anchor(scene.anchors[5], x + dx, y + .22);
    ctx.fillOval(wheel.x - .10, wheel.y - .16, .20, .26, '#30444C');
    ctx.fillCircle(wheel.x, wheel.y - .025, .045, '#ACBBC0');
  }
  tile(ctx, scene, x - span * .48, y - .25, span * .96, .53, .22, .22, color, front, '#D3964E');
  tile(ctx, scene, x - span * (bus ? .39 : .1), y - .22, span * (bus ? .76 : .5), .44, bus ? .78 : .54, bus ? .56 : .32, '#F6D386', color, front);
  for (let i = 0; i < (bus ? 4 : 1); i++) {
    const a = anchor(scene.anchors[5], x - span * (bus ? .31 : .03) + i * span * .16, y + .24, bus ? .68 : .52);
    ctx.fillRRect(a.x - .07, a.y - .01, bus ? .19 : .30, bus ? .15 : .17, .025, '#395D68');
    ctx.strokeLine(a.x - .04, a.y + .01, a.x + .06, a.y + .01, '#ACDDE0', .025);
  }
  const nose = anchor(scene.anchors[5], x + Math.sign(lane.speed) * span * .45, y + .24, .24);
  ctx.fillRRect(nose.x - .06, nose.y, .12, .07, .02, '#FFF5C2');
  ctx.strokeLine(p.x - .3, p.y - .30, p.x + .3, p.y - .47, '#FFE9A6', .025);
  if (bus) worldText(ctx, unit, 'HÅFA ADAI', p.x, p.y + .11, .09, '#FFF3C2');
}
function hero(ctx: Draw2D, r: CrabRuntime, unit: number, reduced: boolean, outfit: OutfitId) {
  'worklet';
  const crash = crabCrashVisible(r), p = crash ? { x: r.crash.x, y: r.crash.y, arc: 0 } : crabPosition(r.state);
  const at = anchor(r.scene.anchors[4], p.x, p.y), lift = reduced || crash ? 0 : crabHopHeight(r.state);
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
  for (let eye = 0; eye < 2; eye++) {
    const x = eye ? .12 : -.13;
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
  const unit = crabCanvasUnit(width, height), learning = crabLearning(r.state), scene = r.scene;
  const camera = anchor(scene.anchors[6], r.camera.x, r.camera.y);
  const offsetX = width / 2 - camera.x * unit + r.shake.x, offsetY = height * .76 - camera.y * unit + r.shake.y;
  ctx.fillLinearRect(0, 0, width, height, 0, 0, 0, height, scene.colors);
  ctx.save(); ctx.translate(offsetX, offsetY); ctx.scale(unit, unit);
  viewportBand(scene, r, width, height, unit);
  for (let row = scene.minRow; row <= scene.maxRow; row++) {
    rowSpan(scene, r, row, width, height, unit);
    if (scene.minX >= scene.maxX) continue;
    let lane: Lane | undefined;
    for (let i = 0; i < scene.lanes.length; i++) if (scene.lanes[i].row === row) { lane = scene.lanes[i]; break; }
    ground(ctx, r, row, lane, learning, reduced); scene.rowsDrawn++;
  }
  for (const actor of scene.actors) {
    actor.visible = true;
    if (actor.kind === 'traffic') {
      const lane = actor.lane!, shift = (((lane.offset + r.state.travel * lane.speed) % lane.spacing) + lane.spacing) % lane.spacing;
      actor.x = shift + (actor.slot - 1) * lane.spacing;
      actor.visible = actor.x > -lane.span && actor.x < 9 + lane.span;
    } else if (actor.kind === 'hero') {
      const p = crabCrashVisible(r) ? r.crash : crabPosition(r.state);
      actor.x = p.x; actor.y = p.y + .02;
    } else if (actor.kind === 'stone') actor.correct = actor.slot === r.state.cursor && r.state.helper && actor.x === (r.state.level === 'endless' ? -1 : r.state.level.stones[actor.slot]);
  }
  sortActors(scene.actors);
  for (const actor of scene.actors) {
    if (!actor.visible) continue;
    const at = anchor(scene.anchors[6], actor.x, actor.y), sx = offsetX + at.x * unit, sy = offsetY + at.y * unit;
    const margin = (actor.lane?.span ?? 1) * unit;
    if (sx < -margin || sx > width + margin || sy < -unit || sy > height + unit * 2) continue;
    if (actor.kind === 'traffic') traffic(ctx, r, actor, reduced, unit);
    else if (actor.kind === 'palm') palm(ctx, scene, actor.x, actor.y);
    else if (actor.kind === 'rock') rock(ctx, scene, actor.x, actor.y);
    else if (actor.kind === 'home') home(ctx, r, actor.x, unit);
    else if (actor.kind === 'hero') hero(ctx, r, unit, reduced, outfit);
    else {
      tile(ctx, scene, actor.x - .43, actor.y - .38, .86, .76, .03, .14, actor.correct ? '#FFE09B' : '#FFF2CB', '#91B5A7', '#A8C3AE');
      worldText(ctx, unit, String(actor.number), at.x, at.y + .065, .34, '#305C60');
    }
  }
  if (!reduced) {
    for (const ring of r.ripples) if (ring.age < 1) {
      const at = anchor(scene.anchors[6], ring.x, ring.y);
      ctx.save(); ctx.translate(at.x, at.y); ctx.scale(1, .38); ctx.alpha((1 - ring.age) * .8);
      ctx.strokeCircle(0, 0, .2 + ring.age * (ring.splash ? 1.2 : .75), '#E4FFF2', .035);
      ctx.strokeCircle(.08, .03, .12 + ring.age * .6, '#AEF5E4', .025); ctx.restore();
    }
    const impact = anchor(scene.anchors[6], r.crash.x, r.crash.y);
    for (const particle of r.particles.particles) if (particle.life > 0) {
      // Horizontal velocity follows the ground plane; particle Y is true screen-vertical flight.
      ctx.save(); ctx.alpha(particle.life / particle.duration);
      const px = impact.x + (particle.x - r.crash.x), py = impact.y + particle.y - r.crash.y;
      if (particle.kind === 'debris') ctx.fillRect(px, py, particle.radius * 2, particle.radius, particle.color);
      else ctx.fillCircle(px, py, particle.radius, particle.color);
      ctx.restore();
    }
  }
  if (debug) {
    const at = anchor(scene.anchors[6], r.state.x, r.state.y);
    ctx.strokeRRect(at.x - .30, at.y - .22, .60, .44, .1, '#FF3366', .025);
  }
  ctx.restore();
}
