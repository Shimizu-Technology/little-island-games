/**
 * RB1.17 (issue #591): Reef Builder 3D's two spoken intro lines, and what the speech layer does with them before both
 * voices are recorded.
 *
 * - The words are written out here by value: short, for a young child, saying what the 2D lines say for the 3D board
 *   (the Islander building, a drag or the tap, the light and the second tap, rows and columns; Make Ten's totals).
 *   The world line is the lead's wording (review 1 of #676): no hearts or tides, which the board explains when one
 *   comes. Today's 2D lines are unchanged.
 * - The world line's words are the ones the "Show me" sheet shows (words.ts `REEF3D_INTRO_WORDS`), word for word.
 * - Until the lead records both voices at integration, the two keys wait in src/arcade/unrecorded.ts, and no recording
 *   is claimed for them: no row in scripts/learn/arcade.json (the manifest both voices are made from), no clip and no
 *   row in src/content/neuralAudio.ts.
 * - With the 3D switch on, a 3D level resolves its 3D key, and the arcade's speech says nothing for it ("Hear how to
 *   play" stays quiet and the words stay on screen), with no fallback to the 2D clip. With the switch off, as shipped,
 *   no player ever reaches these keys (tests/reef-3d-lesson-wiring.test.ts and tests/arcade-speech-keys.test.ts).
 * Only Reef Builder's own `UNRECORDED` keys are read here.
 */
import React from "react";
import { existsSync, readFileSync } from "node:fs";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

await vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  // The voice banks' clips resolve to their paths, as Metro resolves them to asset ids.
  for (const ext of [".wav", ".m4a", ".mp3"]) extensions[ext] = (m, path) => { m.exports = path; };
});
const spoken = vi.hoisted(() => [] as string[]);
const native = vi.hoisted(() => ({ replaced: [] as unknown[], played: 0 }));
vi.mock("expo-audio", () => ({
  createAudioPlayer: () => ({ play() {}, pause() {}, remove() {}, seekTo: async () => {}, addListener: () => ({ remove() {} }) }),
  useAudioPlayer: () => ({ play() { native.played++; }, pause() {}, replace(source: unknown) { native.replaced.push(source); } }),
  setAudioModeAsync: async () => {},
}));
vi.mock("../src/components/Audio", () => ({ useSoundControls: () => ({ play: (key: string) => { spoken.push(key); return true; }, stop() {} }) }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) } }));
vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));
vi.mock("expo-haptics", () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

const { useArcadeAudio } = await import("../src/arcade/audio");
const { UNRECORDED } = await import("../src/arcade/unrecorded");
const { REEF3D_INTRO_SPEECH, REEF3D_INTRO_WORDS, REEF3D_TEN_SPEECH, REEF3D_TEN_WORDS } = await import("../src/arcade/games/reef-builder/play/words");
const { withReef3D } = await import("../src/arcade/games/reef-builder/play/entry");
const { reefLevel, reefLevels } = await import("../src/arcade/games/reef-builder/engine");
const { REEF_3D } = await import("../src/arcade/games/reef-builder/play/choose");

const lines = JSON.parse(readFileSync("scripts/arcade-speech.json", "utf8")) as Record<string, string>;
const recorded = JSON.parse(readFileSync("scripts/learn/arcade.json", "utf8")) as Record<string, string>;
const voices = readFileSync("src/content/neuralAudio.ts", "utf8");
const KEYS = [REEF3D_INTRO_SPEECH, REEF3D_TEN_SPEECH] as const;

/** A 2D entry with today's keys, wrapped with World 1 and Make Ten switched on and a stand-in 3D board. */
const onEntry = () => withReef3D({
  levels: reefLevels, level: reefLevel, clearedTitle: "", Board: () => null as never, learningSkill: () => null,
  speech: (learning: boolean) => (learning ? "arcade-reef-ten" : "arcade-reef-intro"),
}, { on: new Set(["w1", "learn"]), Board3D: () => null as never });

let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  spoken.length = 0;
  vi.unstubAllGlobals();
});

describe("the two 3D lines", () => {
  it("are these words, short, for a young child, and today's 2D lines are unchanged", () => {
    expect(KEYS).toEqual(["arcade-reef-intro-3d", "arcade-reef-ten-3d"]);
    expect(lines["arcade-reef-intro-3d"]).toBe("Help your Islander build a reef. Drag a coral to a spot. Or tap a coral, tap a spot to see the light, and tap again. Full rows and columns set fish free. Take your time.");
    expect(lines["arcade-reef-ten-3d"]).toBe("These corals have numbers. Help your Islander put six beside four. Watch the total. A line that makes ten clears, and the fish swims free.");
    expect(lines["arcade-reef-intro"]).toBe("Let’s build a reef. Drag a coral piece into an open space. You can also tap a piece, then tap its spot. Full rows or columns release little fish. There is no hurry.");
    expect(lines["arcade-reef-ten"]).toBe("These corals have numbers. Put six beside four. Together they make ten, and the fish can swim free.");
    for (const key of KEYS) {
      for (const s of lines[key]!.split(/(?<=[.!?])\s+/)) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(14);
      expect(lines[key]!.split(/\s+/).length, key).toBeLessThanOrEqual(45);
    }
    // The world intro names the Islander building, the drag, the tap that shows the light and the tap that places it,
    // and rows and columns; it promises nothing about hearts or tides. Make Ten's names its totals.
    expect(lines["arcade-reef-intro-3d"]).toMatch(/Islander build/);
    expect(lines["arcade-reef-intro-3d"]).toMatch(/Drag a coral to a spot\./);
    expect(lines["arcade-reef-intro-3d"]).toMatch(/tap a coral, tap a spot to see the light, and tap again\./);
    expect(lines["arcade-reef-intro-3d"]).toMatch(/rows and columns/);
    expect(lines["arcade-reef-intro-3d"]).not.toMatch(/heart|tide/i);
    expect(lines["arcade-reef-ten-3d"]).toMatch(/total\. A line that makes ten/);
  });

  it("the world line is what the Show me sheet shows under the goal, word for word", () => {
    expect(REEF3D_INTRO_WORDS).toBe(lines[REEF3D_INTRO_SPEECH]);
  });

  it("the Make Ten Show me words match the line for its recording", () => {
    expect(REEF3D_TEN_WORDS === lines[REEF3D_TEN_SPEECH], REEF3D_TEN_SPEECH).toBe(true);
  });

  it("wait for their recordings: listed in unrecorded.ts, with no recording, clip or voice row claimed", () => {
    for (const key of KEYS) {
      expect(UNRECORDED.has(key), key).toBe(true);
      expect(recorded, key).not.toHaveProperty(key);
      expect(voices, key).not.toContain(`"${key}"`);
      for (const clip of [`assets/audio/${key}.m4a`, `assets/audio/calm/${key}.m4a`]) expect(existsSync(clip), clip).toBe(false);
    }
    // Today's 2D lines are recorded word for word, in both voices, and are not waiting.
    for (const key of ["arcade-reef-intro", "arcade-reef-ten"]) {
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(recorded[key], key).toBe(lines[key]);
      expect(voices).toContain(`"${key}": require("../../assets/audio/${key}.m4a")`);
      expect(voices).toContain(`"${key}": require("../../assets/audio/calm/${key}.m4a")`);
    }
  });
});

describe("switching on", () => {
  it("is held until both lines are recorded: the shipped REEF_3D stays empty while either key waits in unrecorded.ts", () => {
    // Switching a level on without the recordings breaks the build here. The recording commit at switch-on removes
    // the keys from UNRECORDED and adds their manifest rows and clips; then REEF_3D may list levels.
    const waiting = KEYS.filter(key => UNRECORDED.has(key));
    if (waiting.length > 0) expect([...REEF_3D], `REEF_3D lists levels while ${waiting.join(" and ")} have no recording`).toEqual([]);
  });
});

describe("the speech layer, with the 3D switch on", () => {
  it("resolves the 3D key for a 3D level and says nothing for it, with no fallback; a 2D level's line plays as before", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    let say: (key: string) => boolean = () => false;
    function Probe() {
      say = useArcadeAudio("reef-builder", { sound: true, effects: true } as never, false, true, true).say;
      return null;
    }
    await act(async () => { tree = create(<Probe/>); });
    const entry = onEntry();
    const world = entry.speech(false, false, reefLevel("w1-2")), ten = entry.speech(true, false, reefLevel("learn-2"));
    expect([world, ten]).toEqual(["arcade-reef-intro-3d", "arcade-reef-ten-3d"]);
    expect(say(world)).toBe(false);
    expect(say(ten)).toBe(false);
    expect(spoken).toEqual([]);
    // A 2D level in the same build hears today's recorded line.
    const twoD = entry.speech(false, false, reefLevel("w2-2"));
    expect(twoD).toBe("arcade-reef-intro");
    expect(say(twoD)).toBe(true);
    expect(spoken).toEqual(["arcade-reef-intro"]);
  });

  it("the voice player has no clip for either key in either voice, so it would play nothing rather than another line", async () => {
    const { hasSpeech } = await vi.importActual<typeof import("../src/components/Audio")>("../src/components/Audio");
    for (const key of KEYS) for (const voice of ["warm", "calm"] as const) expect(hasSpeech(key, voice), `${key} ${voice}`).toBe(false);
    for (const key of ["arcade-reef-intro", "arcade-reef-ten"]) for (const voice of ["warm", "calm"] as const) expect(hasSpeech(key, voice), `${key} ${voice}`).toBe(true);
  });
});
