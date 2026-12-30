import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import type { ReefCelebration } from "./frame";
import { reefTideBubbles, reefTideWater, REEF_TIDE_BUBBLE_COUNT, REEF_TIDE_STOPS, REEF_TIDE_STRIPS } from "./tide";
import { screenToWorld, type ReefStageLayout } from "./view";

const STOP_COUNT = REEF_TIDE_STOPS.length;
const STRIP_VERTICES = (REEF_TIDE_STRIPS + 1) * STOP_COUNT;
const RING_SIDES = 8;
const VERTEX_COUNT = STRIP_VERTICES + REEF_TIDE_BUBBLE_COUNT * RING_SIDES * 3;
const COLORS = new Map(REEF_TIDE_STOPS.map(({ color }) => [color, new Color(color)]));
const FOAM = COLORS.get("#EEFFF6")!;
const RING = Array.from({ length: RING_SIDES }, (_, i) => {
  const angle = 2 * Math.PI * i / RING_SIDES;
  return [Math.cos(angle), Math.sin(angle)] as const;
});

export function makeReefTideMesh() {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(VERTEX_COUNT * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(VERTEX_COUNT * 4), 4).setUsage(DynamicDrawUsage));
  const indices: number[] = [];
  for (let row = 0; row < REEF_TIDE_STRIPS; row++) {
    for (let col = 0; col < STOP_COUNT - 1; col++) {
      const a = row * STOP_COUNT + col, b = a + STOP_COUNT;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  for (let bubble = 0; bubble < REEF_TIDE_BUBBLE_COUNT; bubble++) {
    const first = STRIP_VERTICES + bubble * RING_SIDES * 3;
    for (let side = 0; side < RING_SIDES; side++) {
      const a = first + side * 3, b = first + ((side + 1) % RING_SIDES) * 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }
  geometry.setIndex(indices);
  const material = new MeshBasicMaterial({
    vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, forceSinglePass: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "fx.tide-water";
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

export function drawReefTideMesh(mesh: ReturnType<typeof makeReefTideMesh>, layout: ReefStageLayout, water: ReefCelebration["tideWater"]) {
  const rows = water && reefTideWater(layout, water.progress, water.still, water.washedRows);
  mesh.visible = !!rows;
  if (!water || !rows) return;
  const position = mesh.geometry.getAttribute("position"), color = mesh.geometry.getAttribute("color");
  const write = (i: number, sx: number, sy: number, rgb: Color, alpha: number) => {
    const [x, y, z] = screenToWorld(layout, sx, sy, 0);
    position.setXYZ(i, x, y, z);
    color.setXYZW(i, rgb.r, rgb.g, rgb.b, alpha);
  };
  for (const [row, vertices] of rows.entries()) {
    for (const [stop, at] of vertices.entries()) {
      write(row * STOP_COUNT + stop, at.x, at.y, COLORS.get(at.color)!, at.alpha);
    }
  }
  for (const [bubble, { x, y, radius, alpha }] of reefTideBubbles(layout, water.progress, water.still).entries()) {
    const first = STRIP_VERTICES + bubble * RING_SIDES * 3;
    for (const [side, [dx, dy]] of RING.entries()) {
      const at = first + side * 3;
      write(at, x + dx * radius * 0.5, y + dy * radius * 0.5, FOAM, 0);
      write(at + 1, x + dx * radius * 0.72, y + dy * radius * 0.72, FOAM, alpha);
      write(at + 2, x + dx * radius, y + dy * radius, FOAM, 0);
    }
  }
  position.needsUpdate = color.needsUpdate = true;
}
