/**
 * Reef Builder's saved-round rules as they were when the 3D reef began (program/4.0 at 87da8bdd), frozen for good.
 *
 * A family save may hold a half-built 2D reef (`ArcadeLearner.session`) for as long as anyone keeps a backup, and one
 * session that fails its check refuses the whole save file. So the check that save path runs lives here, with every
 * level object, shape and helper it reads copied in as literal values. This file stands alone: it names no other
 * module, not even for a type, so nothing changed elsewhere can change what it accepts.
 *
 * Never edit or delete this file, not even when the 2D game retires. `tests/reef-legacy-v2.test.ts` pins its bytes
 * and the JSON of its 56 levels. The 3D reef keeps its own level table elsewhere, and that one can change freely.
 */
export type WorldId = "w1" | "w2" | "w3" | "w4" | "w5" | "w6" | "learn";
export type LevelId = `${WorldId}-${number}`;
export type ReefLevel = { id: LevelId; world: WorldId; index: number; name: string; goals: readonly [string, string, string]; goal: "lines" | "fish" | "score"; target: number; greatMoves: number; goodMoves: number; startingRows: number; complexity: number; rocks: number[]; targetSum?: number };
export type CoralPiece = { cells: readonly (readonly [number, number])[]; value: number; color: number };
export type ReefState = { version: 2; appearance: number[]; level: ReefLevel | "endless"; board: number[]; fish: number[]; pieces: (CoralPiece | null)[]; seed: number; helper: boolean; moves: number; lines: number; rescued: number; score: number; status: "playing" | "cleared" | "full" | "stopped"; event: number; lastClear: number[]; lastFish: number; lastFishCells: number[]; lastPoints: number; message: string; helped?: boolean };
/** The eleven coral silhouettes of the 2D reef. */
export const SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0]], [[0, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 0], [1, 1]], [[0, 0], [0, 1], [0, 2], [0, 3]],
  [[0, 1], [1, 0], [1, 1], [1, 2]], [[0, 0], [1, 0], [2, 0], [2, 1]], [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]],
];
/** The 56 level objects of the 2D reef, in order, exactly as a saved round holds them. */
export const reefLevels: readonly ReefLevel[] = [
  {"id":"w1-1","index":1,"world":"w1","name":"Little lagoon 1","goal":"lines","target":3,"greatMoves":10,"goodMoves":14,"startingRows":1,"rocks":[],"complexity":7,"goals":["Clear 3 lines","Finish in 14 moves","Finish in 10 moves"]},
  {"id":"w1-2","index":2,"world":"w1","name":"Little lagoon 2","goal":"lines","target":3,"greatMoves":10,"goodMoves":14,"startingRows":1,"rocks":[],"complexity":7,"goals":["Clear 3 lines","Finish in 14 moves","Finish in 10 moves"]},
  {"id":"w1-3","index":3,"world":"w1","name":"Little lagoon 3","goal":"lines","target":3,"greatMoves":10,"goodMoves":14,"startingRows":1,"rocks":[],"complexity":7,"goals":["Clear 3 lines","Finish in 14 moves","Finish in 10 moves"]},
  {"id":"w1-4","index":4,"world":"w1","name":"Little lagoon 4","goal":"lines","target":4,"greatMoves":10,"goodMoves":14,"startingRows":1,"rocks":[],"complexity":7,"goals":["Clear 4 lines","Finish in 14 moves","Finish in 10 moves"]},
  {"id":"w1-5","index":5,"world":"w1","name":"Little lagoon 5","goal":"lines","target":4,"greatMoves":10,"goodMoves":14,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 4 lines","Finish in 14 moves","Finish in 10 moves"]},
  {"id":"w1-6","index":6,"world":"w1","name":"Little lagoon 6","goal":"lines","target":4,"greatMoves":10,"goodMoves":14,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 4 lines","Finish in 14 moves","Finish in 10 moves"]},
  {"id":"w1-7","index":7,"world":"w1","name":"Little lagoon 7","goal":"lines","target":5,"greatMoves":12,"goodMoves":16,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 5 lines","Finish in 16 moves","Finish in 12 moves"]},
  {"id":"w1-8","index":8,"world":"w1","name":"Little lagoon 8","goal":"lines","target":5,"greatMoves":12,"goodMoves":16,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 5 lines","Finish in 16 moves","Finish in 12 moves"]},
  {"id":"w2-1","index":1,"world":"w2","name":"Corner garden 1","goal":"lines","target":5,"greatMoves":13,"goodMoves":17,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 5 lines","Finish in 17 moves","Finish in 13 moves"]},
  {"id":"w2-2","index":2,"world":"w2","name":"Corner garden 2","goal":"lines","target":5,"greatMoves":13,"goodMoves":17,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 5 lines","Finish in 17 moves","Finish in 13 moves"]},
  {"id":"w2-3","index":3,"world":"w2","name":"Corner garden 3","goal":"lines","target":5,"greatMoves":13,"goodMoves":17,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 5 lines","Finish in 17 moves","Finish in 13 moves"]},
  {"id":"w2-4","index":4,"world":"w2","name":"Corner garden 4","goal":"lines","target":6,"greatMoves":16,"goodMoves":20,"startingRows":1,"rocks":[],"complexity":8,"goals":["Clear 6 lines","Finish in 20 moves","Finish in 16 moves"]},
  {"id":"w2-5","index":5,"world":"w2","name":"Corner garden 5","goal":"lines","target":6,"greatMoves":16,"goodMoves":20,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 6 lines","Finish in 20 moves","Finish in 16 moves"]},
  {"id":"w2-6","index":6,"world":"w2","name":"Corner garden 6","goal":"lines","target":6,"greatMoves":16,"goodMoves":20,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 6 lines","Finish in 20 moves","Finish in 16 moves"]},
  {"id":"w2-7","index":7,"world":"w2","name":"Corner garden 7","goal":"lines","target":7,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 7 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w2-8","index":8,"world":"w2","name":"Corner garden 8","goal":"lines","target":7,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 7 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w3-1","index":1,"world":"w3","name":"Deep reef 1","goal":"lines","target":7,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 7 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w3-2","index":2,"world":"w3","name":"Deep reef 2","goal":"lines","target":7,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 7 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w3-3","index":3,"world":"w3","name":"Deep reef 3","goal":"lines","target":7,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 7 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w3-4","index":4,"world":"w3","name":"Deep reef 4","goal":"lines","target":8,"greatMoves":21,"goodMoves":25,"startingRows":1,"rocks":[],"complexity":9,"goals":["Clear 8 lines","Finish in 25 moves","Finish in 21 moves"]},
  {"id":"w3-5","index":5,"world":"w3","name":"Deep reef 5","goal":"lines","target":8,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":10,"goals":["Clear 8 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w3-6","index":6,"world":"w3","name":"Deep reef 6","goal":"lines","target":8,"greatMoves":19,"goodMoves":23,"startingRows":1,"rocks":[],"complexity":10,"goals":["Clear 8 lines","Finish in 23 moves","Finish in 19 moves"]},
  {"id":"w3-7","index":7,"world":"w3","name":"Deep reef 7","goal":"lines","target":9,"greatMoves":21,"goodMoves":25,"startingRows":1,"rocks":[],"complexity":10,"goals":["Clear 9 lines","Finish in 25 moves","Finish in 21 moves"]},
  {"id":"w3-8","index":8,"world":"w3","name":"Deep reef 8","goal":"lines","target":9,"greatMoves":21,"goodMoves":25,"startingRows":1,"rocks":[],"complexity":10,"goals":["Clear 9 lines","Finish in 25 moves","Finish in 21 moves"]},
  {"id":"w4-1","index":1,"world":"w4","name":"Current caves 1","goal":"lines","target":9,"greatMoves":20,"goodMoves":24,"startingRows":1,"rocks":[18,45],"complexity":10,"goals":["Clear 9 lines","Finish in 24 moves","Finish in 20 moves"]},
  {"id":"w4-2","index":2,"world":"w4","name":"Current caves 2","goal":"lines","target":9,"greatMoves":20,"goodMoves":24,"startingRows":1,"rocks":[18,45],"complexity":10,"goals":["Clear 9 lines","Finish in 24 moves","Finish in 20 moves"]},
  {"id":"w4-3","index":3,"world":"w4","name":"Current caves 3","goal":"lines","target":9,"greatMoves":20,"goodMoves":24,"startingRows":1,"rocks":[18,45],"complexity":10,"goals":["Clear 9 lines","Finish in 24 moves","Finish in 20 moves"]},
  {"id":"w4-4","index":4,"world":"w4","name":"Current caves 4","goal":"lines","target":10,"greatMoves":23,"goodMoves":27,"startingRows":1,"rocks":[18,45],"complexity":10,"goals":["Clear 10 lines","Finish in 27 moves","Finish in 23 moves"]},
  {"id":"w4-5","index":5,"world":"w4","name":"Current caves 5","goal":"lines","target":10,"greatMoves":22,"goodMoves":26,"startingRows":1,"rocks":[18,45],"complexity":11,"goals":["Clear 10 lines","Finish in 26 moves","Finish in 22 moves"]},
  {"id":"w4-6","index":6,"world":"w4","name":"Current caves 6","goal":"lines","target":10,"greatMoves":22,"goodMoves":26,"startingRows":1,"rocks":[18,45],"complexity":11,"goals":["Clear 10 lines","Finish in 26 moves","Finish in 22 moves"]},
  {"id":"w4-7","index":7,"world":"w4","name":"Current caves 7","goal":"lines","target":11,"greatMoves":25,"goodMoves":29,"startingRows":1,"rocks":[18,45],"complexity":11,"goals":["Clear 11 lines","Finish in 29 moves","Finish in 25 moves"]},
  {"id":"w4-8","index":8,"world":"w4","name":"Current caves 8","goal":"lines","target":11,"greatMoves":25,"goodMoves":29,"startingRows":1,"rocks":[18,45],"complexity":11,"goals":["Clear 11 lines","Finish in 29 moves","Finish in 25 moves"]},
  {"id":"w5-1","index":1,"world":"w5","name":"Winding nursery 1","goal":"lines","target":11,"greatMoves":29,"goodMoves":33,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 11 lines","Finish in 33 moves","Finish in 29 moves"]},
  {"id":"w5-2","index":2,"world":"w5","name":"Winding nursery 2","goal":"lines","target":11,"greatMoves":29,"goodMoves":33,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 11 lines","Finish in 33 moves","Finish in 29 moves"]},
  {"id":"w5-3","index":3,"world":"w5","name":"Winding nursery 3","goal":"lines","target":11,"greatMoves":29,"goodMoves":33,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 11 lines","Finish in 33 moves","Finish in 29 moves"]},
  {"id":"w5-4","index":4,"world":"w5","name":"Winding nursery 4","goal":"lines","target":12,"greatMoves":31,"goodMoves":35,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 12 lines","Finish in 35 moves","Finish in 31 moves"]},
  {"id":"w5-5","index":5,"world":"w5","name":"Winding nursery 5","goal":"lines","target":12,"greatMoves":31,"goodMoves":35,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 12 lines","Finish in 35 moves","Finish in 31 moves"]},
  {"id":"w5-6","index":6,"world":"w5","name":"Winding nursery 6","goal":"lines","target":12,"greatMoves":31,"goodMoves":35,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 12 lines","Finish in 35 moves","Finish in 31 moves"]},
  {"id":"w5-7","index":7,"world":"w5","name":"Winding nursery 7","goal":"lines","target":13,"greatMoves":34,"goodMoves":38,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 13 lines","Finish in 38 moves","Finish in 34 moves"]},
  {"id":"w5-8","index":8,"world":"w5","name":"Winding nursery 8","goal":"lines","target":13,"greatMoves":34,"goodMoves":38,"startingRows":1,"rocks":[10,26,37,53],"complexity":11,"goals":["Clear 13 lines","Finish in 38 moves","Finish in 34 moves"]},
  {"id":"w6-1","index":1,"world":"w6","name":"Scattered atoll 1","goal":"lines","target":13,"greatMoves":30,"goodMoves":34,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 13 lines","Finish in 34 moves","Finish in 30 moves"]},
  {"id":"w6-2","index":2,"world":"w6","name":"Scattered atoll 2","goal":"lines","target":13,"greatMoves":30,"goodMoves":34,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 13 lines","Finish in 34 moves","Finish in 30 moves"]},
  {"id":"w6-3","index":3,"world":"w6","name":"Scattered atoll 3","goal":"lines","target":13,"greatMoves":30,"goodMoves":34,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 13 lines","Finish in 34 moves","Finish in 30 moves"]},
  {"id":"w6-4","index":4,"world":"w6","name":"Scattered atoll 4","goal":"lines","target":14,"greatMoves":34,"goodMoves":38,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 14 lines","Finish in 38 moves","Finish in 34 moves"]},
  {"id":"w6-5","index":5,"world":"w6","name":"Scattered atoll 5","goal":"lines","target":14,"greatMoves":34,"goodMoves":38,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 14 lines","Finish in 38 moves","Finish in 34 moves"]},
  {"id":"w6-6","index":6,"world":"w6","name":"Scattered atoll 6","goal":"lines","target":14,"greatMoves":34,"goodMoves":38,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 14 lines","Finish in 38 moves","Finish in 34 moves"]},
  {"id":"w6-7","index":7,"world":"w6","name":"Scattered atoll 7","goal":"lines","target":15,"greatMoves":37,"goodMoves":41,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 15 lines","Finish in 41 moves","Finish in 37 moves"]},
  {"id":"w6-8","index":8,"world":"w6","name":"Scattered atoll 8","goal":"lines","target":15,"greatMoves":37,"goodMoves":41,"startingRows":1,"rocks":[9,22,33,46,49,62],"complexity":11,"goals":["Clear 15 lines","Finish in 41 moves","Finish in 37 moves"]},
  {"id":"learn-1","index":1,"world":"learn","name":"Two corals make ten","goal":"lines","target":2,"greatMoves":4,"goodMoves":7,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 2 lines of 10","Finish in 7 moves","Finish in 4 moves"]},
  {"id":"learn-2","index":2,"world":"learn","name":"Ten along the reef","goal":"lines","target":2,"greatMoves":4,"goodMoves":7,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 2 lines of 10","Finish in 7 moves","Finish in 4 moves"]},
  {"id":"learn-3","index":3,"world":"learn","name":"Find a number partner","goal":"lines","target":3,"greatMoves":6,"goodMoves":9,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 3 lines of 10","Finish in 9 moves","Finish in 6 moves"]},
  {"id":"learn-4","index":4,"world":"learn","name":"A cross of ten","goal":"lines","target":3,"greatMoves":6,"goodMoves":9,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 3 lines of 10","Finish in 9 moves","Finish in 6 moves"]},
  {"id":"learn-5","index":5,"world":"learn","name":"Three number corals","goal":"lines","target":4,"greatMoves":9,"goodMoves":12,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 4 lines of 10","Finish in 12 moves","Finish in 9 moves"]},
  {"id":"learn-6","index":6,"world":"learn","name":"Ten in two directions","goal":"lines","target":4,"greatMoves":9,"goodMoves":12,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 4 lines of 10","Finish in 12 moves","Finish in 9 moves"]},
  {"id":"learn-7","index":7,"world":"learn","name":"Leave room for ten","goal":"lines","target":5,"greatMoves":10,"goodMoves":13,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 5 lines of 10","Finish in 13 moves","Finish in 10 moves"]},
  {"id":"learn-8","index":8,"world":"learn","name":"A reef full of tens","goal":"lines","target":5,"greatMoves":10,"goodMoves":13,"startingRows":1,"rocks":[],"complexity":1,"targetSum":10,"goals":["Make 5 lines of 10","Finish in 13 moves","Finish in 10 moves"]},
];
export function placementCells(s: ReefState, piece: CoralPiece, row: number, col: number): number[] | null {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  const cells = piece.cells.map(([r, c]) => [row + r, col + c] as const);
  if (cells.some(([r, c]) => r < 0 || r >= 8 || c < 0 || c >= 8 || s.board[r * 8 + c])) return null;
  if (s.level !== "endless" && s.level.targetSum) {
    const target = s.level.targetSum;
    const next = [...s.board]; cells.forEach(([r, c]) => { next[r * 8 + c] = piece.value; });
    if (cells.some(([r, c]) => Array.from({ length: 8 }, (_, i) => next[r * 8 + i]).reduce((a, b) => a + b, 0) > target || Array.from({ length: 8 }, (_, i) => next[i * 8 + c]).reduce((a, b) => a + b, 0) > target)) return null;
  }
  return cells.map(([r, c]) => r * 8 + c);
}
export function hasReefMove(s: ReefState): boolean {
  for (const piece of s.pieces) if (piece) for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) if (placementCells(s, piece, row, col)) return true;
  return false;
}
export const reefGoalValue = (s: ReefState) => s.level === "endless" ? s.score : s.level.goal === "lines" ? s.lines : s.level.goal === "fish" ? s.rescued : s.score;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => object(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const integer = (v: unknown, max = 99999999) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
/** Upgrade only a strictly valid old state, without mutating or discarding its original. */
export function migrateReef(v: unknown): ReefState | null {
  if (validReef(v)) return v;
  if (!object(v) || "version" in v || "appearance" in v || !Array.isArray(v.board)) return null;
  const next = { ...v, version: 2, appearance: v.board.map((value, i) => typeof value === "number" && value ? (i + value) % 4 : -1) };
  return validReef(next) ? next : null;
}
export function validReef(v: unknown): v is ReefState {
  if (object(v) && "helped" in v) { const { helped, ...rest } = v; return typeof helped === "boolean" && validReef(rest); }
  if (!exact(v, ["version", "appearance", "level", "board", "fish", "pieces", "seed", "helper", "moves", "lines", "rescued", "score", "status", "event", "lastClear", "lastFish", "lastFishCells", "lastPoints", "message"]) || !(v.level === "endless" || reefLevels.some(l => JSON.stringify(l) === JSON.stringify(v.level))) || !Array.isArray(v.board) || v.board.length !== 64 || !v.board.every(n => integer(n, 9)) || !Array.isArray(v.fish) || new Set(v.fish).size !== v.fish.length || !v.fish.every(n => integer(n, 63) && (v.board as number[])[n]) || !Array.isArray(v.pieces) || v.pieces.length !== 3) return false;
  if (!v.pieces.every(p => p === null || exact(p, ["cells", "value", "color"]) && integer(p.value, 9) && (p.value as number) > 0 && integer(p.color, 3) && Array.isArray(p.cells) && SHAPES.some(shape => JSON.stringify(shape) === JSON.stringify(p.cells))) || !integer(v.seed, 0xffffffff) || typeof v.helper !== "boolean" || ![v.moves, v.lines, v.rescued, v.score, v.lastFish, v.lastPoints, v.event].every(n => integer(n)) || !["playing", "cleared", "full", "stopped"].includes(v.status as string) || typeof v.message !== "string" || v.message.length > 400) return false;
  for (const cells of [v.lastClear, v.lastFishCells]) if (!Array.isArray(cells) || new Set(cells).size !== cells.length || !cells.every(n => integer(n, 63))) return false;
  if (v.version !== 2 || !Array.isArray(v.appearance) || v.appearance.length !== 64 || !v.appearance.every((id, i) => (v.board as number[])[i] ? integer(id, 3) : id === -1)) return false;
  const s = v as ReefState;
  if (s.event !== s.moves || s.lastFish !== s.lastFishCells.length || s.lastFishCells.some(n => !s.lastClear.includes(n)) || (s.level !== "endless" && s.level.rocks.some(i => s.board[i] !== 9 || s.fish.includes(i) || s.lastClear.includes(i)))) return false;
  return (s.status !== "playing" || hasReefMove(s)) && (s.status !== "full" || !hasReefMove(s)) && (s.status !== "cleared" || s.level !== "endless" && reefGoalValue(s) >= s.level.target) && (s.status !== "stopped" || s.level === "endless");
}
