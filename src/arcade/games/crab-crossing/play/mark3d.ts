/**
 * The ribbon across a row: Endless marks the chosen player's best row, a level marks its distance.
 * One small mesh of its own, added to the crossing scene and freed with it.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type BufferGeometry, type Material, type Scene } from 'three';
import { PLAYFIELD_COLUMNS } from '../three/camera';
import { ROW_SURFACE_Y, type CrossingRowKind } from '../three/rows';

export const MARK_COLOURS = { best: '#FFC93C', finish: '#FFFDF4', edge: '#5A3A1E', pole: '#7A4A2A' } as const;
/** Deep enough to read at phone size from the 46° camera, thin enough not to look like a wall. */
export const MARK_DEPTH = 0.34;

export class RowMark {
  readonly root = new Group();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  constructor(scene: Scene, kind: 'best' | 'finish', readonly row: number) {
    const width = PLAYFIELD_COLUMNS + 1.2,
      band = new BoxGeometry(width, 0.03, MARK_DEPTH),
      edge = new BoxGeometry(width, 0.035, 0.05),
      pole = new BoxGeometry(0.08, 0.9, 0.08),
      flag = new BoxGeometry(0.42, 0.26, 0.03),
      bandMat = new MeshBasicMaterial({ color: MARK_COLOURS[kind] }),
      poleMat = new MeshBasicMaterial({ color: MARK_COLOURS.pole }),
      edgeMat = new MeshBasicMaterial({ color: MARK_COLOURS.edge });
    this.geometries.push(band, edge, pole, flag);
    this.materials.push(bandMat, poleMat, edgeMat);
    this.root.add(new Mesh(band, bandMat));
    for (const z of [-1, 1]) {
      const e = new Mesh(edge, edgeMat);
      e.position.z = z * (MARK_DEPTH / 2 + 0.025);
      this.root.add(e);
    }
    for (const side of [-1, 1]) {
      const x = side * (PLAYFIELD_COLUMNS / 2 + 0.55),
        p = new Mesh(pole, poleMat),
        f = new Mesh(flag, bandMat);
      p.position.set(x, 0.45, 0);
      f.position.set(x + side * 0.22, 0.76, 0);
      this.root.add(p, f);
    }
    this.root.position.set(0, 0, -row);
    scene.add(this.root);
  }
  place(kind: CrossingRowKind) {
    this.root.position.y = ROW_SURFACE_Y[kind] + 0.02;
  }
  dispose() {
    this.root.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
