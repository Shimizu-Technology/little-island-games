/** Every single-field change of a state, for validation fuzzing: each top-level field and each field of its objects. */
const CUES = ["ready", "hop", "land", "blocked", "shell", "stretch", "car", "tram", "splash", "safe", "finish", "over"];
const PHASES = ["play", "ending", "over", "cleared", "stopped"];
const DIRS = ["up", "right", "down", "left"];
const KINDS = ["car", "tram", "splash"];

function numbers(v: number): unknown[] {
  return [v + 1, v - 1, v + 0.5, v - 0.25, v * 2 + 1, -v - 1, 0, NaN, Infinity, 1e9, String(v), null];
}
function others(key: string, v: unknown): unknown[] {
  if (typeof v === "number") return numbers(v);
  if (typeof v === "boolean") return [!v, 0, null];
  if (typeof v === "string") {
    const pool = key === "cue" ? CUES : key === "phase" ? PHASES : key === "facing" || key === "dir" ? DIRS : key === "kind" ? KINDS : key === "level" ? ["endless", "w1-1", "w1-2", "w1-8", "w2-1", "w9-9"] : [];
    return [...pool.filter((p) => p !== v), "", 3, null];
  }
  if (v === null) return [{}, 0, [], "x"];
  if (Array.isArray(v)) return [[], [...v, v[0] ?? 0], v.slice(1), [...v].reverse(), null, {}];
  return [null, {}, []];
}
export type Change = { path: string; value: unknown; state: Record<string, unknown> };
export function* singleChanges(s: object): Generator<Change> {
  const base = s as Record<string, unknown>;
  for (const [key, v] of Object.entries(base)) {
    for (const value of others(key, v)) if (!Object.is(value, v)) yield { path: key, value, state: { ...structuredClone(base), [key]: value } };
    if (v && typeof v === "object" && !Array.isArray(v))
      for (const [sub, w] of Object.entries(v)) {
        for (const value of others(sub, w)) if (!Object.is(value, w)) yield { path: `${key}.${sub}`, value, state: { ...structuredClone(base), [key]: { ...(v as object), [sub]: value } } };
        const { [sub]: _gone, ...rest } = v as Record<string, unknown>;
        yield { path: `${key}.${sub}`, value: "(missing)", state: { ...structuredClone(base), [key]: rest } };
      }
    const { [key]: _gone, ...rest } = base;
    yield { path: key, value: "(missing)", state: structuredClone(rest) };
  }
}
