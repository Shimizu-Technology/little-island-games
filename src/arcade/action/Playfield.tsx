import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, type ViewStyle } from "react-native";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { GestureDetector } from "react-native-gesture-handler";
import { Text } from "../../components/Text";
import { Button } from "../../components/ui";
import { useReducedMotion } from "../../components/motion";
import { beachWallContact } from "../feelArt";
import { ArcadeSprite } from "../Sprite";
import { multiTouchDrag, type TouchPoints } from "../Input";
import { beachPoses } from "./poses";
import { HIDDEN_POSE } from "../poses";
import { beachHud } from "../publication";
import { useArcadeUiLoop } from "../uiLoop";
import type { ArcadeResult } from "../types";
import { BeachIllustration, BeachSpark, BeachWallSplash, Scene, TurtleArt } from "./Art";
import {
  BeachBallMotion,
  BeachPaddleMotion,
  BeachPaddleShine,
  BeachTurtleMotion,
  useBeachSounds,
  type BeachArtPose,
} from "./Motion";
import { beachBallLayout, beachPaddleLayout } from "../games/beach-ball/illustrated";
import { beachResult, paddleWidth, type BeachState } from "../games/beach-ball/engine";
import { arenaTransform, arenaTouch, type Arena } from "./arena";
import {
  mapSeatPointers,
  beachFrameStep,
  type SeatPointers,
  type BeachFrame,
} from "./controls";
const gestureStyle: ViewStyle = Platform.OS === "web" ? ({ touchAction: "none", userSelect: "none" } as ViewStyle) : {};
function useArena(width: number, height: number) {
  const [size, setSize] = useState({ width, height });
  const arena = useSharedValue(arenaTransform(width, height));
  const camera = useMemo(() => arenaTransform(size.width, size.height), [size.width, size.height]);
  return {
    size,
    camera,
    arena,
    layout: (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
      const { width, height } = e.nativeEvent.layout;
      arena.set(arenaTransform(width, height));
      setSize({ width, height });
    },
  };
}
const ArenaScene = memo(function ArenaScene({
  palm,
  world,
  camera,
}: {
  palm: boolean;
  world: "w1" | "w2" | "w3" | "w4" | "w5" | "w6" | "learn";
  camera: Arena;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: camera.x,
        top: camera.y,
        width: camera.width,
        height: camera.height,
        overflow: "hidden",
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: "#FFFFFF44",
      }}
    >
      <Scene palm={palm} world={world} width={camera.width} height={camera.height} court={!palm} />
    </View>
  );
});
function BeachPill({
  children,
  label,
  tone = "lagoon",
  testID,
  maxWidth,
}: {
  children: React.ReactNode;
  label?: string;
  tone?: "lagoon" | "coral" | "learn";
  testID?: string;
  maxWidth?: number;
}) {
  const backgroundColor = tone === "coral" ? "#6D2B3AEF" : tone === "learn" ? "#1E5954F2" : "#144859F0";
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      style={{
        maxWidth,
        paddingHorizontal: 11,
        paddingVertical: 5,
        borderRadius: 16,
        backgroundColor,
        borderWidth: 1.5,
        borderColor: "#4D301E",
        borderTopColor: "#FFF2C2",
      }}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.3}
        style={{ color: "#FFF7DC", fontSize: 15, lineHeight: 19, fontWeight: "800" }}
      >
        {children}
      </Text>
    </View>
  );
}

const BeachSprites = memo(function BeachSprites({
  poses,
  scale,
  helper,
  together,
  reduced,
}: {
  poses: SharedValue<BeachArtPose[]>;
  scale: number;
  helper: boolean;
  together: boolean;
  reduced: boolean;
}) {
  const ball = beachBallLayout(scale);
  const turtleSize = 86 * scale;
  const turtlePad = Math.ceil(turtleSize * 0.14);
  const turtleCanvas = turtleSize + turtlePad * 2;
  const sparkBox = 5 * scale;
  const sparkPad = Math.ceil(3 * scale);
  const sparkSize = sparkBox + sparkPad * 2;
  return (
    <>
      {[0, 1].map((i) => (
        <ArcadeSprite
          key={`b${i}`}
          poses={poses}
          index={i}
          width={ball.size}
          height={ball.size}
          padding={ball.padding}
        >
          <BeachBallMotion poses={poses} index={i} canvas={ball.canvas} inkDiameter={ball.inkDiameter}>
            <BeachIllustration kind="ball" frame={ball.image} testID={`beach-ball-${i}-image`} />
          </BeachBallMotion>
        </ArcadeSprite>
      ))}
      {[0, 1].map((i) => {
        const seat = i as 0 | 1;
        const logicalWidth = helper && (i === 0 || together) ? 116 : 86;
        const paddle = beachPaddleLayout(logicalWidth, scale, seat);
        const badgeSize = 13 * scale;
        return (
          <ArcadeSprite
            key={`p${i}`}
            poses={poses}
            index={2 + i}
            width={paddle.width}
            height={paddle.height}
            padding={paddle.padding}
          >
            <BeachPaddleMotion
              poses={poses}
              index={2 + i}
              seat={seat}
              scale={scale}
              width={paddle.canvasWidth}
              height={paddle.canvasHeight}
            >
              <BeachIllustration kind="paddle" frame={paddle.image} testID={`beach-paddle-${i}-image`} />
              <BeachPaddleShine poses={poses} index={2 + i} seat={seat} inkBox={paddle.inkBox} />
              <View
                testID={`beach-paddle-badge-${i}`}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: paddle.inkBox.left + paddle.inkBox.width * 0.12,
                  top: paddle.inkBox.top + (paddle.inkBox.height - badgeSize) / 2,
                  width: badgeSize,
                  height: badgeSize,
                  borderRadius: badgeSize / 2,
                  backgroundColor: i ? "#BA4653" : "#1B6E7D",
                  borderWidth: Math.max(1, 1.2 * scale),
                  borderColor: "#FFF7DC",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  style={{ fontSize: 8.5 * scale, lineHeight: 10 * scale, color: "#FFF7DC", fontWeight: "800" }}
                >
                  {i ? "◆" : "●"}
                </Text>
              </View>
            </BeachPaddleMotion>
          </ArcadeSprite>
        );
      })}
      <ArcadeSprite
        poses={poses}
        index={12}
        width={turtleSize}
        height={turtleSize}
        padding={{ left: turtlePad, right: turtlePad, top: turtlePad, bottom: turtlePad }}
      >
        <BeachTurtleMotion poses={poses} size={turtleCanvas}>
          <View style={{ position: "absolute", left: turtlePad, top: turtlePad, width: turtleSize, height: turtleSize }}>
            <TurtleArt size={turtleSize} />
          </View>
        </BeachTurtleMotion>
      </ArcadeSprite>
      {!reduced &&
        Array.from({ length: 48 }, (_, i) => (
          <ArcadeSprite
            key={`s${i}`}
            poses={poses}
            index={14 + i}
            width={sparkBox}
            height={sparkBox}
            padding={{ left: sparkPad, right: sparkPad, top: sparkPad, bottom: sparkPad }}
          >
            <View testID={`beach-spark-${i}`} style={{ width: sparkSize, height: sparkSize }}>
              <BeachSpark size={sparkSize} kind={i % 3 === 0 ? "star" : i % 3 === 1 ? "drop" : "coral"} />
            </View>
          </ArcadeSprite>
        ))}
    </>
  );
});

function selectBeachBoardHud(state: BeachState) {
  "worklet";
  const { event, cue, score, bestRally, ...hud } = beachHud(state);
  return hud;
}

export function BeachBoard({
  initial,
  width = 360,
  height = 600,
  active,
  helper,
  onResult,
  onEnd,
  onTone,
  debug,
  names,
}: {
  initial: BeachState;
  width?: number;
  height?: number;
  active: boolean;
  helper: boolean;
  onResult: (r: ArcadeResult, winner?: 0 | 1 | null) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean; winner?: 0 | 1 | null }) => void;
  onTone: (key: string, haptic?: boolean) => void;
  debug: boolean;
  names: [string, string];
}) {
  const { camera, arena, layout } = useArena(width, height),
    reduced = useReducedMotion(),
    poses = useSharedValue<BeachArtPose[]>(Array(72).fill(HIDDEN_POSE)),
    feel = useSharedValue<{
      time: number;
      balls: BeachState["balls"];
      spins: [number, number];
      wallSquash: [number, number];
      paddleHitAt: [number, number];
      paddleHitOffset: [number, number];
      turtleHitAt: number;
      lastEvent: number;
      serial: number;
      sparks: { x: number; y: number; at: number }[];
    }>({
      time: initial.time,
      balls: initial.balls,
      spins: [0, 0],
      wallSquash: [0, 0],
      paddleHitAt: [-10, -10],
      paddleHitOffset: [0, 0],
      turtleHitAt: -10,
      lastEvent: initial.event,
      serial: 0,
      sparks: [],
    }),
    points = useSharedValue<TouchPoints>({}),
    mapping = useSharedValue<SeatPointers>({ owners: [null, null], seats: {} }),
    input = useSharedValue<BeachFrame>({ x: [null, null], helper, finish: false }),
    reported = useRef(false);
  const gesture = useMemo(() => multiTouchDrag(points).enabled(active), [points, active]);
  // Audio is an observer of the UI-owned wall serial; builders capture only worklet-safe values.
  useAnimatedReaction(() => feel.value.serial, (serial, before) => {
    if (before !== null && serial > before) runOnJS(onTone)("wall", false);
  }, [feel, onTone]);
  useAnimatedReaction(
    () => points.value,
    (next) => {
      mapping.value = mapSeatPointers(mapping.value, next, arena.value);
      const x: BeachFrame["x"] = [...input.value.x];
      for (let seat = 0; seat < 2; seat++) {
        const id = mapping.value.owners[seat];
        if (id !== null && next[id]) x[seat] = arenaTouch(arena.value, next[id].x, next[id].y).x;
      }
      input.value = { ...input.value, x };
    }
  );
  const build = useCallback(
    (s: BeachState) => {
      "worklet";
      const previous = feel.value,
        dt = s.time - previous.time;
      const sparks = previous.sparks.filter((e) => s.time - e.at < 0.14);
      let serial = previous.serial;
      const spins: [number, number] = [previous.spins[0], previous.spins[1]];
      const wallSquash: [number, number] = [
        Math.max(0, previous.wallSquash[0] - Math.max(0, dt)),
        Math.max(0, previous.wallSquash[1] - Math.max(0, dt)),
      ];
      const paddleHitAt: [number, number] = [previous.paddleHitAt[0], previous.paddleHitAt[1]];
      const paddleHitOffset: [number, number] = [previous.paddleHitOffset[0], previous.paddleHitOffset[1]];
      let turtleHitAt = previous.turtleHitAt;
      if (dt > 0) {
        for (let i = 0; i < s.balls.length; i++) {
          const b = s.balls[i];
          const contact = previous.balls[i] && beachWallContact(previous.balls[i], b, dt);
          if (contact) {
            sparks.push({ ...contact, at: s.time });
            serial++;
            wallSquash[i] = 0.14;
          }
          if (b.wait > 0) {
            wallSquash[i] = 0;
          } else if (!reduced) {
            const speed = Math.hypot(b.vx, b.vy);
            const dir = b.vx === 0 ? (b.vy < 0 ? -1 : 1) : b.vx > 0 ? 1 : -1;
            spins[i] += (dir * Math.max(2.4, speed * 0.022) + b.spin * 0.12) * dt;
          }
        }
        if (s.event !== previous.lastEvent) {
          if (s.cue === "paddle") {
            const seat: 0 | 1 = s.feedbackY > 300 ? 0 : 1;
            paddleHitAt[seat] = s.time;
            const halfWidth = paddleWidth(s, seat) / 2;
            paddleHitOffset[seat] = Math.max(-1, Math.min(1, (s.feedbackX - s.paddles[seat]) / halfWidth));
          } else if (s.cue === "turtle") {
            turtleHitAt = s.time;
          }
        }
        feel.set({
          time: s.time,
          balls: s.balls,
          spins,
          wallSquash,
          paddleHitAt,
          paddleHitOffset,
          turtleHitAt,
          lastEvent: s.event,
          serial,
          sparks: sparks.slice(-2),
        });
      }
      const next = beachPoses(s, arena.value, reduced, sparks.slice(-2)) as BeachArtPose[];
      for (let i = 0; i < s.balls.length; i++) {
        const b = s.balls[i];
        const padSquash = !reduced && b.squash > 0 ? Math.min(1, b.squash / 0.18) : 0;
        const sideSquash = !reduced && wallSquash[i] > 0 ? Math.min(1, wallSquash[i] / 0.14) : 0;
        next[i] = {
          ...next[i],
          angle: 0,
          scale: 1,
          spin: reduced ? 0 : spins[i],
          squash: padSquash,
          wallSquash: sideSquash,
          glow: reduced ? 0 : Math.max(padSquash, sideSquash) * 0.72,
        };
      }
      for (let seat = 0; seat < 2; seat++) {
        const hitAge = s.time - paddleHitAt[seat];
        const dip =
          reduced || hitAge < 0 || hitAge >= 0.16
            ? 0
            : hitAge < 0.07
              ? (1 - hitAge / 0.07) ** 2
              : -0.22 * Math.max(0, 1 - Math.abs(hitAge - 0.115) / 0.045);
        const shine = !reduced && hitAge >= 0 && hitAge < 0.22 ? (1 - hitAge / 0.22) ** 1.6 : 0;
        const tilt =
          !reduced && hitAge >= 0 && hitAge < 0.16
            ? paddleHitOffset[seat] * 0.055 * (1 - hitAge / 0.16) * (seat === 0 ? 1 : -1)
            : 0;
        next[2 + seat] = { ...next[2 + seat], dip, tilt, shine };
      }
      if (next[12] && next[12].opacity !== 0) {
        const tAge = s.time - turtleHitAt;
        const bump = !reduced && tAge >= 0 && tAge < 0.2 ? Math.sin((1 - tAge / 0.2) * Math.PI) * (1 - tAge / 0.2) : 0;
        next[12] = { ...next[12], bump };
      }
      return next;
    },
    [arena, reduced, feel]
  );
  const pose = useMemo(() => ({ build, target: poses }), [build, poses]);
  const { snapshot: s, outcome, state, clock } = useArcadeUiLoop({
    initial,
    input,
    active,
    step: beachFrameStep,
    result: beachResult,
    select: selectBeachBoardHud,
    pose,
  });
  useBeachSounds(state, onTone);
  useEffect(() => {
    input.set({ ...input.value, helper });
    if (!active) {
      points.set({});
      mapping.set({ owners: [null, null], seats: {} });
    }
  }, [active, helper, input, points, mapping]);
  useEffect(() => { if (outcome) onEnd?.({ result: outcome, helped: false, winner: s.winner }); }, [outcome, s.winner, onEnd]);
  useEffect(() => {
    const r = outcome;
    if (r && active && !reported.current) {
      reported.current = true;
      onResult(r, s.winner);
    }
  }, [s, outcome, active, onResult]);
  useEffect(() => {
    if (!active || Platform.OS !== "web") return;
    const down = (e: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "a", "d", "A", "D"].includes(e.key)) return;
      e.preventDefault();
      const seat = ["a", "d", "A", "D"].includes(e.key) ? 1 : 0,
        x: BeachFrame["x"] = [...input.value.x];
      x[seat] = state.value.paddles[seat] + (["ArrowLeft", "a", "A"].includes(e.key) ? -18 : 18);
      input.set({ ...input.value, x });
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [active, input, state]);
  const config = s.config,
    scale = camera.scale,
    wallSize = 18 * scale,
    wallPad = Math.ceil(2 * scale),
    sideHud = camera.x >= 130,
    learnInLetterbox = !sideHud && camera.y >= 54,
    pillMaxWidth = sideHud ? Math.max(120, camera.x - 20) : Math.max(120, camera.width - 16),
    learnMaxWidth = sideHud ? Math.max(96, camera.x - 20) : Math.max(96, camera.width * 0.44),
    scoreEdge = Math.max(4, camera.y + 4 * scale),
    stackLearn = !sideHud && !learnInLetterbox && config.countBy > 1;
  return (
    <GestureDetector gesture={gesture} touchAction="none">
      <Animated.View
        collapsable={false}
        testID="beach-playfield"
        accessibilityLabel="Beach Ball court. Drag your paddle. Two players use opposite ends."
        onLayout={layout}
        style={[{ flex: 1, overflow: "hidden", minHeight: 210, backgroundColor: "#1E5668" }, gestureStyle]}
      >
        <ArenaScene palm={false} world={config.world} camera={camera} />
        {(config.turtle || config.balls === 2
          ? [
              { x: 132, y: config.turtle ? 250 : 300 },
              { x: 228, y: config.turtle ? 350 : 300 },
            ]
          : [{ x: 180, y: 300 }]
        ).map((p, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={{
              position: "absolute",
              left: camera.x + (p.x - 9) * scale,
              top: camera.y + (p.y - 9) * scale,
              width: 18 * scale,
              height: 18 * scale,
              borderRadius: 9 * scale,
              borderWidth: 2 * scale,
              borderColor: "#FFF8DCAA",
              backgroundColor: "#FFF5C826",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View style={{ width: 4 * scale, height: 4 * scale, borderRadius: 2 * scale, backgroundColor: "#FFF8DCCC" }} />
          </View>
        ))}
        {!reduced &&
          [68, 69, 70, 71].map((i) => (
            <ArcadeSprite key={`trail${i}`} poses={poses} index={i} width={7 * scale} height={7 * scale}>
              <View
                testID={`beach-trail-${i - 68}`}
                style={{
                  width: 7 * scale,
                  height: 7 * scale,
                  borderRadius: 3.5 * scale,
                  backgroundColor: "#FFF6D1",
                  borderWidth: Math.max(0.5, 0.8 * scale),
                  borderColor: "#E2A64F88",
                }}
              />
            </ArcadeSprite>
          ))}
        <BeachSprites poses={poses} scale={scale} helper={s.helper} together={s.mode === "together"} reduced={reduced} />
        {[0, 1].map((i) => (
          <ArcadeSprite
            key={`wall${i}`}
            poses={poses}
            index={66 + i}
            width={wallSize}
            height={wallSize}
            padding={{ left: wallPad, right: wallPad, top: wallPad, bottom: wallPad }}
          >
            <View testID={`beach-wall-splash-${i}`} style={{ width: wallSize + wallPad * 2, height: wallSize + wallPad * 2 }}>
              <BeachWallSplash size={wallSize + wallPad * 2} />
            </View>
          </ArcadeSprite>
        ))}
        {[0, 1].map((i) => (
          <ArcadeSprite key={`pop${i}`} poses={poses} index={62 + i} width={65 * scale} height={26 * scale}>
            <View
              testID={`beach-pop-${i}`}
              style={{
                minWidth: 44 * scale,
                paddingHorizontal: 6 * scale,
                paddingVertical: 1 * scale,
                borderRadius: 11 * scale,
                backgroundColor: "#144859DD",
                borderWidth: Math.max(1, 1.2 * scale),
                borderColor: "#4D301E",
                borderTopColor: "#FFF2C2",
                alignSelf: "center",
                alignItems: "center",
              }}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.3}
                style={{
                  color: "#FFF8CE",
                  fontSize: 18 * scale,
                  lineHeight: 22 * scale,
                  fontWeight: "800",
                  textAlign: "center",
                }}
              >
                +{config.countBy}
              </Text>
            </View>
          </ArcadeSprite>
        ))}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            ...(sideHud ? { right: 10, bottom: 10 } : { bottom: scoreEdge, alignSelf: "center" }),
            maxWidth: pillMaxWidth,
          }}
        >
          <BeachPill
            testID="beach-score-pill-0"
            tone="lagoon"
            maxWidth={pillMaxWidth}
            label={`${names[0]}, ${s.points[0] * config.countBy} points`}
          >
            ● {names[0]} · {s.points[0] * config.countBy}/{config.target * config.countBy}
          </BeachPill>
        </View>
        {sideHud ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              right: 10,
              top: 10,
              maxWidth: pillMaxWidth,
              transform: s.mode === "together" ? [{ rotate: "180deg" }] : [],
            }}
          >
            <BeachPill
              testID="beach-score-pill-1"
              tone="coral"
              maxWidth={pillMaxWidth}
              label={`${names[1]}, ${s.points[1] * config.countBy} points`}
            >
              ◆ {names[1]} · {s.points[1] * config.countBy}/{config.target * config.countBy}
            </BeachPill>
          </View>
        ) : (
          <View
            testID="beach-top-hud"
            pointerEvents="none"
            style={{
              position: "absolute",
              top: scoreEdge,
              left: camera.x,
              width: camera.width,
              paddingHorizontal: 8,
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            <View
              style={{
                maxWidth: pillMaxWidth,
                transform: s.mode === "together" ? [{ rotate: "180deg" }] : [],
              }}
            >
              <BeachPill
                testID="beach-score-pill-1"
                tone="coral"
                maxWidth={pillMaxWidth}
                label={`${names[1]}, ${s.points[1] * config.countBy} points`}
              >
                ◆ {names[1]} · {s.points[1] * config.countBy}/{config.target * config.countBy}
              </BeachPill>
            </View>
            {stackLearn && (
              <View
                testID="beach-learn-slot"
                style={{ alignSelf: "flex-start", marginLeft: Math.max(0, 14 * scale - 8) }}
              >
                <BeachPill
                  testID="beach-learn-badge"
                  tone="learn"
                  maxWidth={learnMaxWidth}
                  label={`Count by ${config.countBy}`}
                >
                  Count +{config.countBy}
                </BeachPill>
              </View>
            )}
          </View>
        )}
        {config.countBy > 1 && !stackLearn && (
          <View
            pointerEvents="none"
            style={{ position: "absolute", left: sideHud ? 10 : camera.x + 14 * scale, top: sideHud ? 10 : 8 }}
          >
            <BeachPill
              testID="beach-learn-badge"
              tone="learn"
              maxWidth={learnMaxWidth}
              label={`Count by ${config.countBy}`}
            >
              Count +{config.countBy}
            </BeachPill>
          </View>
        )}
        {s.tip && (
          <View
            pointerEvents="none"
            style={{ position: "absolute", left: camera.x + 16 * scale, top: camera.y + 458 * scale }}
          >
            <View
              style={{
                paddingHorizontal: 10 * scale,
                paddingVertical: 4 * scale,
                borderRadius: 12 * scale,
                backgroundColor: "#144859D9",
                borderWidth: Math.max(1, scale),
                borderColor: "#4D301E",
              }}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.3}
                style={{ color: "#FFF7DC", fontSize: 13 * scale, fontWeight: "700" }}
              >
                ← Drag ● →
              </Text>
            </View>
          </View>
        )}
        {s.level === "endless" && (
          <View style={{ position: "absolute", bottom: 12, left: 10 }}>
            <Button quiet compact disabled={!active} onPress={() => input.set({ ...input.value, finish: true })}>
              Finish
            </Button>
          </View>
        )}
        {debug && (
          <Text style={{ position: "absolute", bottom: 2, left: 4, color: "white", fontSize: 10 }}>
            UI loop · {clock.value.ticks} ticks · rally {state.value.bestRally}
          </Text>
        )}
      </Animated.View>
    </GestureDetector>
  );
}
