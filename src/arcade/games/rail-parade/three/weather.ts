/**
 * The Home weather, drawn softly in the garden: a few small flecks of rain, snow, leaves or
 * fireflies, high above the lawn or low and out past the fence, so they never hide a square for long.
 * One instanced draw call at most; nothing at all for clear skies. Reduce Motion holds them still.
 */
import { InstancedMesh, Matrix4, Euler, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three';
import { ball, box, merge, type SceneMaterials } from '../../../kit3d/paint';
import type { WeatherKind } from './look';
import { FENCE_GAP, hash } from './pieces';

export const WEATHER_FLECKS = 18;
/** How far past the fence the fireflies above and below the garden hover, beyond their drift. */
const FIREFLY_CLEAR = 0.7;

const geometryFor = (kind: Exclude<WeatherKind, 'clear'>): BufferGeometry => {
  switch (kind) {
    case 'rain': return box(0.045, 0.5, 0.045, [0, 0, 0], '#D8ECFF');
    case 'snow': return ball(0.1, [0, 0, 0], '#FFFFFF', 6);
    case 'leaves': return merge([ball(0.15, [0, 0, 0], '#F0A548', 5, [1, 0.2, 0.55]), ball(0.08, [0.06, 0.008, 0], '#D9772F', 4, [1, 0.22, 0.5])]);
    case 'fireflies': return ball(0.08, [0, 0, 0], '#FFF0A0', 6);
  }
};

const _m = new Matrix4(), _p = new Vector3(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3(1, 1, 1);

export class WeatherField {
  readonly mesh: InstancedMesh | null;
  private readonly geometry: BufferGeometry | null;

  constructor(scene: Scene, materials: SceneMaterials, readonly kind: WeatherKind) {
    if (kind === 'clear') { this.mesh = null; this.geometry = null; return; }
    this.geometry = geometryFor(kind);
    // Fireflies glow; the rest are lit like everything else.
    this.mesh = new InstancedMesh(this.geometry, kind === 'fireflies' || kind === 'rain' ? materials.glow : materials.lit, WEATHER_FLECKS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  /** Lay the flecks out for this moment, over a garden `cols` × `rows`. */
  update(clock: number, cols: number, rows: number, reduceMotion: boolean): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const t = reduceMotion ? 0 : clock;
    const spanX = cols + 4, spanZ = rows + 6;
    for (let i = 0; i < WEATHER_FLECKS; i++) {
      const h = hash(i * 977 + 13);
      const fx = (h % 1000) / 1000, fz = ((h >>> 10) % 1000) / 1000, fy = ((h >>> 20) % 1000) / 1000;
      let x = (fx - 0.5) * spanX, z = (fz - 0.5) * spanZ - 1, y = 0;
      let rx = 0, ry = 0, rz = 0;
      switch (this.kind) {
        case 'rain': {
          const fall = (fy + t * 1.4) % 1;
          y = 4.2 - fall * 3.6; x += fall * 0.6; rz = -0.15;
          break;
        }
        case 'snow': {
          const fall = (fy + t * 0.12) % 1;
          y = 4.2 - fall * 3.4; x += Math.sin(t * 0.8 + i) * 0.4;
          break;
        }
        case 'leaves': {
          const fall = (fy + t * 0.09) % 1;
          y = 4 - fall * 3.2; x += Math.sin(t * 0.6 + i) * 0.8 + fall * 1.5;
          rx = t * 1.3 + i; rz = Math.sin(t + i) * 0.8;
          break;
        }
        case 'fireflies': {
          // Low and out past the fence, drifting gently. A third glow beside the garden (seen on a
          // wide screen), a third beyond the far fence and a third beyond the near one (seen on a
          // tall one), so every screen shows some and none ever hangs over a square.
          y = 0.5 + fy * 0.8 + Math.sin(t * 1.1 + i) * 0.12;
          const band = i % 3, driftX = Math.sin(t * 0.7 + i) * 0.25, driftZ = Math.cos(t * 0.5 + i * 1.7) * 0.25;
          if (band === 0) {
            const side = Math.floor(i / 3) % 2 ? 1 : -1;
            x = side * (cols / 2 + 0.7 + fx * 1.8) + driftX;
            z = (fz - 0.5) * (rows + 2) + driftZ;
          } else {
            // Far enough past the fence that even the highest firefly drawn at 65° stays off the lawn.
            const end = band === 1 ? -1 : 1;
            x = (fx - 0.5) * (cols + 1) + driftX;
            z = end * (rows / 2 + FENCE_GAP + FIREFLY_CLEAR + fz * 1.1) + driftZ;
          }
          break;
        }
        default:
          break;
      }
      _p.set(x, y, z);
      _q.setFromEuler(_e.set(rx, ry, rz));
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.count = WEATHER_FLECKS;
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(scene: Scene): void {
    if (this.mesh) { scene.remove(this.mesh); this.mesh.dispose(); }
    this.geometry?.dispose();
  }
}
