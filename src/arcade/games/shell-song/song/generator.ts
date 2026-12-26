/**
 * The 3D Shell Song generator (spec: "Song rules (the generator)", "Free Play", "Helper").
 *
 * One generator serves every 3D round: the worlds, Sound a Word, Free Play and Helper. Helper never
 * draws a song of its own; its songs are prefixes of the songs the seed draws. A round's songs are a
 * pure function of its rules, its seed, the song's place in the round and whether Helper's lengths
 * are in force, so the engine, the hints and the validator all read the same notes.
 *
 * How a note is drawn: the engines' own seeded `nextRandom` picks evenly among the shells the spec's
 * rules allow at that point, and only among those that still let the song be finished under them:
 * - no shell twice in a row in a scored level; Free Play allows one immediate repeat, never three;
 * - no shell more than `ceil(taps / shells) + 1` times in any song;
 * - a level's longest song uses `min(length, shells)` different shells, the seed choosing which sit out;
 *   with Helper on, Helper's longest song is the round's longest, so it keeps that rule too;
 * - World 4: a song never opens with the last song's first two notes;
 * - World 5: a tune's last note is never its first, at every tune length the round plays.
 *
 * "Still finishable" is exact for a level's songs: a search over what is left. Free Play never ends,
 * so there it means the stream can carry on forever (`freeCanCarryOn`). So no draw ever gets stuck.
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
type LevelRules = Song3DRules & { readonly mode: "level" };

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
/** The most times one shell may sound in a song of `taps` taps on `shells` shells. */
export const song3DShellCap = (taps: number, shells: number) => Math.ceil(taps / shells) + 1;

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

/** A seed for one draw, mixed from the round's seed. */
const mix = (seed: number, n: number) => nextRandom((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0)[0];
/** Where World 4's songs take their own seeds. */
const RESPONSE_SEEDS = 0x40000;

/**
 * What one drawn run of notes must keep, by prefix length `n` (1 to `length`). A run is a growing
 * level's song, a World 5 tune or one World 4 song; the round's songs are its prefixes.
 */
type Plan = {
  readonly length: number;
  readonly shells: number;
  /** `cap[n]`: the most of one shell in the first `n` notes, kept from the first note on. */
  readonly cap: readonly number[];
  /** `distinct[n]`: different shells the first `n` notes must hold (0 for none). */
  readonly distinct: readonly number[];
  /** `notFirst[n]`: the `n`th note may not be the first (a tune of `n` played twice). */
  readonly notFirst: readonly boolean[];
  /** World 4: the first two notes may not be these. */
  readonly avoid: readonly [number, number] | null;
};

/** The plan for a run whose songs are its prefixes of these lengths; each length in `longest` keeps its shells apart. */
function planOf(rules: LevelRules, lengths: readonly number[], longest: readonly number[]): Plan {
  const length = Math.max(...lengths), cap = Array<number>(length + 1).fill(Infinity), distinct = Array<number>(length + 1).fill(0), notFirst = Array<boolean>(length + 1).fill(false);
  for (const n of lengths) {
    // A tune played twice sounds each of its notes twice, so twice its count stays within the song's cap.
    const songCap = song3DShellCap(song3DTaps(rules.kind, n), rules.shells);
    cap[n] = Math.min(cap[n], rules.kind === "twins" ? Math.floor(songCap / 2) : songCap);
    if (rules.kind === "twins") notFirst[n] = true;
  }
  for (const n of longest) distinct[n] = Math.min(n, rules.shells);
  // Counts only grow, so the cap of a song `n` long already binds every note before it.
  for (let n = length - 1; n >= 1; n--) cap[n] = Math.min(cap[n], cap[n + 1]);
  return { length, shells: rules.shells, cap, distinct, notFirst, avoid: null };
}

/** Whether `s` may follow `notes` (whose shells have been counted in `counts`). */
function allowed(plan: Plan, notes: readonly number[], counts: readonly number[], s: number): boolean {
  const at = notes.length, n = at + 1;
  if (at > 0 && notes[at - 1] === s) return false;
  if (counts[s] + 1 > plan.cap[n]) return false;
  if (plan.notFirst[n] && at > 0 && notes[0] === s) return false;
  if (at === 1 && plan.avoid && plan.avoid[0] === notes[0] && plan.avoid[1] === s) return false;
  if (plan.distinct[n] && counts.filter((c, i) => c > 0 || i === s).length < plan.distinct[n]) return false;
  return true;
}

/** Whether a run that starts `notes` can be finished under its plan: an exact search, remembered by all the future depends on. */
function finishable(plan: Plan, notes: number[], counts: number[], memo: Map<string, boolean>): boolean {
  if (notes.length === plan.length) return true;
  // What lies ahead depends only on the place, the first and last notes and the counts (the avoided pair is behind us after place 1).
  const key = `${notes.length}|${notes[0]}|${notes[notes.length - 1]}|${counts.join()}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  let ok = false;
  for (let s = 0; s < plan.shells && !ok; s++) {
    if (!allowed(plan, notes, counts, s)) continue;
    notes.push(s);
    counts[s]++;
    ok = finishable(plan, notes, counts, memo);
    counts[s]--;
    notes.pop();
  }
  memo.set(key, ok);
  return ok;
}

/** Draws a run under its plan: each note picked evenly among the allowed shells that still let it finish. */
function draw(plan: Plan, seed: number): number[] {
  const notes: number[] = [], counts = Array<number>(plan.shells).fill(0), memo = new Map<string, boolean>();
  let s = seed;
  while (notes.length < plan.length) {
    const open: number[] = [];
    for (let shell = 0; shell < plan.shells; shell++) {
      if (!allowed(plan, notes, counts, shell)) continue;
      notes.push(shell);
      counts[shell]++;
      if (finishable(plan, notes, counts, memo)) open.push(shell);
      counts[shell]--;
      notes.pop();
    }
    if (!open.length) throw new RangeError("These rules leave no song to draw");
    let r: number;
    [s, r] = nextRandom(s);
    const shell = open[Math.floor(r * open.length)];
    notes.push(shell);
    counts[shell]++;
  }
  return notes;
}

/** The plans a level's songs are drawn under: one run for a growing song or a tune, one run a song in World 4. */
function plans(rules: LevelRules): Plan[] {
  // A round's longest song, Helper off and on: Helper's is a prefix of the same run.
  const helper = rules.units.map(song3DHelperUnits), longest = Math.max(...rules.units), both = [longest, song3DHelperUnits(longest)];
  if (rules.kind !== "response") return [planOf(rules, [...rules.units, ...helper], both)];
  return rules.units.map((u, k) => planOf(rules, [u, helper[k]], u === longest ? both : []));
}

/**
 * Whether a level's rules leave songs to draw. Some retunes can't keep every rule at once (a tune
 * growing to 6 notes played twice on 3 shells must break the cap or return to its first note), and
 * the validator refuses those rules. World 4's pair rule never blocks a draw: swapping two shells'
 * names in any finishable song gives another finishable song that opens differently.
 */
export function song3DDrawable(rules: LevelRules): boolean {
  return plans(rules).every(plan => finishable(plan, [], Array<number>(plan.shells).fill(0), new Map()));
}

/** Drawing is a search and the engine asks for the same songs often, so recent rounds are kept. */
const remember = <T>(cache: Map<string, T>, key: string, make: () => T, limit: number): T => {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const made = make();
  if (cache.size >= limit) cache.delete(cache.keys().next().value as string);
  cache.set(key, made);
  return made;
};
const drawnRounds = new Map<string, number[][]>();

/** A level's runs in full: its growing song or tune, or World 4's songs in order. */
function runs(rules: LevelRules, seed: number): number[][] {
  return remember(drawnRounds, `${seed}|${rules.shells}|${rules.kind}|${rules.units.join()}`, () => {
    const all = plans(rules);
    if (rules.kind !== "response") return [draw(all[0], mix(seed, 0))];
    const songs: number[][] = [];
    all.forEach((plan, k) => {
      const before = songs[k - 1];
      songs.push(draw(before ? { ...plan, avoid: [before[0], before[1]] } : plan, mix(seed, RESPONSE_SEEDS + k)));
    });
    return songs;
  }, 256);
}

/** Whether Free Play may play `s` after `notes`: never three in a row, and each song window ending here within its cap. */
function freeAllowed(notes: readonly number[], shells: number, s: number): boolean {
  const at = notes.length, n = at + 1;
  if (at >= 2 && notes[at - 1] === s && notes[at - 2] === s) return false;
  // The songs that end at this note: the growing song (the first `n`, up to the window), then the
  // 24-note window and Helper's 23-note one.
  for (const w of [n <= SONG3D_WINDOW ? n : 0, n >= SONG3D_HELPER_WINDOW ? SONG3D_HELPER_WINDOW : 0, n >= SONG3D_WINDOW ? SONG3D_WINDOW : 0]) {
    if (!w) continue;
    let count = 1;
    for (let i = n - w; i < at; i++) if (notes[i] === s) count++;
    if (count > song3DShellCap(w, shells)) return false;
  }
  return true;
}

/** Free Play's look-back: a shell missing from this many notes in a row could strand a 4-shell stream. */
const SONG3D_FREE_PRESENCE = 21;

/**
 * Whether Free Play can carry on forever after `notes`. The stream is stuck only when every shell is
 * barred: the last shell by "never three in a row", and every other one by its cap in the 23 notes
 * before the next. With `k` shells and a cap of `c` in 24 notes, that takes `(k − 1) × c` of those 23
 * notes from the others, plus the last shell's two:
 * - 5 or 6 shells: `4 × 6` or `5 × 5` is more than 21, so the rules alone never strand the stream;
 * - 4 shells (the spec's Free Play): `3 × 7 = 21` exactly, so a strand needs the 21 notes before the
 *   last two to miss one shell entirely. The stream keeps every shell within its last 21 notes (and,
 *   before note 21, keeps room for every shell not yet heard). That is always possible: a shell about
 *   to go missing has at most 3 notes in the last 23, so it is allowed, and it is the only one;
 * - 3 shells (a retune): the shells could take turns in a fixed order (a cycle) for a whole window
 *   without breaking a rule; a window that is all cycle never breaks one, and the cycle's own next note
 *   keeps that true.
 * Either way the notes played are still drawn evenly from the allowed picks; this only removes a pick
 * that could lead to a dead end.
 */
function freeCanCarryOn(notes: number[], shells: number): boolean {
  if (shells >= 5) return true;
  if (shells === 4) {
    const n = notes.length;
    if (n < SONG3D_FREE_PRESENCE) return shells - new Set(notes).size <= SONG3D_FREE_PRESENCE - n;
    return new Set(notes.slice(n - SONG3D_FREE_PRESENCE)).size === shells;
  }
  return cycleFits(notes, shells);
}

/**
 * Whether, after `notes`, the shells could take turns in some fixed order for a whole window without
 * breaking a rule. The order is searched note by note, the shell played longest ago first, so a start
 * that already breaks a rule is dropped with every order that shares it.
 */
function cycleFits(notes: number[], shells: number): boolean {
  const base = notes.length, order: number[] = [];
  const oldest = Array.from({ length: shells }, (_, i) => i).sort((x, y) => notes.lastIndexOf(x) - notes.lastIndexOf(y) || x - y);
  const search = (): boolean => {
    if (order.length === shells) {
      let ok = true;
      for (let k = shells; k < SONG3D_WINDOW && ok; k++) {
        const s = order[k % shells];
        ok = freeAllowed(notes, shells, s);
        notes.push(s);
      }
      notes.length = base + shells;
      return ok;
    }
    for (const s of oldest) {
      if (order.includes(s) || !freeAllowed(notes, shells, s)) continue;
      order.push(s);
      notes.push(s);
      const ok = search();
      notes.pop();
      order.pop();
      if (ok) return true;
    }
    return false;
  };
  const ok = search();
  notes.length = base;
  return ok;
}

/** Free Play's next note: picked evenly among the allowed shells after which the stream can carry on. */
function freeNext(notes: number[], shells: number, seed: number): [note: number, seed: number] {
  const open: number[] = [];
  for (let s = 0; s < shells; s++) {
    if (!freeAllowed(notes, shells, s)) continue;
    notes.push(s);
    if (freeCanCarryOn(notes, shells)) open.push(s);
    notes.pop();
  }
  if (!open.length) throw new RangeError("Free Play has no note to play");
  const [next, r] = nextRandom(seed);
  return [open[Math.floor(r * open.length)], next];
}

type FreeStream = { notes: number[]; seed: number };
const freeStreams = new Map<string, FreeStream>();
/** Free Play notes kept per round; a longer round is walked again, keeping only the notes its rules look back on. */
const FREE_KEPT = 4096;

/** Notes `from` (inclusive) to `to` (exclusive) of a round's Free Play stream. */
function freeNotes(seed: number, shells: number, from: number, to: number): number[] {
  if (to <= FREE_KEPT) {
    const stream = remember(freeStreams, `${seed}|${shells}`, (): FreeStream => ({ notes: [], seed: mix(seed, 0) }), 64);
    while (stream.notes.length < to) {
      const [note, next] = freeNext(stream.notes, shells, stream.seed);
      stream.notes.push(note);
      stream.seed = next;
    }
    return stream.notes.slice(from, to);
  }
  // Past the first two windows no rule looks further back than one window, so a trimmed walk draws the same notes.
  let notes: number[] = [], s = mix(seed, 0);
  const out: number[] = [];
  for (let at = 0; at < to; at++) {
    const [note, next] = freeNext(notes, shells, s);
    s = next;
    if (at >= from) out.push(note);
    notes.push(note);
    if (notes.length > 2 * SONG3D_WINDOW) notes = notes.slice(-SONG3D_WINDOW);
  }
  return out;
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
      return freeNotes(seed, rules.shells, start, start + units);
    }
    case "level": {
      const all = runs(rules, seed), tune = (rules.kind === "response" ? all[index] : all[0]).slice(0, units);
      return rules.kind === "twins" ? [...tune, ...tune] : tune;
    }
  }
}
