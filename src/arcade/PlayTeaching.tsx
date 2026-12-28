import { Button, Copy, Heading } from "../board/WarmUI";
import React from "react";
import { View } from "react-native";
import { TeachStart } from "./TeachStart";
import type { SayFn } from "./audio";
import type { OutfitId } from "./progress";
import type { ArcadeLevel } from "./types";

export type ArcadeTeachProps = {
  learning: boolean; together: boolean; goal: string;
  onTone: (tone: string, haptic?: boolean) => void;
  /** Speaks through the screen's narration player and carries its stop capability. */
  onSay?: SayFn;
  /** The screen started this lesson's spoken introduction when it opened. */
  introStarted?: boolean;
  /** The outfit the game's hero wears (Crab Crossing's lesson dresses Kiko in it). */
  outfit?: OutfitId;
  /** False while the app is in the background or the sheet is closing: a drawn demo stops and frees its surface. */
  active?: boolean;
  /** The level the lesson is shown for, so a game may teach one world differently from another. */
  level?: ArcadeLevel | "endless";
  /**
   * True while the round started from this sheet is held under it, until its first picture: while true, play no sound
   * and make no announcement; keep drawing. The screen stops its lesson narration as the round starts. The lesson
   * must skip `onSay` and its `stop` while held and hold any other voices or announcements itself.
   * Left out (never false) whenever the sheet is not held.
   */
  held?: boolean;
};
/** Game demos supply only their teaching content; the frame owns the sheet and completion. */
export function PlayTeaching({ children, goal, detail, onHear, onPlay }: {
  children: React.ReactNode; goal: string; detail: string; onHear: () => void; onPlay: () => void;
}) {
  return <View style={{ gap: 16, alignItems: "center", backgroundColor: "#FFFDF8", padding: 16, borderRadius: 24 }}>{children}
    <Heading style={{ textAlign: "center", fontSize: 23 }}>{goal}</Heading>
    <Copy style={{ textAlign: "center" }}>{detail}</Copy>
    <Button quiet onPress={onHear}>Hear how to play</Button>
    <TeachStart onPlay={onPlay}/>
  </View>;
}
