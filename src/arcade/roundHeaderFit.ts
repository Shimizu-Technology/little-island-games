/**
 * How far the round header's two lines (the game's name and the round line) may grow on a phone at large text.
 *
 * During a round, ArcadeScreen's usual header holds Back, the game's name over the round line, and Pause. Its text
 * stops at 2x, which on a small phone at the largest text still filled a third of the screen (204 pt at 320x568).
 * On a phone (short side under 600 pt) the header now stays within ROUND_HEADER_MAX: 120 pt in portrait and 80 pt in
 * landscape, the safe areas not counted. The name and the round line grow together, by one multiplier: the largest
 * that keeps the header within that height. Where a line breaking onto one more line stops that multiplier while the
 * other line still has room, that other line (the round line first) grows on into it. Neither is ever drawn below its
 * size at text size 1, and neither breaks a word. Where the header already fits, nothing changes.
 *
 * Widths are Nunito's own advances (ExtraBold for the name, SemiBold for the round line, per 1,000 units, read from
 * the font files the app ships), with a small margin. Line heights are Nunito's natural 1.364 em for the name and the
 * round line's own 16 pt, both scaled with the text as iOS scales them.
 */

const EXTRA_BOLD: Record<string, number> = {
  a:557,b:610,c:478,d:610,e:549,f:382,g:615,h:595,i:268,j:273,k:558,l:333,m:889,n:595,o:589,p:610,q:610,r:412,s:492,t:404,u:590,v:534,w:861,x:559,y:533,z:480,
  A:753,B:695,C:684,D:774,E:605,F:570,G:742,H:780,I:297,J:372,K:688,L:573,M:876,N:753,O:796,P:664,Q:796,R:696,S:641,T:632,U:743,V:727,W:1120,X:685,Y:631,Z:615,
  '0':600,'1':600,'2':600,'3':600,'4':600,'5':600,'6':600,'7':600,'8':600,'9':600,' ':279,'\u00a0':279,'-':440,',':260,':':260,'!':260,'?':468,'.':260,'·':260,"'":256,'’':260,'&':745,
};
const SEMI_BOLD: Record<string, number> = {
  a:537,b:591,c:467,d:591,e:537,f:347,g:594,h:576,i:243,j:246,k:516,l:306,m:866,n:576,o:565,p:591,q:591,r:373,s:484,t:365,u:569,v:520,w:846,x:534,y:520,z:468,
  A:736,B:682,C:676,D:751,E:589,F:554,G:731,H:767,I:268,J:338,K:643,L:552,M:861,N:743,O:775,P:642,Q:775,R:677,S:622,T:611,U:733,V:700,W:1107,X:660,Y:606,Z:596,
  '0':600,'1':600,'2':600,'3':600,'4':600,'5':600,'6':600,'7':600,'8':600,'9':600,' ':264,'\u00a0':264,'-':429,',':237,':':237,'!':237,'?':450,'.':237,'·':237,"'":231,'’':237,'&':708,
};
/** Any other character counts as Nunito's widest letter. */
const WIDEST = 1120;
/** Kerning, rounding and the system font a moment before Nunito loads: a line is full a little before its edge. */
const MARGIN = 0.95;
/** Nunito's natural line height (hhea 1011 + 353 per 1,000), which the name uses; the round line sets 16 pt at 12 pt. */
const NAME_LINE = 1.364;
/** The name's letter spacing (Heading's -0.6 pt), counted unscaled: iOS may scale it, which only narrows the name more. */
const NAME_TRACKING = -0.6;
const NAME_SIZE = 17, LINE_SIZE = 12, LINE_HEIGHT = 16;
/** Back and Pause (44 pt each), the row's two 8 pt gaps and the header's 14 pt sides. */
export const ROUND_HEADER_CHROME = 44 * 2 + 8 * 2 + 14 * 2;
/** The header's 8 pt above and below its row, and the 1 pt line some games' headers have under them. */
const PADDING = 8 * 2 + 1;
/** Tallest the round header may be on a phone, safe areas not counted. */
export const ROUND_HEADER_MAX = { portrait: 120, landscape: 80 } as const;
/** A screen whose short side is under this is a phone. */
export const PHONE_SHORT_SIDE = 600;
const STEP = 0.01;

const widthOf = (text: string, face: Record<string, number>) => [...text].reduce((sum, c) => sum + (face[c] ?? WIDEST) / 1000, 0);

/**
 * The lines `text` takes at `size` in a column `width` points wide, breaking only at ordinary spaces (a no-break
 * space holds "Level 3" together). Infinity when a piece alone is wider than the column, since iOS would break it.
 */
export function headerLines(text: string, size: number, width: number, face: "name" | "line") {
  const glyphs = face === "name" ? EXTRA_BOLD : SEMI_BOLD, track = face === "name" ? NAME_TRACKING : 0;
  const room = Math.max(0, width) * MARGIN, space = glyphs[" "] / 1000 * size + track;
  let lines = 0, used = 0;
  for (const piece of text.split(" ").filter(Boolean)) {
    const w = widthOf(piece, glyphs) * size + track * [...piece].length;
    if (w > room) return Infinity;
    if (lines && used + space + w <= room) used += space + w;
    else { lines++; used = w; }
  }
  return Math.max(1, lines);
}

// A line's height is rounded up to a whole point, as a browser draws it and never less than iOS does.
const nameHeight = (name: string, m: number, column: number) => headerLines(name, NAME_SIZE * m, column, "name") * Math.ceil(NAME_LINE * NAME_SIZE * m);
const lineHeight = (line: string, m: number, column: number) => headerLines(line, LINE_SIZE * m, column, "line") * Math.ceil(LINE_HEIGHT * m);

/**
 * The text multipliers for the round header: `name` for the game's name and `line` for the round line.
 * Each is `cap` (the header's usual 2x) wherever the text at this `fontScale` already fits, so nothing drawn changes
 * there; otherwise it is the largest multiplier that keeps the header within ROUND_HEADER_MAX, never below 1.
 * `width` and `height` are the screen's. `headerWidth` is the header's own width (the screen less any side safe areas
 * it keeps clear of); without it, the screen's.
 */
export function roundHeaderText(view: { width: number; height: number; fontScale?: number; name: string; line: string; cap: number; headerWidth?: number }) {
  const { width, height, name, line, cap } = view;
  // A window that reports no text size is at text size 1.
  const scale = Math.min(Math.max(view.fontScale || 1, 1), cap);
  if (Math.min(width, height) >= PHONE_SHORT_SIDE || scale <= 1) return { name: cap, line: cap };
  const column = (view.headerWidth ?? width) - ROUND_HEADER_CHROME;
  const room = (width > height ? ROUND_HEADER_MAX.landscape : ROUND_HEADER_MAX.portrait) - PADDING;
  const fits = (mName: number, mLine: number) => nameHeight(name, mName, column) + lineHeight(line, mLine, column) <= room;
  const largest = (from: number, ok: (m: number) => boolean) => {
    for (let m = from; m > 1; m = Math.round((m - STEP) * 100) / 100) if (ok(m)) return m;
    return 1;
  };
  const both = largest(scale, m => fits(m, m));
  // Room the shared multiplier leaves: the round line (where the child is) takes it first, then the name.
  const mLine = largest(scale, m => fits(both, m)), mName = largest(scale, m => fits(m, mLine));
  return { name: mName >= scale ? cap : mName, line: mLine >= scale ? cap : mLine };
}
