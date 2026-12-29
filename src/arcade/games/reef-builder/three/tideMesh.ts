import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import type { ReefCelebration } from "./frame";
import { reefTideWater, REEF_TIDE_STOPS, REEF_TIDE_STRIPS } from "./tide";
import { screenToWorld, type ReefStageLayout } from "./view";

const STOP_COUNT = REEF_TIDE_STOPS.length;
const VERTEX_COUNT = (REEF_TIDE_STRIPS + 1) * STOP_COUNT;
const COLORS = new Map(REEF_TIDE_STOPS.map(({ color }) => [color, new Color(color)]));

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
  const rows = water && reefTideWater(layout, water.progress, water.still);
  mesh.visible = !!rows;
  if (!rows) return;
  const position = mesh.geometry.getAttribute("position"), color = mesh.geometry.getAttribute("color");
  for (const [row, vertices] of rows.entries()) {
    for (const [stop, at] of vertices.entries()) {
      const i = row * STOP_COUNT + stop;
      const [x, y, z] = screenToWorld(layout, at.x, at.y, 0);
      const rgb = COLORS.get(at.color)!;
      position.setXYZ(i, x, y, z);
      color.setXYZW(i, rgb.r, rgb.g, rgb.b, at.alpha);
    }
  }
  position.needsUpdate = color.needsUpdate = true;
}
