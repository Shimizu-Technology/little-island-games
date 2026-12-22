import React from "react";
import { View } from "react-native";
import { Heading } from "../../board/WarmUI";
import { BallArt } from "./Art";
import { Bob } from "./Motion";
/**
 * Beach Ball's 2D goal line and "Show me" picture. `palm` is always false: Palm Patrol's 2D lines and picture were
 * here until PP1.17 retired the 2D Palm Patrol (its words are in palm-patrol/play/words.ts), and the argument stays
 * so Beach Ball's calls keep their shape.
 */
export const actionInstruction = (_palm: false, learning: boolean, together = false) =>
  together
    ? "Drag your paddle. Play from opposite ends!"
    : learning
      ? "Return the ball. Count each splash together!"
      : "Drag your paddle. Bounce the ball past your buddy!";
export function Demo(_props: { palm: false; learning: boolean }) {
  return (
    <View
      style={{
        width: 290,
        height: 160,
        overflow: "hidden",
        borderRadius: 24,
        backgroundColor: "#FFF6E5",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ backgroundColor: "#EC8177", width: 100, height: 16, borderRadius: 12 }} />
      <Bob>
        <BallArt size={60} />
      </Bob>
      <View style={{ backgroundColor: "#56D7BE", width: 100, height: 16, borderRadius: 12 }} />
      <Heading style={{ color: "#3D2B24", fontSize: 20 }}>← Drag your paddle →</Heading>
    </View>
  );
}
