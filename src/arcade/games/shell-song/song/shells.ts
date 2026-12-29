/**
 * The six island shells of the 3D Shell Song, in their 3D slot order, left to right on the sand
 * (spec: "The shore, the shells and the look", ruling H15).
 *
 * A world with fewer shells uses the lowest slots: three shells are lagoon, violet and mint, and
 * four add sunset, so no small set holds more than two of green, red, yellow and blue. Gold joins at
 * five shells and coral at six. Each shell keeps its id and its picture in the sand from the 2D game;
 * the 2D game keeps its own colours and order until it retires. No colour or slot is ever saved.
 *
 * Every shell differs five ways: its place, its silhouette, its picture in the sand, its glow and its
 * voice. The colour-vision check over these lit colours lives in `tests/song-3d-shells.test.ts` alone.
 */

export type Song3DShellId = "lagoon" | "violet" | "mint" | "sunset" | "gold" | "coral";
export type Song3DShellSymbol = "diamond" | "square" | "star" | "crescent" | "triangle" | "circle";

export type Song3DShell = {
  /** Place on the sand, 0 at the left. */
  readonly slot: number;
  readonly id: Song3DShellId;
  /** The shell's kind, which sets its silhouette. */
  readonly shell: string;
  /** The picture drawn in the sand in front of it. */
  readonly symbol: Song3DShellSymbol;
  /** The glow colour when it sings. */
  readonly lit: string;
  /** The guide's gentle light: the lit colour × 0.57 in linear light (ruling I3). */
  readonly guide: string;
  /** Resting: the lit colour × 0.25 in linear light, so lit is at least 3:1 brighter (rulings H7, I3). */
  readonly unlit: string;
  /** Its own voice, on our own six-step scale; pitch rises from left to right. */
  readonly voice: string;
};

export const SONG3D_SHELLS: readonly Song3DShell[] = [
  { slot: 0, id: "lagoon", shell: "striped turban", symbol: "diamond", lit: "#5EBDDA", guide: "#4793AA", unlit: "#2F6474", voice: "a soft bell" },
  { slot: 1, id: "violet", shell: "auger spire", symbol: "square", lit: "#9C68F3", guide: "#784FBD", unlit: "#513482", voice: "a bamboo flute" },
  { slot: 2, id: "mint", shell: "sundial shell", symbol: "star", lit: "#99FBD4", guide: "#76C4A5", unlit: "#508771", voice: "a shell-on-shell clink" },
  { slot: 3, id: "sunset", shell: "helmet conch", symbol: "crescent", lit: "#EF914D", guide: "#BA703A", unlit: "#804B25", voice: "a low hum" },
  { slot: 4, id: "gold", shell: "top shell", symbol: "triangle", lit: "#F7D131", guide: "#C0A224", unlit: "#846F15", voice: "a water-drop pluck" },
  { slot: 5, id: "coral", shell: "spotted cowrie", symbol: "circle", lit: "#EA5257", guide: "#B63E42", unlit: "#7D282B", voice: "a round marimba note" },
];

/** The fewest and most shells a 3D round can hold. */
export const SONG3D_MIN_SHELLS = 3;
export const SONG3D_MAX_SHELLS = 6;

/** The shells a round with `count` shells shows: always the lowest slots. */
export function song3DShellSet(count: number): readonly Song3DShell[] {
  if (!Number.isInteger(count) || count < SONG3D_MIN_SHELLS || count > SONG3D_MAX_SHELLS) throw new RangeError(`A 3D round holds ${SONG3D_MIN_SHELLS} to ${SONG3D_MAX_SHELLS} shells, not ${count}`);
  return SONG3D_SHELLS.slice(0, count);
}
