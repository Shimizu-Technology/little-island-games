/**
 * The falling-fruit window (design note order p1.01, section 3; spec-tall-order L86, L195). Fruit spawn at the top of the
 * playfield as the camera will stand once any ease ends, so during an ease a new fruit starts up to 0.10 H above the
 * playfield's top edge on screen. They are drawn only below a clip plane through the camera and that edge (the line
 * y = cam + 1 in the fruit plane), so every fruit comes in through the edge and none is ever drawn into the top
 * inset, the header or the card. Because the plane passes through the camera, it lands on that edge at every depth.
 *
 * It is pure: a plane as its unit normal and constant (three's `Plane`: a point p is kept where n · p + c >= 0). The
 * scene sets it, each frame, on the fruit's own cloned materials only, and turns it off in the end view. A falling fruit
 * grows in whole through the edge (three/alive.ts, `entryScale`), so the plane never cuts one in open sky (order p1.18).
 */
import type { CameraPose } from './view';

export type WindowPlane = { readonly normal: readonly [number, number, number]; readonly constant: number };

/** The plane through the camera at `pose` and the playfield's top edge, `cam` + 1 H up the fruit plane. Below it is kept. */
export function fruitWindow(pose: Pick<CameraPose, 'x' | 'y' | 'z'>, cam: number): WindowPlane {
  const top = cam + 1;
  // The plane holds the edge's direction (1, 0, 0) and the way from the edge to the camera: its normal is their cross
  // product, turned to point down into the playfield.
  const ny = -pose.z, nz = pose.y - top, len = Math.hypot(ny, nz);
  const normal: [number, number, number] = [0, ny / len, nz / len];
  return { normal, constant: -(normal[1] * top) };
}

/** Whether a point is kept by the window: on or below the plane. */
export const inWindow = (w: WindowPlane, x: number, y: number, z: number) => w.normal[0] * x + w.normal[1] * y + w.normal[2] * z + w.constant >= -1e-12;
