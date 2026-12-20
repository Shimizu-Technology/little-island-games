import { Group, Mesh } from 'three';
import { contactShadow, contactShadowDisc, outlined, type SceneMaterials } from '../../../kit3d/paint';
import { isLearning, type RunState } from '../track/engine';
import { crabBody, crabClaw, crabFinger, crabLegs } from './props';

/**
 * Where the crab runs, in metres from the runner (+z is toward the camera). It stays beside the runner,
 * on the side with more of the track, because straight behind is under the bottom edge of the screen:
 * the lowest ground in view is 2.1 m back upright and .9 m back on a wide screen.
 */
export const CHASE = {
  scale: .54, beside: 1.08,
  near: { tall: 1, wide: .42 },
  /** The run's opening chase hangs back a little, so a hit still brings the crab closer. */
  opening: .75, openingSeconds: 3.3,
  /** For the last of its time the crab tires: it slips back this far, its claws sink and its legs slow. */
  tiredSeconds: 2, tiredBack: 1,
  away: 9, chargeRate: 7, dropRate: 2.2,
  /** The grab: long enough to read and laugh at, short enough to finish before a lost run's results. */
  grabSeconds: .85, grabBeside: .62, grabBack: .42,
} as const;

/** The coconut crab that closes in after a hit, tires and drops back, or grabs the runner on a second hit. */
export class Chaser {
  readonly root = new Group();
  private legs: Group[] = [];
  private claws: Group[] = [];
  private fingers: Group[] = [];
  private back: number = CHASE.away;
  private beside: number = CHASE.beside;
  private side = 1;
  private floor = 0;
  private clock = 0;
  private lastCaught = -1;
  /** Seconds left of the grab, on frame time so a grab that ends the run still plays out. */
  private grab = 0;

  constructor(mats: SceneMaterials) {
    const crab = this.root;
    outlined(crab, crabBody(), mats, .03);
    for (let gait = 0; gait < 2; gait++) {
      const g = new Group(); g.position.y = .75; g.add(new Mesh(crabLegs(gait), mats.lit));
      crab.add(g); this.legs.push(g);
    }
    const claw = crabClaw(), finger = crabFinger();
    for (const side of [-1, 1]) {
      const g = new Group(), f = new Group();
      g.position.set(side * .92, 1.05, -.4); g.scale.x = -side;
      f.position.set(.16, .92, 0);
      g.add(new Mesh(claw, mats.lit)); f.add(new Mesh(finger, mats.lit)); g.add(f);
      crab.add(g); this.claws.push(g); this.fingers.push(f);
    }
    crab.add(contactShadow(contactShadowDisc(1.15, 18).translate(0, .03, 0), mats.shadow));
    crab.scale.setScalar(CHASE.scale);
    crab.visible = false;
  }

  /** 0 to 1: how firmly the crab has hold of the runner. */
  get hold() { return Math.min(1, this.grab * 6, (CHASE.grabSeconds - this.grab) * 9); }
  /** 1 through the grab, falling to 0 as the crab lets go. */
  get lettingGo() { return Math.min(1, this.grab * 6); }
  get grabbing() { return this.grab > 0; }

  update(s: RunState, dt: number, wide: boolean, reduced: boolean) {
    if (isLearning(s)) { this.root.visible = false; return; }
    if (this.lastCaught >= 0 && s.caught > this.lastCaught) this.grab = CHASE.grabSeconds;
    this.lastCaught = s.caught;
    // When the run is over the crab keeps hold; otherwise it lets go and drops back.
    this.grab = Math.max(s.status === 'stumbled' && this.grab > 0 ? Math.min(this.grab, CHASE.grabSeconds / 2) : 0, this.grab - dt);
    // Nothing holds on to a runner on a kite.
    if (s.kite > 0) this.grab = 0;
    this.clock += dt;

    const held = this.grab > 0, close = s.wobble > 0 && s.kite <= 0, opening = !close && s.status === 'playing' && s.time < CHASE.openingSeconds;
    const tired = close ? Math.max(0, 1 - s.wobble / CHASE.tiredSeconds) : 0;
    const near = wide ? CHASE.near.wide : CHASE.near.tall;
    const back = held ? CHASE.grabBack : close ? near + tired * CHASE.tiredBack : opening ? near + CHASE.opening : CHASE.away;
    this.back += (back - this.back) * Math.min(1, dt * (back < this.back ? CHASE.chargeRate * (held ? 2 : 1) : CHASE.dropRate));
    this.beside += ((held ? CHASE.grabBeside : CHASE.beside) - this.beside) * Math.min(1, dt * 12);
    // In a side lane the crab takes the inner side; in the middle, the side away from what was just bumped.
    const side = s.lane === 0 ? 1 : s.lane === 2 ? -1 : s.bounce ? -Math.sign(s.bounce) : this.side < 0 ? -1 : 1;
    this.side += (side - this.side) * Math.min(1, dt * 9);

    // Down off a roof, or up a ramp, without a jump cut.
    this.floor += (s.support - this.floor) * Math.min(1, dt * 14);
    const root = this.root, excited = held ? 1 : close ? 1 - tired : .35;
    root.visible = this.back < CHASE.away - 1.5;
    if (!root.visible) return;
    const trot = this.clock * (14 + excited * 12), hop = reduced ? 0 : Math.abs(Math.sin(trot * .5)) * .05 * (1 + excited);
    root.position.set(s.x + this.side * this.beside, this.floor + hop, this.back);
    // It turns in toward the runner, and leans in for the grab.
    root.rotation.set(held ? -.12 : 0, this.side * (held ? .75 : .28), reduced ? 0 : Math.sin(trot * .5) * .05);
    for (let i = 0; i < 2; i++) {
      const way = i ? 1 : -1;
      this.legs[i].rotation.x = Math.sin(trot) * way * .3;
      this.legs[i].position.y = .75 + Math.max(0, Math.cos(trot) * way) * .1;
      // Claws high while it is close, sinking as it tires, forward around the runner for the grab.
      const wave = reduced ? 0 : Math.sin(this.clock * 7 + i * Math.PI) * .16 * excited;
      this.claws[i].rotation.set(held ? -1.05 : -.2 - (1 - excited) * 1.5 + wave, 0, way * (held ? .25 : -.22));
      this.fingers[i].rotation.z = held ? 0 : reduced ? -.35 : -.3 - .25 * Math.sin(this.clock * 9 + i * 2) * excited;
    }
  }
}
