/**
 * Touch bound to one bundle (spec: "Same-frame input & Hold-swap gesture rule").
 *
 * A touch keeps the piece-identity token from the moment the finger went down. Once the engine's
 * token moves on (the bundle locked and the next one spawned, or a Deck swap succeeded) the touch
 * has expired: it sends nothing more until the finger lifts, so a drag, a held pull or a flick never
 * slides, turns or drops the bundle that replaced it. The engine already turned soft drop off, and
 * an expired pull cannot turn it back on. A refused Deck swap leaves the token alone, so the touch
 * carries on.
 *
 * The token moves on only when the next bundle appears, after the breath or clear beat, so a touch
 * that began in play also expires the moment its bundle locks: it never turns, slides or drops the
 * next bundle, even if the finger lifts as a tap during the beat. A touch that begins during the
 * beat is meant for the next bundle, but only its tap counts: lifted during the beat it is kept as
 * the next bundle's one buffered turn, and lifted just after the bundle appears it turns it then. A
 * drag begun during the beat sends nothing and stays bound to the old bundle until the finger lifts.
 */
import { cargoInputs, type CargoInput, type CargoState } from "./engine";

export type CargoTouch = {
  readonly token: number;
  /** Columns of slide already sent. */
  readonly columns: number;
  /** This touch turned soft drop on. */
  readonly soft: boolean;
  /** Lifted, flicked, tapped or expired: sends nothing more. */
  readonly done: boolean;
  /** The finger came down during a breath or clear beat, before the next bundle appeared. */
  readonly beat: boolean;
};
export type CargoGesture =
  | { type: "slide"; columns: number }
  | { type: "pull"; on: boolean }
  | { type: "flick" }
  | { type: "tap" }
  | { type: "lift" };

type TouchView = Pick<CargoState, "token" | "phase" | "pause">;
/** A breath or clear beat, unpaused: a tap there turns the next bundle on its first frame. */
const beatOpen = (s: TouchView) => s.pause === "none" && (s.phase === "breath" || s.phase === "clear");
/**
 * A touch that begins while the round is paused, counting, waiting for Continue, rescuing or ending
 * sends nothing at all: the screen uses it only to wake the round, so it never turns, slides or
 * drops the bundle afterwards.
 */
export const touchDown = (s: TouchView): CargoTouch => ({
  token: s.token,
  columns: 0,
  soft: false,
  done: !(s.pause === "none" && (s.phase === "play" || beatOpen(s))),
  beat: beatOpen(s),
});
/** The touch may still steer: it is unfinished, the round is on and unpaused, and its bundle is still the active one. */
export const touchLive = (s: TouchView, t: CargoTouch) => !t.done && s.pause === "none" && s.phase === "play" && t.token === s.token;

/** What one gesture event sends to the engine, and the touch afterwards. */
export function touchInputs(s: TouchView, t: CargoTouch, g: CargoGesture): { touch: CargoTouch; inputs: CargoInput[] } {
  if (t.beat) {
    // A touch begun during a beat sends only its tap: kept for the next bundle while the beat lasts, or a turn once that bundle has just appeared.
    const kept = beatOpen(s) && s.token === t.token,
      fresh = s.pause === "none" && s.phase === "play" && s.token === t.token + 1;
    if (g.type === "tap" && !t.done && (kept || fresh)) return { touch: { ...t, done: true }, inputs: [{ type: "rotate" }] };
    return { touch: { ...t, done: true, soft: false }, inputs: [] };
  }
  if (!touchLive(s, t)) return { touch: { ...t, done: true, soft: false }, inputs: [] };
  switch (g.type) {
    case "slide": {
      if (!Number.isFinite(g.columns)) return { touch: t, inputs: [] };
      const columns = Math.trunc(g.columns),
        delta = columns - t.columns,
        type = delta < 0 ? "left" : "right";
      return { touch: { ...t, columns }, inputs: Array.from({ length: Math.abs(delta) }, () => ({ type }) as CargoInput) };
    }
    case "pull":
      return g.on === t.soft ? { touch: t, inputs: [] } : { touch: { ...t, soft: g.on }, inputs: [{ type: "soft", value: g.on }] };
    case "flick":
      return { touch: { ...t, done: true, soft: false }, inputs: [{ type: "drop" }] };
    case "tap":
      return { touch: { ...t, done: true }, inputs: [{ type: "rotate" }] };
    case "lift":
      return { touch: { ...t, done: true, soft: false }, inputs: t.soft ? [{ type: "soft", value: false }] : [] };
  }
}

/** Apply one gesture event to the round. */
export function cargoTouch(s: CargoState, t: CargoTouch, g: CargoGesture): { state: CargoState; touch: CargoTouch } {
  const { touch, inputs } = touchInputs(s, t, g);
  return { state: cargoInputs(s, inputs), touch };
}
