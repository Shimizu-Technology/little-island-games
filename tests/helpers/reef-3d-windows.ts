/**
 * Reef Builder 3D layout tables copied literally from the approved spec ("Screen layout":
 * "Upright rules", "Picking up clear of the board", "Every window", "The new upright rows",
 * and "The sideways rows"). Never recomputed by `layout.ts`'s own formulas.
 *
 * RB1.12 lead ruling (frame clearance): the band's minimum rose from 76 to 86 pt, so the rows whose band
 * sat at 76 pt now differ from the spec by exactly that: the upright height limit is
 * `(H - safe bottom - T - 106) / 9.9`, about 1.0 pt less c where it binds, and the smallest phone's tray
 * sits 10 pt lower. Every other value is the spec's.
 */
import type {
  Reef3DInsets,
  Reef3DOrientation,
  Reef3DSidewaysLimit,
  Reef3DUprightLimit,
} from "../../src/arcade/games/reef-builder/play/layout";

export type Reef3DEveryWindowRow = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Reef3DInsets;
  readonly uprightC: number;
  readonly uprightLimit: Reef3DUprightLimit;
  /** Expected sideways `c` (1 decimal place), or null where sideways fails (column < 320 pt). */
  readonly sidewaysC: number | null;
  readonly sidewaysLimit: Reef3DSidewaysLimit | "fails-column-320";
  readonly plays: Reef3DOrientation;
};

export type Reef3DUprightPhoneRow = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Reef3DInsets;
  readonly c: number;
  readonly board: number;
  readonly boardTop: number;
  readonly boardBottom: number;
  readonly boardTopPct: number;
  readonly boardBottomPct: number;
  readonly band: number;
  readonly lift: number;
  readonly liftClamped: boolean;
  readonly trayTop: number;
  readonly trayBottom: number;
  readonly trayCentre: number;
  readonly trayCentrePct: number;
  readonly slotWidth: number;
  readonly slotHeight: number;
  readonly boardToTrayGap: number;
  readonly topRowFinger: number;
  readonly bottomRowFinger: number;
  readonly spareBelowTray: number;
};

export type Reef3DUprightWebRow = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Reef3DInsets;
  readonly c: number;
  readonly board: number;
  readonly boardTop: number;
  readonly boardBottom: number;
  readonly band: number;
  readonly lift: number;
  readonly trayCentre: number;
  readonly trayCentrePct: number;
  readonly slotWidth: number;
  readonly slotHeight: number;
};

export type Reef3DSidewaysRow = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Reef3DInsets;
  readonly c: number;
  readonly board: number;
  readonly boardLeft: number;
  readonly boardRight: number;
  readonly boardTop: number;
  readonly boardBottom: number;
  readonly lift: number;
  readonly liftClamped: boolean;
  readonly rightColWidth: number;
  readonly bandTop: number;
  readonly bandBottom: number;
  readonly slotWidth: number;
  readonly slotHeight: number;
  readonly trayTop: number;
  readonly trayBottom: number;
  readonly bottomRowFinger: number;
  /**
   * Tray coral scale (share of a space). Lead decision, 28 Dec, amending the spec's sideways rows: on a phone held
   * sideways (a sideways window at most 500 pt tall) it is 0.7, and the slot is 3 × 0.7 c + 16 pt tall (the tallest
   * coral with 8 pt above and below). Every other sideways row keeps 0.45 and 1.9 spaces.
   */
  readonly trayScale: number;
};

export type Reef3DPickupClearanceRow = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Reef3DInsets;
  readonly dTop: number;
  readonly dCentre: number;
  readonly dBottom: number;
  readonly canSnapAtPickup: boolean;
};

const ins = (top: number, bottom: number, sides = 0): Reef3DInsets => ({
  top,
  bottom,
  left: sides,
  right: sides,
});

/** Table 1: Upright phones and iPad mini 6 upright (5 rows). */
export const REEF3D_UPRIGHT_PHONE_ROWS: readonly Reef3DUprightPhoneRow[] = [
  {
    name: "Smallest phone 320×568",
    width: 320,
    height: 568,
    insets: ins(20, 0),
    c: 35.6,
    board: 284.8,
    boardTop: 154.0,
    boardBottom: 438.8,
    boardTopPct: 27.1,
    boardBottomPct: 77.3,
    band: 86.0,
    lift: 56.0,
    liftClamped: true,
    trayTop: 450.8,
    trayBottom: 518.4,
    trayCentre: 484.6,
    trayCentrePct: 85.3,
    slotWidth: 106.7,
    slotHeight: 67.6,
    boardToTrayGap: 12.0,
    topRowFinger: 245.6,
    bottomRowFinger: 494.8,
    spareBelowTray: 49.6,
  },
  {
    name: "Compact phone 375×667",
    width: 375,
    height: 667,
    insets: ins(20, 0),
    c: 41.7,
    board: 333.8,
    boardTop: 164.9,
    boardBottom: 498.6,
    boardTopPct: 24.7,
    boardBottomPct: 74.8,
    band: 96.9,
    lift: 58.7,
    liftClamped: false,
    trayTop: 510.6,
    trayBottom: 589.9,
    trayCentre: 550.3,
    trayCentrePct: 82.5,
    slotWidth: 125.0,
    slotHeight: 79.3,
    boardToTrayGap: 12.0,
    topRowFinger: 265.3,
    bottomRowFinger: 557.3,
    spareBelowTray: 77.1,
  },
  {
    name: "Standard phone 390×844",
    width: 390,
    height: 844,
    insets: ins(47, 34),
    c: 43.4,
    board: 347.1,
    boardTop: 199.0,
    boardBottom: 546.1,
    boardTopPct: 23.6,
    boardBottomPct: 64.7,
    band: 104.0,
    lift: 74.3,
    liftClamped: false,
    trayTop: 655.1,
    trayBottom: 737.5,
    trayCentre: 696.3,
    trayCentrePct: 82.5,
    slotWidth: 130.0,
    slotHeight: 82.4,
    boardToTrayGap: 109.0,
    topRowFinger: 316.7,
    bottomRowFinger: 620.4,
    spareBelowTray: 72.5,
  },
  {
    name: "Large phone 430×932",
    width: 430,
    height: 932,
    insets: ins(59, 34),
    c: 47.8,
    board: 382.7,
    boardTop: 211.0,
    boardBottom: 593.7,
    boardTopPct: 22.6,
    boardBottomPct: 63.7,
    band: 104.0,
    lift: 82.0,
    liftClamped: false,
    trayTop: 723.5,
    trayBottom: 814.3,
    trayCentre: 768.9,
    trayCentrePct: 82.5,
    slotWidth: 143.3,
    slotHeight: 90.9,
    boardToTrayGap: 129.8,
    topRowFinger: 340.9,
    bottomRowFinger: 675.7,
    spareBelowTray: 83.7,
  },
  {
    name: "iPad mini 6 upright 744×1133",
    width: 744,
    height: 1133,
    insets: ins(24, 20),
    c: 82.8,
    board: 662.2,
    boardTop: 176.0,
    boardBottom: 838.2,
    boardTopPct: 15.5,
    boardBottomPct: 74.0,
    band: 104.0,
    lift: 96.0,
    liftClamped: true,
    trayTop: 856.1,
    trayBottom: 1013.4,
    trayCentre: 934.7,
    trayCentrePct: 82.5,
    slotWidth: 248.0,
    slotHeight: 157.3,
    boardToTrayGap: 17.9,
    topRowFinger: 354.8,
    bottomRowFinger: 934.2,
    spareBelowTray: 99.6,
  },
];

/** Table 2: Upright web and iPad Split View rows ("The new upright rows", 5 rows). */
export const REEF3D_UPRIGHT_WEB_ROWS: readonly Reef3DUprightWebRow[] = [
  {
    name: "Web 700×900",
    width: 700,
    height: 900,
    insets: ins(0, 0),
    c: 75.4,
    board: 602.8,
    boardTop: 134.0,
    boardBottom: 736.8,
    band: 86.0,
    lift: 79.2,
    trayCentre: 820.4,
    trayCentrePct: 91.2,
    slotWidth: 233.3,
    slotHeight: 143.2,
  },
  {
    name: "Web 900×850",
    width: 900,
    height: 850,
    insets: ins(0, 0),
    c: 70.3,
    board: 562.4,
    boardTop: 134.0,
    boardBottom: 696.4,
    band: 86.0,
    lift: 74.8,
    trayCentre: 775.2,
    trayCentrePct: 91.2,
    slotWidth: 300.0,
    slotHeight: 133.6,
  },
  {
    name: "Web 900×800",
    width: 900,
    height: 800,
    insets: ins(0, 0),
    c: 65.3,
    board: 522.0,
    boardTop: 134.0,
    boardBottom: 656.0,
    band: 86.0,
    lift: 70.4,
    trayCentre: 730.0,
    trayCentrePct: 91.3,
    slotWidth: 300.0,
    slotHeight: 124.0,
  },
  {
    name: "iPad Split View 566×744",
    width: 566,
    height: 744,
    insets: ins(24, 20),
    c: 55.2,
    board: 441.2,
    boardTop: 158.0,
    boardBottom: 599.2,
    band: 86.0,
    lift: 65.5,
    trayCentre: 663.6,
    trayCentrePct: 89.2,
    slotWidth: 188.7,
    slotHeight: 104.8,
  },
  {
    name: "iPad Split View 755×744",
    width: 755,
    height: 744,
    insets: ins(24, 20),
    c: 55.2,
    board: 441.2,
    boardTop: 158.0,
    boardBottom: 599.2,
    band: 86.0,
    lift: 65.5,
    trayCentre: 663.6,
    trayCentrePct: 89.2,
    slotWidth: 251.7,
    slotHeight: 104.8,
  },
];

/** Table 3: All 11 sideways phone, iPad, web and desktop rows ("The sideways rows"). */
export const REEF3D_SIDEWAYS_ROWS: readonly Reef3DSidewaysRow[] = [
  {
    name: "Web 844×390",
    width: 844,
    height: 390,
    insets: ins(0, 0),
    c: 32.8,
    board: 262.0,
    boardLeft: 16.0,
    boardRight: 278.0,
    boardTop: 60.0,
    boardBottom: 322.0,
    lift: 56.0,
    liftClamped: true,
    rightColWidth: 526.0,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 175.3,
    slotHeight: 84.8, // spec 62.2 (1.9 c) before the 28 Dec amendment
    trayTop: 293.2, // spec 315.8
    trayBottom: 378.0,
    trayScale: 0.7,
    bottomRowFinger: 378.0,
  },
  {
    name: "Phone sideways 568×320",
    width: 568,
    height: 320,
    insets: ins(0, 0),
    c: 24.0,
    board: 192.0,
    boardLeft: 16.0,
    boardRight: 208.0,
    boardTop: 60.0,
    boardBottom: 252.0,
    lift: 56.0,
    liftClamped: true,
    rightColWidth: 320.0,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 106.7,
    slotHeight: 66.4, // spec 45.6 (1.9 c) before the 28 Dec amendment
    trayTop: 241.6, // spec 262.4
    trayBottom: 308.0,
    trayScale: 0.7,
    bottomRowFinger: 308.0,
  },
  {
    name: "Phone sideways 667×375",
    width: 667,
    height: 375,
    insets: ins(0, 0),
    c: 30.9,
    board: 247.0,
    boardLeft: 16.0,
    boardRight: 263.0,
    boardTop: 60.0,
    boardBottom: 307.0,
    lift: 56.0,
    liftClamped: true,
    rightColWidth: 364.0,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 121.3,
    slotHeight: 80.8, // spec 58.7 (1.9 c) before the 28 Dec amendment
    trayTop: 282.2, // spec 304.3
    trayBottom: 363.0,
    trayScale: 0.7,
    bottomRowFinger: 363.0,
  },
  {
    name: "Phone sideways 844×390",
    width: 844,
    height: 390,
    insets: ins(0, 21, 47),
    c: 30.1,
    board: 241.0,
    boardLeft: 63.0,
    boardRight: 304.0,
    boardTop: 60.0,
    boardBottom: 301.0,
    lift: 56.0,
    liftClamped: true,
    rightColWidth: 453.0,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 151.0,
    slotHeight: 79.3, // spec 57.2 (1.9 c) before the 28 Dec amendment
    trayTop: 277.7, // spec 299.8
    trayBottom: 357.0,
    trayScale: 0.7,
    bottomRowFinger: 357.0,
  },
  {
    name: "Phone sideways 932×430",
    width: 932,
    height: 430,
    insets: ins(0, 21, 59),
    c: 35.1,
    board: 281.0,
    boardLeft: 75.0,
    boardRight: 356.0,
    boardTop: 60.0,
    boardBottom: 341.0,
    lift: 56.0,
    liftClamped: true,
    rightColWidth: 477.0,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 159.0,
    slotHeight: 89.8, // spec 66.7 (1.9 c) before the 28 Dec amendment
    trayTop: 307.2, // spec 330.3
    trayBottom: 397.0,
    trayScale: 0.7,
    bottomRowFinger: 397.0,
  },
  {
    name: "Web 1000×700",
    width: 1000,
    height: 700,
    insets: ins(0, 0),
    c: 67.4,
    board: 539.4,
    boardLeft: 16.0,
    boardRight: 555.4,
    boardTop: 60.0,
    boardBottom: 599.4,
    lift: 61.6,
    liftClamped: false,
    rightColWidth: 404.6,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 134.9,
    slotHeight: 128.1,
    trayTop: 559.9,
    trayBottom: 688.0,
    trayScale: 0.45,
    bottomRowFinger: 661.0,
  },
  {
    name: "iPad 1024×768",
    width: 1024,
    height: 768,
    insets: ins(20, 0),
    c: 69.1,
    board: 553.1,
    boardLeft: 16.0,
    boardRight: 569.1,
    boardTop: 80.0,
    boardBottom: 633.1,
    lift: 67.6,
    liftClamped: false,
    rightColWidth: 414.9,
    bandTop: 80.0,
    bandBottom: 184.0,
    slotWidth: 138.3,
    slotHeight: 131.4,
    trayTop: 624.6,
    trayBottom: 756.0,
    trayScale: 0.45,
    bottomRowFinger: 700.7,
  },
  {
    name: "iPad 1080×810",
    width: 1080,
    height: 810,
    insets: ins(20, 0),
    c: 73.1,
    board: 585.1,
    boardLeft: 16.0,
    boardRight: 601.1,
    boardTop: 80.0,
    boardBottom: 665.1,
    lift: 71.3,
    liftClamped: false,
    rightColWidth: 438.9,
    bandTop: 80.0,
    bandBottom: 184.0,
    slotWidth: 146.3,
    slotHeight: 139.0,
    trayTop: 659.0,
    trayBottom: 798.0,
    trayScale: 0.45,
    bottomRowFinger: 736.4,
  },
  {
    name: "Web 1180×820",
    width: 1180,
    height: 820,
    insets: ins(0, 0),
    c: 80.3,
    board: 642.3,
    boardLeft: 16.0,
    boardRight: 658.3,
    boardTop: 60.0,
    boardBottom: 702.3,
    lift: 72.2,
    liftClamped: false,
    rightColWidth: 481.7,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 160.6,
    slotHeight: 152.5,
    trayTop: 655.5,
    trayBottom: 808.0,
    trayScale: 0.45,
    bottomRowFinger: 774.4,
  },
  {
    name: "iPad mini 6 sideways 1133×744",
    width: 1133,
    height: 744,
    insets: ins(24, 20),
    c: 70.3,
    board: 562.5,
    boardLeft: 16.0,
    boardRight: 578.5,
    boardTop: 84.0,
    boardBottom: 646.5,
    lift: 65.5,
    liftClamped: false,
    rightColWidth: 514.5,
    bandTop: 84.0,
    bandBottom: 188.0,
    slotWidth: 171.5,
    slotHeight: 133.6,
    trayTop: 578.4,
    trayBottom: 712.0,
    trayScale: 0.45,
    bottomRowFinger: 712.0,
  },
  {
    name: "Desktop window 1280×800",
    width: 1280,
    height: 800,
    insets: ins(0, 0),
    c: 82.2,
    board: 657.6,
    boardLeft: 16.0,
    boardRight: 673.6,
    boardTop: 60.0,
    boardBottom: 717.6,
    lift: 70.4,
    liftClamped: false,
    rightColWidth: 566.4,
    bandTop: 60.0,
    bandBottom: 164.0,
    slotWidth: 188.8,
    slotHeight: 156.2,
    trayTop: 631.8,
    trayBottom: 788.0,
    trayScale: 0.45,
    bottomRowFinger: 788.0,
  },
];

/** "Every window" table (21 rows) with both candidate spaces, limits and chosen orientation. */
export const REEF3D_EVERY_WINDOW_ROWS: readonly Reef3DEveryWindowRow[] = [
  { name: "Smallest phone 320×568", width: 320, height: 568, insets: ins(20, 0), uprightC: 35.6, uprightLimit: "width", sidewaysC: null, sidewaysLimit: "fails-column-320", plays: "upright" },
  { name: "Compact phone 375×667", width: 375, height: 667, insets: ins(20, 0), uprightC: 41.7, uprightLimit: "width", sidewaysC: null, sidewaysLimit: "fails-column-320", plays: "upright" },
  { name: "Standard phone 390×844", width: 390, height: 844, insets: ins(47, 34), uprightC: 43.4, uprightLimit: "width", sidewaysC: 1.8, sidewaysLimit: "column-320", plays: "upright" },
  { name: "Large phone 430×932", width: 430, height: 932, insets: ins(59, 34), uprightC: 47.8, uprightLimit: "width", sidewaysC: 6.8, sidewaysLimit: "column-320", plays: "upright" },
  { name: "iPad mini 6 upright 744×1133", width: 744, height: 1133, insets: ins(24, 20), uprightC: 82.8, uprightLimit: "width", sidewaysC: 46.0, sidewaysLimit: "column-320", plays: "upright" },
  { name: "Web 700×900", width: 700, height: 900, insets: ins(0, 0), uprightC: 75.4, uprightLimit: "height", sidewaysC: 40.5, sidewaysLimit: "column-320", plays: "upright" },
  { name: "Web 900×850", width: 900, height: 850, insets: ins(0, 0), uprightC: 70.3, uprightLimit: "height", sidewaysC: 60.3, sidewaysLimit: "column-6c", plays: "upright" },
  { name: "Web 900×800", width: 900, height: 800, insets: ins(0, 0), uprightC: 65.3, uprightLimit: "height", sidewaysC: 60.3, sidewaysLimit: "column-6c", plays: "upright" },
  { name: "iPad Split View 566×744", width: 566, height: 744, insets: ins(24, 20), uprightC: 55.2, uprightLimit: "height", sidewaysC: 23.8, sidewaysLimit: "column-320", plays: "upright" },
  { name: "iPad Split View 755×744", width: 755, height: 744, insets: ins(24, 20), uprightC: 55.2, uprightLimit: "height", sidewaysC: 47.4, sidewaysLimit: "column-320", plays: "upright" },
  { name: "Web 1000×700", width: 1000, height: 700, insets: ins(0, 0), uprightC: 55.2, uprightLimit: "height", sidewaysC: 67.4, sidewaysLimit: "column-6c", plays: "sideways" },
  { name: "iPad 1024×768", width: 1024, height: 768, insets: ins(20, 0), uprightC: 60.0, uprightLimit: "height", sidewaysC: 69.1, sidewaysLimit: "column-6c", plays: "sideways" },
  { name: "iPad 1080×810", width: 1080, height: 810, insets: ins(20, 0), uprightC: 64.2, uprightLimit: "height", sidewaysC: 73.1, sidewaysLimit: "column-6c", plays: "sideways" },
  { name: "Web 1180×820", width: 1180, height: 820, insets: ins(0, 0), uprightC: 67.3, uprightLimit: "height", sidewaysC: 80.3, sidewaysLimit: "column-6c", plays: "sideways" },
  { name: "iPad mini 6 sideways 1133×744", width: 1133, height: 744, insets: ins(24, 20), uprightC: 55.2, uprightLimit: "height", sidewaysC: 70.3, sidewaysLimit: "height", plays: "sideways" },
  { name: "Desktop window 1280×800", width: 1280, height: 800, insets: ins(0, 0), uprightC: 65.3, uprightLimit: "height", sidewaysC: 82.2, sidewaysLimit: "height", plays: "sideways" },
  { name: "Web 844×390", width: 844, height: 390, insets: ins(0, 0), uprightC: 23.8, uprightLimit: "height", sidewaysC: 32.8, sidewaysLimit: "height", plays: "sideways" },
  { name: "Phone sideways 568×320", width: 568, height: 320, insets: ins(0, 0), uprightC: 16.8, uprightLimit: "height", sidewaysC: 24.0, sidewaysLimit: "height", plays: "sideways" },
  { name: "Phone sideways 667×375", width: 667, height: 375, insets: ins(0, 0), uprightC: 22.3, uprightLimit: "height", sidewaysC: 30.9, sidewaysLimit: "height", plays: "sideways" },
  { name: "Phone sideways 844×390", width: 844, height: 390, insets: ins(0, 21, 47), uprightC: 21.7, uprightLimit: "height", sidewaysC: 30.1, sidewaysLimit: "height", plays: "sideways" },
  { name: "Phone sideways 932×430", width: 932, height: 430, insets: ins(0, 21, 59), uprightC: 25.8, uprightLimit: "height", sidewaysC: 35.1, sidewaysLimit: "height", plays: "sideways" },
];

/** "Picking up clear of the board" clearance table (d at slot top, centre and bottom). */
export const REEF3D_PICKUP_CLEARANCE_ROWS: readonly Reef3DPickupClearanceRow[] = [
  { name: "Smallest phone 320×568", width: 320, height: 568, insets: ins(20, 0), dTop: -1.24, dCentre: -0.29, dBottom: 0.66, canSnapAtPickup: true },
  { name: "Compact phone 375×667", width: 375, height: 667, insets: ins(20, 0), dTop: -1.12, dCentre: -0.17, dBottom: 0.78, canSnapAtPickup: true },
  { name: "Standard phone 390×844", width: 390, height: 844, insets: ins(47, 34), dTop: 0.80, dCentre: 1.75, dBottom: 2.70, canSnapAtPickup: false },
  { name: "Large phone 430×932", width: 430, height: 932, insets: ins(59, 34), dTop: 1.00, dCentre: 1.95, dBottom: 2.90, canSnapAtPickup: false },
  { name: "iPad mini 6 upright 744×1133", width: 744, height: 1133, insets: ins(24, 20), dTop: -0.94, dCentre: 0.01, dBottom: 0.96, canSnapAtPickup: true },
  { name: "Web 700×900", width: 700, height: 900, insets: ins(0, 0), dTop: -0.89, dCentre: 0.06, dBottom: 1.01, canSnapAtPickup: true },
  { name: "Web 900×850", width: 900, height: 850, insets: ins(0, 0), dTop: -0.89, dCentre: 0.06, dBottom: 1.01, canSnapAtPickup: true },
  { name: "Web 900×800", width: 900, height: 800, insets: ins(0, 0), dTop: -0.89, dCentre: 0.06, dBottom: 1.01, canSnapAtPickup: true },
  { name: "iPad Split View 566×744", width: 566, height: 744, insets: ins(24, 20), dTop: -0.97, dCentre: -0.02, dBottom: 0.93, canSnapAtPickup: true },
  { name: "iPad Split View 755×744", width: 755, height: 744, insets: ins(24, 20), dTop: -0.97, dCentre: -0.02, dBottom: 0.93, canSnapAtPickup: true },
];

/** Explicit list of every upright row where d <= 0.5 at pick-up (8 rows). */
export const REEF3D_UPRIGHT_SNAP_AT_PICKUP_NAMES = [
  "Smallest phone 320×568",
  "Compact phone 375×667",
  "iPad mini 6 upright 744×1133",
  "Web 700×900",
  "Web 900×850",
  "Web 900×800",
  "iPad Split View 566×744",
  "iPad Split View 755×744",
] as const;

/** Explicit list of every sideways row with space c > 48 pt (6 rows). */
export const REEF3D_SIDEWAYS_OVER_48_NAMES = [
  "Web 1000×700",
  "iPad 1024×768",
  "iPad 1080×810",
  "Web 1180×820",
  "iPad mini 6 sideways 1133×744",
  "Desktop window 1280×800",
] as const;

export const REEF3D_TEXT_SIZES = [1, 1.3] as const;
