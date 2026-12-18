/**
 * The steady outline the Islander wears while protected with Reduce Motion, instead of blinking
 * (spec: Controls and access, Reduce Motion). The rig already draws a thin dark line as the back
 * faces of a slightly larger copy; the outline is those same shapes pushed further out in a bright
 * colour, so it adds no draw call and no triangle. They sit a little further from the camera than
 * the body, so the line runs round the Islander and not across them.
 */
import { BackSide, MeshBasicMaterial, type Material, type Mesh, type Object3D } from 'three';

export const OUTLINE_COLOUR = '#FFE45C';
/** World units the line stands out from the body. */
const OUTLINE_WIDTH = 0.06;
/** Pushed back this much of the depth range. */
const OUTLINE_BACK = 0.004;

export class SteadyOutline {
  readonly material = new MeshBasicMaterial({ color: OUTLINE_COLOUR, side: BackSide });
  private lines: Mesh[] | null = null;
  private on = false;

  constructor(private readonly ink: Material) {
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed += normal * ${OUTLINE_WIDTH.toFixed(3)};`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n  gl_Position.z += ${OUTLINE_BACK.toFixed(4)} * gl_Position.w;`);
    };
    this.material.customProgramCacheKey = () => 'parade-outline';
  }

  get shown() {
    return this.on;
  }

  show(rig: Object3D, on: boolean) {
    if (on === this.on) return;
    if (!this.lines) {
      const lines: Mesh[] = [];
      rig.traverse((o) => {
        if ((o as Mesh).isMesh && (o as Mesh).material === this.ink) lines.push(o as Mesh);
      });
      this.lines = lines;
    }
    for (const m of this.lines) m.material = on ? this.material : this.ink;
    this.on = on;
  }

  dispose() {
    if (this.lines) for (const m of this.lines) m.material = this.ink;
    this.material.dispose();
  }
}
