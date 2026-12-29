/**
 * The 3D Shell Song board's layout: a pure function of the window, its safe insets, the board's text
 * size, the number of shells and the screen being shown (spec: "Screen layout", rulings H1, H2, J2,
 * nits 5 and 6, round 4 K3). It imports nothing; no app file uses it yet.
 *
 * Everything lies inside the arena, the window less its safe insets, top to bottom:
 * - the 48 pt "controls" bar, whose open middle (arena width − 132) holds the song dots, and the HUD
 *   line too where the middle is at least 360 pt wide;
 * - a 28 pt HUD band, only where the middle is narrower than that;
 * - 8, the scene, 8, the shell field, 8, the controls band, 8.
 *
 * The shells are sized first and the scene gets what is left, down to its floor. The controls band's
 * height is reserved once per window, at the largest text, for the tallest of Free Play, "In parts"
 * open and Sound a Word's picture screen, so `D`, `T` and the scene never change with the text size.
 * A screen that shows fewer button rows than the reserve gives the spare 60 pt to its scene, and the
 * shells sit directly above the buttons it does show.
 *
 * Rectangles are in points from the window's top-left corner. Shells are indexed by slot: in one row
 * left to right, in two rows the back row first, each row left to right.
 */

export type Song3DRect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
export type Song3DInsets = { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };

/** The board's own buttons. */
export type Song3DButton = "replay" | "in-parts" | "finish" | "this-part" | "next-part" | "whole-song" | "hear-word" | "show-picture";

/**
 * The screen the board shows, which sets the buttons in its controls band (spec: "What the band holds").
 * - `world`: Replay; `world-parts` adds "In parts" (songs of 7 or more taps, World 5);
 * - `free`: Free Play's Replay and Finish; `free-parts` with "In parts" between them (from 7 taps);
 * - `parts-open`: "This part", "Next part" and "Whole song";
 * - `word`: Sound a Word's shells, with Replay;
 * - `picture`: Sound a Word's picture screen.
 *
 * Sound a Word's scene is one height for the whole level (lead's decision on PR #636): on two-row
 * windows its shell screen keeps the layout table's scene, as its picture screen does, so the Islander
 * and Mina never move when the pictures open. It takes neither the 3-shell `T + 12` nor the spare
 * 60 pt; that height stays in the shell field, and the shells still sit just above its buttons.
 */
export type Song3DScreen = "world" | "world-parts" | "free" | "free-parts" | "parts-open" | "word" | "picture";

export const SONG3D_SCREEN_BUTTONS: Readonly<Record<Song3DScreen, readonly Song3DButton[]>> = {
  world: ["replay"],
  "world-parts": ["replay", "in-parts"],
  free: ["replay", "finish"],
  "free-parts": ["replay", "in-parts", "finish"],
  "parts-open": ["this-part", "next-part", "whole-song"],
  word: ["replay"],
  picture: ["hear-word", "show-picture"],
};

/** The labels the width model measures; Replay also carries a 20 pt icon and a 6 pt gap. */
export const SONG3D_BUTTON_LABELS: Readonly<Record<Song3DButton, string>> = {
  replay: "Replay",
  "in-parts": "In parts",
  finish: "Finish",
  "this-part": "This part",
  "next-part": "Next part",
  "whole-song": "Whole song",
  "hear-word": "Hear the blended word",
  "show-picture": "Help · show the picture",
};

/** The board's text grows with the system text size up to this, and no further. */
export const SONG3D_TEXT_CAP = 1.3;
export const SONG3D_BAR = 48;
export const SONG3D_HUD_BAND = 28;
/** Back and Pause, each 14 pt in from the edge with 8 pt beside them, take 132 pt of the bar. */
export const SONG3D_BAR_SIDES = 132;
/** The bar's open middle holds the HUD line from this width. */
export const SONG3D_HUD_IN_BAR_FROM = 360;
export const SONG3D_GAP = 8;
export const SONG3D_MARGIN = 12;
export const SONG3D_ROW_GAP = 12;
export const SONG3D_SHELL_MAX = 180;
export const SONG3D_BUTTON_HEIGHT = 52;
/** One button row's band, and two rows' (52 pt buttons, 8 pt apart, 8 pt above and below). */
export const SONG3D_BAND_ONE = 68;
export const SONG3D_BAND_TWO = 128;
export const SONG3D_SCENE_FLOOR_MIN = 64;
export const SONG3D_SCENE_FLOOR_MAX = 110;
export const SONG3D_DOT = 10;
export const SONG3D_DOT_GAP = 5;
/** Two rows of dots hold 12 each. */
export const SONG3D_DOTS_PER_ROW = 12;
export const SONG3D_PICTURE_MAX = 196;
/** What a wrapped word-button label takes from the shell field: one more line at the 1.3× cap. */
export const SONG3D_WRAP_EXTRA = 27;
/** A side-layout button's padding around its two lines. */
export const SONG3D_SIDE_BUTTON_PADDING = 25;
/** The widest line of the side layout's two-line labels ("Hear the / blended word", "Help · show / the picture"), by the model. */
export const SONG3D_SIDE_WIDEST_LINE = "blended word";
/** Every line of the side layout's two-line labels: the column is as wide as the widest, as measured. */
export const SONG3D_SIDE_LINES = ["Hear the", "blended word", "Help · show", "the picture"] as const;

/** The width model: 15 pt Nunito ExtraBold at 0.56 em a character, 12 pt of padding each side. */
const CHAR_EM = 0.56;
const FONT = 15;
const PADDING = 24;
const REPLAY_ICON = 26;
/** A 15 pt line is 21 pt tall at 1× (27 pt at 1.3×). */
const LINE_EM = 1.4;

/** The board's text size: the system's, capped at 1.3×. */
export const song3DTextScale = (textScale: number) => Math.min(textScale, SONG3D_TEXT_CAP);
/** One line of the board's text, in points. */
export const song3DLineHeight = (textScale: number) => Math.round(FONT * LINE_EM * song3DTextScale(textScale));
const textWidth = (text: string, scale: number) => text.length * CHAR_EM * FONT * scale;
/** Rounds up, as the spec's widths are, without letting float dust round 108.00000000000001 up to 109. */
const ceil = (x: number) => Math.ceil(x - 1e-9);

/** A button's width by the model (spec: "Button widths (model)"), rounded up. */
export function song3DButtonWidth(button: Song3DButton, textScale: number): number {
  const scale = song3DTextScale(textScale);
  return ceil(textWidth(SONG3D_BUTTON_LABELS[button], scale) + PADDING + (button === "replay" ? REPLAY_ICON : 0));
}

/** Measures a button at a text size, in points. The view passes real text measurement; the default is the model. */
export type Song3DMeasure = (button: Song3DButton, textScale: number) => number;
/** Measures one line of the board's 15 pt label text at a text size, in points, with no padding. The default is the model. */
export type Song3DMeasureLine = (text: string, textScale: number) => number;
/** The model's width of one line of the board's label text. */
export const song3DLineWidth: Song3DMeasureLine = (text, textScale) => textWidth(text, song3DTextScale(textScale));

/** A set of buttons in the band: one row when it fits `room`, otherwise two, the first half then the rest. */
export function song3DButtonRows(buttons: readonly Song3DButton[], room: number, textScale: number, measure: Song3DMeasure = song3DButtonWidth): Song3DButton[][] {
  const width = buttons.reduce((sum, b) => sum + measure(b, song3DTextScale(textScale)), 0) + SONG3D_GAP * (buttons.length - 1);
  if (buttons.length < 2 || width <= room) return [[...buttons]];
  const first = Math.ceil(buttons.length / 2);
  return [buttons.slice(0, first), buttons.slice(first)];
}

const bandOf = (rows: number) => (rows > 1 ? SONG3D_BAND_TWO : SONG3D_BAND_ONE);

/** The scene's floor for an arena height. */
export const song3DSceneFloor = (arenaHeight: number) => Math.min(Math.max(Math.round(0.2 * arenaHeight), SONG3D_SCENE_FLOOR_MIN), SONG3D_SCENE_FLOOR_MAX);

export type Song3DPictureLayout =
  | {
    readonly kind: "stacked";
    readonly size: number;
    readonly pictures: readonly Song3DRect[];
    /** The word buttons' band: the controls band, grown 27 pt into the field for each wrapped label. */
    readonly band: Song3DRect;
    readonly rows: readonly (readonly Song3DButton[])[];
    readonly wrapped: readonly Song3DButton[];
  }
  | {
    readonly kind: "side";
    readonly size: number;
    readonly pictures: readonly Song3DRect[];
    /** The field, the gap and the one-row band together: `T + 8 + 68`. */
    readonly region: Song3DRect;
    /** The two buttons, each label on two lines, in a column on the right. */
    readonly column: Song3DRect;
    readonly buttons: readonly { readonly button: Song3DButton; readonly rect: Song3DRect }[];
  };

export type Song3DShellRect = {
  /** The touch area, `D` wide and `T` tall; the shell is the `D × D` square at its top, its picture in the sand below. */
  readonly area: Song3DRect;
  /** What a touch hits: the area reaching halfway into each gap beside it and between rows. */
  readonly hit: Song3DRect;
};

export type Song3DLayout = {
  readonly window: { readonly width: number; readonly height: number };
  readonly insets: Song3DInsets;
  readonly arena: Song3DRect;
  readonly text: { readonly scale: number; readonly lineHeight: number };
  readonly bar: Song3DRect;
  /** The bar's open middle, which passes touches through to the board. */
  readonly middle: Song3DRect;
  /** Where the HUD line sits, and the line itself. */
  readonly hud: { readonly place: "bar" | "band"; readonly line: Song3DRect };
  readonly dotRows: 1 | 2;
  /** The controls band reserved on this window, at every text size. */
  readonly reserve: number;
  readonly sceneFloor: number;
  /** Each candidate's `D` after its height cap. */
  readonly candidates: { readonly oneRow: number; readonly twoRows: number };
  readonly rows: 1 | 2;
  /** The shell's size `D` and its touch area's height `T`, the same for every shell count and screen. */
  readonly size: number;
  readonly touch: number;
  /** The scene with the full field and the reserve: the layout table's figure. */
  readonly tableScene: number;
  readonly scene: Song3DRect;
  /** The shells' field on this screen (on the picture screen, the field the shells would hold). */
  readonly field: Song3DRect;
  /** The controls band this screen shows, and its buttons in rows (none on the picture screen, whose buttons are in `picture`). */
  readonly controls: Song3DRect;
  readonly buttonRows: readonly (readonly Song3DButton[])[];
  readonly shells: readonly Song3DShellRect[];
  readonly picture: Song3DPictureLayout | null;
};

/**
 * Real text measurement from the view. `measure` sizes each button (and so the band and its reserve); `measureLine`
 * sizes the side layout's two-line word-button column. Both default to the width model.
 */
export type Song3DLayoutOptions = { readonly measure?: Song3DMeasure; readonly measureLine?: Song3DMeasureLine };

/** How many shells each row holds, back row first. */
export function song3DRowsOf(shells: number, rows: 1 | 2): number[] {
  if (rows === 1) return [shells];
  return ({ 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3] } as Record<number, number[]>)[shells];
}

const rect = (x: number, y: number, width: number, height: number): Song3DRect => ({ x, y, width, height });

/**
 * Lays the board out. `textScale` is the system text size; the board caps it at 1.3×. Throws on a
 * shell count outside 3–6, or a window too small to hold a shell at all.
 */
export function song3DLayout(width: number, height: number, insets: Song3DInsets, textScale: number, shells: number, screen: Song3DScreen, options: Song3DLayoutOptions = {}): Song3DLayout {
  if (!Number.isInteger(shells) || shells < 3 || shells > 6) throw new RangeError(`A 3D round holds 3 to 6 shells, not ${shells}`);
  const measure = options.measure ?? song3DButtonWidth;
  const scale = song3DTextScale(textScale);
  const arena = rect(insets.left, insets.top, width - insets.left - insets.right, height - insets.top - insets.bottom);
  const room = arena.width - 2 * SONG3D_MARGIN;
  const bar = rect(arena.x, arena.y, arena.width, SONG3D_BAR);
  const middle = rect(arena.x + SONG3D_BAR_SIDES / 2, arena.y, arena.width - SONG3D_BAR_SIDES, SONG3D_BAR);
  const inBar = middle.width >= SONG3D_HUD_IN_BAR_FROM;
  const hudBand = inBar ? 0 : SONG3D_HUD_BAND;
  const hudLine = inBar ? middle : rect(arena.x + SONG3D_MARGIN, arena.y + SONG3D_BAR, room, SONG3D_HUD_BAND);

  // The reserve: the most rows any screen needs at the largest text.
  const reserve = Math.max(...Object.values(SONG3D_SCREEN_BUTTONS).map(set => bandOf(song3DButtonRows(set, room, SONG3D_TEXT_CAP, measure).length)));
  const sceneFloor = song3DSceneFloor(arena.height);
  const sceneTop = arena.y + SONG3D_BAR + hudBand + SONG3D_GAP;
  // Height left for the shell rows above the scene floor, always counting the reserve.
  const fieldMax = arena.height - SONG3D_BAR - hudBand - SONG3D_GAP - sceneFloor - SONG3D_GAP - SONG3D_GAP - reserve - SONG3D_GAP;

  const oneLeft = fieldMax;
  const twoLeft = Math.floor((fieldMax - SONG3D_ROW_GAP) / 2);
  const oneD = Math.min(Math.floor((room - 5 * SONG3D_GAP) / 6), oneLeft, SONG3D_SHELL_MAX);
  const twoD = Math.min(Math.floor((room - 2 * SONG3D_GAP) / 3), twoLeft, SONG3D_SHELL_MAX);
  const oneT = Math.min(Math.round(1.25 * oneD), oneLeft);
  const twoT = Math.min(Math.round(1.25 * twoD), twoLeft);
  const rows: 1 | 2 = oneD > twoD || (oneD === twoD && oneT > twoT) ? 1 : 2;
  const size = rows === 1 ? oneD : twoD;
  const touch = rows === 1 ? oneT : twoT;
  if (size < 1 || touch < 1) throw new RangeError(`A ${width}×${height} window holds no shell`);

  const fullField = rows * touch + (rows - 1) * SONG3D_ROW_GAP;
  const tableScene = arena.height - SONG3D_BAR - hudBand - SONG3D_GAP - SONG3D_GAP - fullField - SONG3D_GAP - reserve - SONG3D_GAP;
  const arenaBottom = arena.y + arena.height;

  const buttonRows = song3DButtonRows(SONG3D_SCREEN_BUTTONS[screen], room, scale, measure);
  const layoutRows = song3DRowsOf(shells, rows);
  const fieldHeight = layoutRows.length * touch + (layoutRows.length - 1) * SONG3D_ROW_GAP;
  // The picture screen keeps the scene and re-lays only the reserved field and band (spec: "The picture screen").
  const band = screen === "picture" ? reserve : bandOf(buttonRows.length);
  // Sound a Word keeps the same scene on both screens. The field takes whatever the band leaves.
  const field = screen === "picture" ? fullField : screen === "word" ? fullField + reserve - band : fieldHeight;
  const controls = rect(arena.x, arenaBottom - SONG3D_GAP - band, arena.width, band);
  const fieldRect = rect(arena.x, controls.y - SONG3D_GAP - field, arena.width, field);
  const scene = rect(arena.x, sceneTop, arena.width, fieldRect.y - SONG3D_GAP - sceneTop);

  const shellRects: Song3DShellRect[] = [];
  layoutRows.forEach((count, r) => {
    const rowWidth = count * size + (count - 1) * SONG3D_GAP;
    const left = arena.x + (arena.width - rowWidth) / 2;
    // The shells sit just above the buttons, at the foot of the field.
    const top = controls.y - SONG3D_GAP - fieldHeight + r * (touch + SONG3D_ROW_GAP);
    const reachUp = r > 0 ? SONG3D_ROW_GAP / 2 : 0;
    const reachDown = r < layoutRows.length - 1 ? SONG3D_ROW_GAP / 2 : 0;
    for (let i = 0; i < count; i++) {
      const x = left + i * (size + SONG3D_GAP);
      const reachLeft = i > 0 ? SONG3D_GAP / 2 : 0;
      const reachRight = i < count - 1 ? SONG3D_GAP / 2 : 0;
      shellRects.push({
        area: rect(x, top, size, touch),
        hit: rect(x - reachLeft, top - reachUp, size + reachLeft + reachRight, touch + reachUp + reachDown),
      });
    }
  });

  const picture = screen === "picture"
    ? pictureLayout({ rows, room, arena, field: fieldRect, controls, touch, scale, buttons: SONG3D_SCREEN_BUTTONS.picture, buttonRows, measure, measureLine: options.measureLine ?? song3DLineWidth })
    : null;

  return {
    window: { width, height }, insets, arena,
    text: { scale, lineHeight: song3DLineHeight(scale) },
    bar, middle, hud: { place: inBar ? "bar" : "band", line: hudLine },
    dotRows: inBar ? 1 : 2,
    reserve, sceneFloor, candidates: { oneRow: oneD, twoRows: twoD }, rows, size, touch, tableScene,
    scene, field: fieldRect, controls, buttonRows: picture ? [] : buttonRows, shells: shellRects, picture,
  };
}

type PictureInput = {
  rows: 1 | 2; room: number; arena: Song3DRect; field: Song3DRect; controls: Song3DRect; touch: number; scale: number;
  buttons: readonly Song3DButton[]; buttonRows: readonly (readonly Song3DButton[])[]; measure: Song3DMeasure; measureLine: Song3DMeasureLine;
};

/** Three pictures in one row, `size` square and 8 pt apart, starting at `left`. */
const pictureRow = (left: number, top: number, size: number) => [0, 1, 2].map(i => rect(left + i * (size + SONG3D_GAP), top, size, size));

/** Sound a Word's picture screen: stacked on two-row windows, the side layout on one-row windows (ruling J2). */
function pictureLayout(p: PictureInput): Song3DPictureLayout {
  if (p.rows === 2) {
    // A label wider than the room wraps to two lines inside its button, which grows 27 pt into the field.
    const wrapped = p.buttons.filter(b => p.measure(b, p.scale) > p.room);
    const wordBand = bandOf(p.buttonRows.length) + wrapped.length * SONG3D_WRAP_EXTRA;
    const region = p.field.height + SONG3D_GAP + p.controls.height - SONG3D_GAP - wordBand;
    const size = Math.min(Math.floor((p.room - 2 * SONG3D_GAP) / 3), region, SONG3D_PICTURE_MAX);
    const bottom = p.controls.y + p.controls.height;
    const rowWidth = 3 * size + 2 * SONG3D_GAP;
    const top = Math.max(p.field.y, bottom - wordBand - SONG3D_GAP - size);
    return {
      kind: "stacked", size,
      pictures: pictureRow(p.arena.x + (p.arena.width - rowWidth) / 2, top, size),
      band: rect(p.arena.x, bottom - wordBand, p.arena.width, wordBand),
      rows: p.buttonRows, wrapped,
    };
  }
  // The region is the field, the gap and the band this window reserves (the measured band, lead note on #611).
  const regionHeight = p.touch + SONG3D_GAP + p.controls.height;
  const region = rect(p.arena.x, p.field.y, p.arena.width, regionHeight);
  const line = song3DLineHeight(p.scale);
  const columnWidth = ceil(Math.max(...SONG3D_SIDE_LINES.map(l => p.measureLine(l, p.scale)))) + PADDING;
  const buttonHeight = 2 * line + SONG3D_SIDE_BUTTON_PADDING;
  const size = Math.min(Math.floor((p.room - SONG3D_GAP - columnWidth - 2 * SONG3D_GAP) / 3), regionHeight, SONG3D_PICTURE_MAX);
  const blockWidth = 3 * size + 2 * SONG3D_GAP + SONG3D_GAP + columnWidth;
  const left = p.arena.x + (p.arena.width - blockWidth) / 2;
  const columnX = left + 3 * size + 3 * SONG3D_GAP;
  const column = rect(columnX, region.y, columnWidth, 2 * buttonHeight + SONG3D_GAP);
  return {
    kind: "side", size,
    pictures: pictureRow(left, region.y, size),
    region, column,
    buttons: p.buttons.map((button, i) => ({ button, rect: rect(columnX, region.y + i * (buttonHeight + SONG3D_GAP), columnWidth, buttonHeight) })),
  };
}
