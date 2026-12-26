/**
 * The falling-fruit window (design note order p1.01, section 3; spec-tall-order L86, L195). Fruit spawn at the top of the
 * playfield as the camera will stand once any ease ends, so during an ease a new fruit starts up to 0.10 H above the
 * playfield's top edge on screen. They are drawn only below a clip plane through the camera and that edge (the line
 * y = cam + 1 in the fruit plane), so every fruit slides in through the edge and none is ever drawn into the top
 * inset, the header or the card. Because the plane passes through the camera, it lands on that edge at every depth.
 *
 * It is pure: a plane as its unit normal and constant (three's `Plane`: a point p is kept where n · p + c >= 0). The
 * scene sets it, each frame, on the fruit's own cloned materials only, and turns it off in the end view.
 */
import type { Material } from 'three';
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

/**
 * The window's soft edge (order p1.17): how far below the plane, in H, a fruit takes to fade in. A fruit coming in
 * through the edge fades from nothing at the plane to whole FADE_BAND below it, so no fruit is ever seen cut flat by the
 * plane in open sky. It changes only how the fruit is drawn: the plane, where each fruit is and when it falls stay the
 * engine's. A fade has no motion, so it is the same under Reduce Motion. The fade is shorter than a fruit, and the
 * fruit's bottom starts to show the moment it reaches the edge, as before.
 */
export const FADE_BAND = 0.08;

/** The fragment shader lines that fade a fragment in by its distance below the first clipping plane. */
export const FADE_LINES = `
#if NUM_CLIPPING_PLANES > 0
  gl_FragColor.a *= smoothstep( 0.0, ${FADE_BAND.toFixed(4)}, clippingPlanes[ 0 ].w - dot( vClipPosition, clippingPlanes[ 0 ].xyz ) );
#endif
`;

/**
 * Gives one of the fruit's own window materials the soft edge: its fragments fade in over FADE_BAND below the window,
 * blended over what is behind. With the window off (the end view) the lines compile to nothing and every fruit is whole.
 */
export function softenWindow<M extends Material>(material: M): M {
  const before = material.onBeforeCompile.bind(material);
  material.transparent = true;
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FADE_LINES}`);
  };
  // Added to the material's own key, so a key it already had (from three or an earlier hook) still tells its programs apart.
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}-tall-order-soft-window`;
  return material;
}
