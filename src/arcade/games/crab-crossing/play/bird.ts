/**
 * The idle bird (spec: Idle): a frigatebird, with its long bent wings, forked tail and red throat,
 * hangs on the wind beside an Islander who has stood on a rest strip for 8 seconds without any input,
 * and says "Hop!". It keeps to their left and behind, so it never hides the next square forward or
 * what is coming along it. It only looks at the round, so nothing in the game changes. Any input sends it away at
 * once, it comes at most every 20 seconds, and it never comes to a counting level. With Reduce
 * Motion it hangs still beside its "Hop!".
 */
import { ExtrudeGeometry, Group, Matrix4, Mesh, Quaternion, Shape, TorusGeometry, Vector3, type BufferGeometry, type Scene } from 'three';
import { ball, box, cone, inflate, merge, paint, rbox, type SceneMaterials } from '../../../kit3d/paint';
import { cameraPose, CENTER_COLUMN } from '../three/camera';

export const BIRD_AFTER = 8;
export const BIRD_EVERY = 20;
/** Seconds a visit lasts. */
export const BIRD_SECONDS = 5;

/** When the bird is there. Pure: seconds standing still in, seconds into the visit out (null when away). */
export class IdleBirdClock {
  private still = 0;
  private clock = 0;
  private last = -Infinity;
  private visit: number | null = null;
  /** `waiting`: in play, standing on a rest strip, not a counting level. `idle`: seconds since the child's last input. */
  step(waiting: boolean, idle: number, dt: number): number | null {
    this.clock += dt;
    this.still = waiting ? Math.min(this.still + dt, idle) : 0;
    if (this.still < BIRD_AFTER) this.visit = null;
    else if (this.visit !== null) this.visit = this.visit + dt < BIRD_SECONDS ? this.visit + dt : null;
    else if (this.clock - this.last >= BIRD_EVERY) {
      this.last = this.clock;
      this.visit = 0;
    }
    return this.visit;
  }
}

const C = { back: '#2B2A38', wing: '#3A394C', tip: '#23222E', throat: '#E8402F', bill: '#C9D3D8', eye: '#FFFDF8', pupil: '#14131A', cloud: '#FFFBEF', word: '#14424D' } as const;

/** Facing -z, wings along x, about 1.7 squares from tip to tip. */
function birdBody(): BufferGeometry {
  return merge([
    ball(0.13, [0, 0, 0.02], C.back, 10, [0.82, 0.78, 1.75]),
    ball(0.1, [0, 0.05, -0.24], C.back, 10, [0.95, 0.95, 1.1]),
    // The male's red throat, puffed up.
    ball(0.092, [0, -0.06, -0.22], C.throat, 10, [0.95, 1, 1.1]),
    cone(0.03, 0.2, [0, 0.035, -0.42], C.bill, 6, [-Math.PI / 2, 0, 0]),
    ball(0.02, [0, 0.005, -0.515], C.bill, 6),
    ...[-1, 1].flatMap((side) => [
      ball(0.03, [side * 0.075, 0.085, -0.28], C.eye, 8),
      ball(0.017, [side * 0.094, 0.09, -0.295], C.pupil, 6),
      // The forked tail.
      box(0.045, 0.02, 0.36, [side * 0.075, 0, 0.36], C.tip, [0, side * 0.26, 0]),
    ]),
  ]);
}
/** One wing from the shoulder out: forward to the wrist, then swept back to a point. `side` 1 is toward +x. */
function birdWing(side: -1 | 1): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, 0.1);
  s.lineTo(side * 0.36, 0.2);
  s.lineTo(side * 0.86, -0.2);
  s.lineTo(side * 0.42, 0.02);
  s.lineTo(side * 0.2, -0.04);
  s.lineTo(0, -0.1);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false, steps: 1 });
  // Drawn in x and y; laid flat so that up in the drawing is forward.
  return merge([paint(g.rotateX(-Math.PI / 2), C.wing)]);
}
/** The cloud that holds the word, facing +z. */
const hopCloud = () =>
  merge([
    rbox(1.3, 0.56, 0.08, [0, 0, 0], C.cloud, 0.04),
    ball(0.12, [-0.22, -0.3, 0], C.cloud, 10, [1, 1, 0.35]),
    ball(0.06, [-0.3, -0.45, 0], C.cloud, 8, [1, 1, 0.5]),
  ]);
/** "Hop!" in round solid letters, just in front of it. */
function hopWord(): BufferGeometry {
  const z = 0.075,
    ring = (x: number, y: number) => paint(new TorusGeometry(0.088, 0.036, 6, 14).translate(x, y, z), C.word);
  return merge([
    box(0.075, 0.38, 0.06, [-0.45, 0.03, z], C.word),
    box(0.075, 0.38, 0.06, [-0.23, 0.03, z], C.word),
    box(0.2, 0.07, 0.06, [-0.34, 0.03, z], C.word),
    ring(-0.03, -0.035),
    box(0.07, 0.32, 0.06, [0.17, -0.09, z], C.word),
    ring(0.25, -0.035),
    box(0.08, 0.24, 0.06, [0.47, 0.1, z], C.word),
    ball(0.047, [0.47, -0.12, z], C.word, 8),
  ]);
}

/**
 * Where they sit on the screen, in world units right of and above the Islander's feet. On the left a
 * row runs uphill, away from them, so there is room below the row ahead; the arrows are on the right.
 */
const CLOUD_AT = { x: -1.15, y: 0.07 };
const BIRD_AT = { x: -0.95, y: -0.68 };
/** Nearer the camera than any palm or boulder beside the Islander. */
const IN_FRONT = 4;
/** The bird comes in from this far off and goes back the same way, low and to the left. */
const FAR_OFF = { x: -5, y: -0.6 };
/** Turned a little toward the child, so the red throat shows; and how far it turns to fly off. */
const HEADING = -2.2;
const TURN_AWAY = -2.1;
/** Seconds to come in and to leave. */
const ARRIVE = 0.7;

export class IdleBird {
  readonly clock = new IdleBirdClock();
  readonly root = new Group();
  private readonly bird = new Group();
  private readonly wings: Group[] = [];
  private readonly cloud = new Group();
  private readonly geometries: BufferGeometry[] = [];

  constructor(scene: Scene, private readonly materials: Pick<SceneMaterials, 'lit' | 'ink' | 'glow'>) {
    this.add(this.bird, birdBody(), 0.014);
    for (const side of [-1, 1] as const) {
      const wing = new Group();
      wing.position.set(side * 0.06, 0.03, -0.02);
      this.add(wing, birdWing(side), 0.012);
      this.wings.push(wing);
      this.bird.add(wing);
    }
    // Self-lit, so the word reads the same in every world's light. The line goes round the cloud, not the letters.
    const cloud = hopCloud();
    this.add(this.cloud, merge([cloud.clone(), hopWord()]), 0.03, true, cloud);
    // The view's angle never changes, so the cloud is turned to face it once.
    const pose = cameraPose({ camRow: 0, camCol: CENTER_COLUMN, retreating: false }, 1, 1);
    this.cloud.quaternion.copy(new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(new Vector3(...pose.position), new Vector3(...pose.target), new Vector3(0, 1, 0))));
    this.root.add(this.bird, this.cloud);
    this.root.visible = false;
    scene.add(this.root);
  }

  private add(to: Group, geo: BufferGeometry, ink: number, glow = false, lined = geo) {
    const line = inflate(lined, ink);
    if (lined !== geo) lined.dispose();
    this.geometries.push(geo, line);
    to.add(new Mesh(geo, glow ? this.materials.glow : this.materials.lit), new Mesh(line, this.materials.ink));
  }

  /** One drawn frame, with the Islander's square. */
  update(waiting: boolean, idle: number, row: number, col: number, dt: number, reduced: boolean) {
    const t = this.clock.step(waiting, idle, dt);
    this.root.visible = t !== null;
    if (t === null) return;
    this.root.position.set(col - CENTER_COLUMN, 0, -row);
    if (reduced) {
      this.place(this.bird, BIRD_AT.x, BIRD_AT.y);
      this.bird.rotation.set(0.5, HEADING, 0.15, 'YXZ');
      for (let i = 0; i < 2; i++) this.wings[i].rotation.z = (i ? 1 : -1) * 0.12;
      this.place(this.cloud, CLOUD_AT.x, CLOUD_AT.y);
      this.cloud.visible = true;
      this.cloud.scale.setScalar(1);
      return;
    }
    const near = Math.min(1, t / ARRIVE, (BIRD_SECONDS - t) / ARRIVE),
      away = (1 - near) * (1 - near),
      leaving = Math.max(0, Math.min(1, (t - BIRD_SECONDS + ARRIVE) / (ARRIVE * 0.6))),
      pop = Math.max(0, Math.min(1, (t - 0.35) / 0.2, (BIRD_SECONDS - 0.2 - t) / 0.2));
    this.place(this.bird, BIRD_AT.x + away * FAR_OFF.x + Math.sin(t * 1.3) * 0.06, BIRD_AT.y + away * FAR_OFF.y + Math.sin(t * 2.3) * 0.05);
    // Nose up into the wind, rocking a little.
    this.bird.rotation.set(0.5, HEADING + leaving * TURN_AWAY, 0.15 + Math.sin(t * 1.9) * 0.1, 'YXZ');
    // Mostly gliding, with a few slow beats.
    const beat = Math.sin(t * 9) * 0.34 * Math.max(0, Math.sin(t * 1.7));
    for (let i = 0; i < 2; i++) this.wings[i].rotation.z = (i ? 1 : -1) * (0.1 + beat);
    this.place(this.cloud, CLOUD_AT.x, CLOUD_AT.y + Math.sin(t * 4) * 0.03);
    this.cloud.visible = pop > 0;
    this.cloud.scale.setScalar(Math.max(0.001, pop * (1 + 0.1 * Math.sin(pop * Math.PI))));
  }

  /** Put a part this far right of and above the Islander's feet, as the screen shows it. */
  private place(part: Group, right: number, up: number) {
    part.position.set(right, up, IN_FRONT).applyQuaternion(this.cloud.quaternion);
  }

  dispose() {
    this.root.removeFromParent();
    for (const g of this.geometries) g.dispose();
  }
}
