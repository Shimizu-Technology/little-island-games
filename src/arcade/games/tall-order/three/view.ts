/**
 * Tall Order's view constants, pure and free of three (design note order p1.01, section 6). The view seam and the 3D
 * beach (`order p1.08`, `order p1.09`) add the camera pose and projection here.
 *
 * The Islander holds the tray on one fixed side, and the face (the rig's front face parts) must stay in view at both
 * ends of the tray's range. Its outer edge sits at most FACE_REACH from the tray's centre: the tray's 0.12 H range plus
 * 0.14 H is the play envelope's half-width, 0.26 H, so the face stays inside the envelope on every view that keeps the
 * envelope whole. Its inner edge clears the fruit beside it: half a fruit plus the most those fruit lean toward it.
 */
import { FACE_FRUIT } from '../order/tower';
import { FRUIT_SIZE, STEP_HEIGHT } from '../order/tuning';

/** The play envelope's width, centred: everything that matters to play stays inside it. */
export const ENVELOPE_WIDTH = 0.52;
/** The farthest the face's outer edge may sit from the tray's centre, for every look and for Helper's tray. */
export const FACE_REACH = 0.14;
/** The most the fruit beside the face may lean toward it (order/tower.ts, `faceLean`). */
export const FACE_LEAN_BUDGET = 0.02;
/** The nearest the face's inner edge may sit to the tray's centre: half a fruit and that lean. */
export const FACE_CLEARANCE = FRUIT_SIZE / 2 + FACE_LEAN_BUDGET;
/** The face sits beside the first fruit or two: its box reaches from the tray's line up to the top of the second. */
export const FACE_TOP = FACE_FRUIT * STEP_HEIGHT;
/**
 * The tray's line, and after the climb the tray's shadow, sit at least the bottom safe inset plus this above the
 * screen's bottom edge (spec-tall-order L86), so a finger on the tray stays out of the home-indicator strip.
 */
export const EDGE_CLEAR = 0.06;
