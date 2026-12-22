/**
 * PROTOTYPE (p1.21, design round only; never merges). Turns the look switch into FlightWorld options:
 * the ride (A or B), the saddle chosen for the stills, World 1's raised look and the oval overlay.
 */
import { Group, Mesh, MeshBasicMaterial, RingGeometry, type BufferGeometry } from 'three';
import type { FlightWorld, FlightWorldOptions } from '../FlightWorld';
import type { FlightSceneFrame } from '../frame';
import type { FlightRiderRig, GliderDesign } from '../glider';
import { TOUCH_OVAL_RX, TOUCH_OVAL_RY } from '../glider';
import { flightGlider } from '../gliders';
import { buildBatRide, poseBatRide, type BatRideRig } from './batRide';
import { createRaisedLook } from './raised';
import type { RideSwitch } from './switch';

type Extras = { update(frame: FlightSceneFrame, step: number): void; dispose(): void };

/** The touch oval drawn over the rider: a clear double outline (dark and light), always on top. */
function ovalOverlay(world: FlightWorld): Extras {
  const root = new Group();
  root.name = 'proto-oval';
  const geos: BufferGeometry[] = [];
  const mats: MeshBasicMaterial[] = [];
  const ring = (inner: number, outer: number, color: string, order: number) => {
    const g = new RingGeometry(inner, outer, 72);
    const m = new MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95, fog: false });
    geos.push(g);
    mats.push(m);
    const mesh = new Mesh(g, m);
    mesh.renderOrder = order;
    mesh.scale.set(1, TOUCH_OVAL_RY / TOUCH_OVAL_RX, 1);
    root.add(mesh);
  };
  ring(TOUCH_OVAL_RX - 0.012, TOUCH_OVAL_RX + 0.034, '#101018', 50);
  ring(TOUCH_OVAL_RX - 0.004, TOUCH_OVAL_RX + 0.018, '#FFF15A', 51);
  // A small cross at the oval's centre.
  const dot = new RingGeometry(0, 0.025, 16);
  const dm = new MeshBasicMaterial({ color: '#FFF15A', depthTest: false, transparent: true, fog: false });
  geos.push(dot);
  mats.push(dm);
  const d = new Mesh(dot, dm);
  d.renderOrder = 52;
  root.add(d);
  world.scene.add(root);
  return {
    update() {
      // The oval sits on the rules' own centre (no hover bob): that is what counts.
      const p = world.riderPlacementNow;
      root.position.set(p.x * 10, p.y * 10, 3);
    },
    dispose() {
      world.scene.remove(root);
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
    },
  };
}

export function rideLookFor(sw: RideSwitch, design: GliderDesign | undefined): Partial<FlightWorldOptions> {
  const out: { -readonly [K in keyof FlightWorldOptions]?: FlightWorldOptions[K] } = {};
  if (sw.saddle) out.gliderDesign = flightGlider(sw.saddle);
  if (sw.ride === 'A' || sw.ride === 'B') {
    const kind = sw.ride;
    out.riderLook = {
      build: (look, materials, d) => buildBatRide(kind, look, materials, sw.saddle ? flightGlider(sw.saddle) : d ?? design ?? flightGlider('island')),
      pose: (rig: FlightRiderRig, input, frame, step) => poseBatRide(rig as BatRideRig, input, frame, step),
    };
  }
  if (sw.raised || sw.oval) {
    out.extras = (world: FlightWorld) => {
      const parts: Extras[] = [];
      if (sw.raised) parts.push(createRaisedLook(world));
      if (sw.oval) parts.push(ovalOverlay(world));
      return {
        update(frame, step) {
          for (const p of parts) p.update(frame, step);
        },
        dispose() {
          for (const p of parts) p.dispose();
        },
      };
    };
  }
  return out;
}
