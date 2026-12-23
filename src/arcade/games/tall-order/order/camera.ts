/**
 * Where the camera stands (spec-tall-order L117, L195). The camera's bottom edge is the playfield's bottom, in H above
 * the tray's line. Once the catch line passes CAMERA_HOLD above it, the camera holds the line there. Fruit appear at the
 * top of the playfield as the camera will stand once any ease ends, so a spawn height depends only on how many fruit
 * are caught, never on when an ease began. The ease itself, and its drawing, come with the climbing camera.
 */
import { CAMERA_HOLD, STEP_HEIGHT } from './tuning';

/** The catch line after this many catches: the empty tray's top is 0, and each catch raises it one step. */
export const catchLine = (caught: number) => caught * STEP_HEIGHT;
/** The camera's bottom edge once every ease has ended, after this many catches. */
export const followBottom = (caught: number) => Math.max(0, catchLine(caught) - CAMERA_HOLD);
/** A new fruit's bottom: the top of the playfield as the camera will stand after this many catches. */
export const spawnBottom = (caught: number) => followBottom(caught) + 1;
