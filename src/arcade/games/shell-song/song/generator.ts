/**
 * The 3D Shell Song generator (spec: "Song rules (the generator)", "Free Play", "Helper").
 *
 * One generator serves every 3D round: the worlds, Sound a Word, Free Play and Helper. Helper never
 * draws a song of its own; its songs are prefixes of the songs the seed draws. A round's songs are a
 * pure function of its rules, its seed, the song's place in the round and whether Helper's lengths
 * are in force, so the engine, the hints and the validator all read the same notes.
 *
 * How notes are drawn: from a stream of shuffled "bags", each bag holding every shell of the round
 * once, shuffled with the engines' own seeded `nextRandom`. That one draw keeps every rule at once:
 * - a song as long as the shells, or shorter, never uses a shell twice, so a level's longest song
 *   uses `min(length, shells)` different shells, and the seed picks which shells sit out;
 * - in any run of `n` notes a shell appears at most `ceil(n / shells) + 1` times;
 * - inside a bag no shell repeats. Where one bag ends and the next begins, a scored song swaps the
 *   new bag's first two notes if its first would repeat the last note, so no shell plays twice in a
 *   row. Free Play keeps that join as it falls, so it may repeat a shell once, never three times;
 * - World 4 swaps a song's first two notes when they would match the last song's first two;
 * - World 5's tunes are never longer than the shells (`validSong3DRules`), so a tune's last note is
 *   never its first and the join of a tune played twice never repeats a shell.
 */
import { nextRandom } from "../../../types";

/** How a world's songs go: one growing song, a new song every round, a tune played twice, or a word's sounds. */
export type Song3DKind = "growing" | "response" | "twins" | "word";

/**
 * The rules a round starts with, carried in its state. The level table builds them, and a retuned
 * table builds new ones; nothing here reads the table.
 * - `level`: a world level. `units` are the notes to remember in each song, in order. In `twins`
 *   each unit is a tune note, and the song plays the tune twice.
 * - `word`: Sound a Word. Three shells hold the word's three sounds, in order.
 * - `free`: Free Play. The song starts at 2 notes and grows by one each round, up to the window.
 */
export type Song3DRules =
  | { readonly mode: "level"; readonly shells: number; readonly kind: "growing" | "response" | "twins"; readonly units: readonly number[] }
  | { readonly mode: "word"; readonly shells: 3; readonly kind: "word"; readonly units: readonly [3]; readonly word: string }
  | { readonly mode: "free"; readonly shells: number; readonly kind: "growing" };

/** Free Play's first song. */
export const SONG3D_FREE_START = 2;
/** Free Play's sliding window: once a song is 24 notes, each round drops the first note and adds one (`engine.ts:55`). */
export const SONG3D_WINDOW = 24;
/** Helper's window, one note shorter as every Helper song is (ruling H13). */
export const SONG3D_HELPER_WINDOW = SONG3D_WINDOW - 1;
/** Helper's songs are one note shorter, never below 2. */
export const song3DHelperUnits = (units: number) => Math.max(2, units - 1);

/** Taps a song of `units` takes: a tune played twice doubles them. */
export const song3DTaps = (kind: Song3DKind, units: number) => (kind === "twins" ? units * 2 : units);

/** Songs in a round, or null for Free Play, which has no end. */
export const song3DSongCount = (rules: Song3DRules) => (rules.mode === "free" ? null : rules.units.length);

/**
 * The units of song `index` (counted from 0). `short` is true when Helper's lengths are in force for
 * that song. Sound a Word keeps its three sounds with Helper; Helper lights the next shell instead.
 */
export function song3DUnits(rules: Song3DRules, index: number, short: boolean): number {
  if (!Number.isInteger(index) || index < 0) throw new RangeError(`No song ${index}`);
  if (rules.mode === "free") {
    const full = Math.min(SONG3D_FREE_START + index, SONG3D_WINDOW);
    return short ? song3DHelperUnits(full) : full;
  }
  if (index >= rules.units.length) throw new RangeError(`This round has ${rules.units.length} songs, not ${index + 1}`);
  const units = rules.units[index];
  return short && rules.mode === "level" ? song3DHelperUnits(units) : units;
}

/** Taps in song `index`. */
export const song3DSongTaps = (rules: Song3DRules, index: number, short: boolean) => song3DTaps(rules.kind, song3DUnits(rules, index, short));

/** A seed for one bag or one song, mixed from the round's seed so any part of the stream is reached directly. */
const mix = (seed: number, n: number) => nextRandom((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0)[0];
/** Where World 4's songs take their own seeds, apart from the bags of one stream. */
const RESPONSE_SEEDS = 0x40000;

/** Bag `b` of a stream: every shell once, shuffled (Fisher–Yates). */
function bag(seed: number, b: number, shells: number): number[] {
  let s = mix(seed, b);
  const out = Array.from({ length: shells }, (_, i) => i);
  for (let i = shells - 1; i > 0; i--) {
    let r: number;
    [s, r] = nextRandom(s);
    const j = Math.floor(r * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Notes `from` (inclusive) to `to` (exclusive) of a seed's stream. With `repeatAtJoin` false, a bag
 * whose first note would repeat the last bag's last note swaps its first two. That swap never moves a
 * bag's last note (a round has at least three shells), so every bag can be drawn on its own.
 */
function stream(seed: number, shells: number, from: number, to: number, repeatAtJoin: boolean): number[] {
  const out: number[] = [];
  for (let b = Math.floor(from / shells); b * shells < to; b++) {
    const notes = bag(seed, b, shells);
    if (!repeatAtJoin && b > 0 && notes[0] === bag(seed, b - 1, shells)[shells - 1]) [notes[0], notes[1]] = [notes[1], notes[0]];
    for (let i = 0; i < shells; i++) {
      const at = b * shells + i;
      if (at >= from && at < to) out.push(notes[i]);
    }
  }
  return out;
}

/** World 4's songs in full, 0 to `last`: each its own draw, never opening with the last song's first two notes. */
function responses(rules: Song3DRules & { mode: "level" }, seed: number, last: number): number[][] {
  const songs: number[][] = [];
  for (let k = 0; k <= last; k++) {
    const song = stream(mix(seed, RESPONSE_SEEDS + k), rules.shells, 0, rules.units[k], false), before = songs[k - 1];
    if (before && song[0] === before[0] && song[1] === before[1]) [song[0], song[1]] = [song[1], song[0]];
    songs.push(song);
  }
  return songs;
}

/**
 * The shells of song `index`, as the child taps them (0 is the left slot). Helper's song (`short`)
 * is the first `max(2, units − 1)` notes of the song the seed draws; in World 5 that is the tune's
 * first notes, played twice. Free Play's song is its window of the stream.
 */
export function song3DSong(rules: Song3DRules, seed: number, index: number, short: boolean): number[] {
  const units = song3DUnits(rules, index, short);
  switch (rules.mode) {
    case "word":
      return [0, 1, 2];
    case "free": {
      const reached = SONG3D_FREE_START + index, start = reached - Math.min(reached, SONG3D_WINDOW);
      return stream(seed, rules.shells, start, start + units, true);
    }
    case "level":
      if (rules.kind === "response") return responses(rules, seed, index)[index].slice(0, units);
      if (rules.kind === "twins") {
        const tune = stream(seed, rules.shells, 0, units, false);
        return [...tune, ...tune];
      }
      return stream(seed, rules.shells, 0, units, false);
  }
}
