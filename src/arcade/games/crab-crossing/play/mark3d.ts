/**
 * The ribbon across a row: Endless marks the chosen player's best row, a level marks its distance.
 * One small mesh of its own, added to the crossing scene and freed with it.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type BufferGeometry, type Material, type Scene } from 'three';
import { PLAYFIELD_COLUMNS } from '../three/camera';
import { ROW_SURFACE_Y, type CrossingRowKind } from '../three/rows';

export const MARK_COLOURS = { best: '#FFD15C', finish: '#FFFDF4', pole: '#7A4A2A' } as const;

export class RowMark {
  readonly root = new Group();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  constructor(scene: Scene, kind: 'best' | 'finish', readonly row: number) {
    const band = new BoxGeometry(PLAYFIELD_COLUMNS + 1.2, 0.03, 0.16),
      pole = new BoxGeometry(0.08, 0.9, 0.08),
      flag = new BoxGeometry(0.42, 0.26, 0.03),
      bandMat = new MeshBasicMaterial({ color: MARK_COLOURS[kind] }),
      poleMat = new MeshBasicMaterial({ color: MARK_COLOURS.pole });
    this.geometries.push(band, pole, flag);
    this.materials.push(bandMat, poleMat);
    this.root.add(new Mesh(band, bandMat));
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
