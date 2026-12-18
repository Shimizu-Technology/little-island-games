/**
 * The ribbon across the board: Endless marks the chosen player's best row, a level marks its distance.
 * It lies in the seam between two rows, where no log, car or tram ever covers it: just past the best
 * row (cross it to beat your best) or just before the finish row (cross it to finish). It sits a
 * touch above the highest ground so it reads the same over sand, road and water.
 * One small mesh of its own, added to the crossing scene and freed with it.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type BufferGeometry, type Material, type Scene } from 'three';
import { PLAYFIELD_COLUMNS } from '../three/camera';

export const MARK_COLOURS = { best: '#FFC93C', finish: '#FFFDF4', edge: '#5A3A1E', pole: '#7A4A2A' } as const;
/** The gold or white band, and the dark strip along each side of it. */
export const MARK_DEPTH = 0.2;
const EDGE_DEPTH = 0.04;
/** Half the ribbon's depth with its edges: it fits the seam, since a log's body reaches 0.36 from its row's centre. */
export const MARK_HALF = MARK_DEPTH / 2 + EDGE_DEPTH;
/** Just above the highest ground (sand and grass at 0). */
export const MARK_Y = 0.03;
/** Where the ribbon lies, in rows: the seam past the best row, or the seam before the finish row. */
export const markSeam = (kind: 'best' | 'finish', row: number) => row + (kind === 'best' ? 0.5 : -0.5);

export class RowMark {
  readonly root = new Group();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  constructor(scene: Scene, kind: 'best' | 'finish', readonly row: number) {
    const width = PLAYFIELD_COLUMNS + 1.2,
      band = new BoxGeometry(width, 0.03, MARK_DEPTH),
      edge = new BoxGeometry(width, 0.035, EDGE_DEPTH),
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
      e.position.z = z * (MARK_DEPTH / 2 + EDGE_DEPTH / 2);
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
    this.root.position.set(0, MARK_Y, -markSeam(kind, row));
    scene.add(this.root);
  }
  dispose() {
    this.root.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
