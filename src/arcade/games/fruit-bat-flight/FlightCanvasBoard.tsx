import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { GlobalWeatherLayer } from "../../../atmosphere/GlobalWeatherLayer";
import { atmosphereFlightPalette, defaultAtmosphere, type Atmosphere } from "../../../atmosphere/palette";
import { Text } from "../../../components/Text";
import { useReducedMotion } from "../../../components/motion";
import { Button } from "../../../components/ui";
import { GameCanvas } from "../../../gamekit/GameCanvas";
import { clamp, type Draw2D } from "../../../gamekit/draw2d";
import type { ArcadeTone } from "../../audio";
import { FIXED_DT } from "../../clock";
import { UiPlayTarget } from "../../Input";
import { HeartsHud } from "../../LivesHud";
import { drainCommands, enqueueCommand, type Commands } from "../../mailbox";
import type { OutfitId } from "../../progress";
import { flightHud } from "../../publication";
import type { ArcadeResult } from "../../types";
import { useArcadeUiLoop } from "../../uiLoop";
import { flightFrame } from "../scrolling/commands";
import type { ScrollLevel } from "../scrolling/content";
import { flightArt } from "./assets";
import {
  advanceFlightHitstop,
  createFlightFx,
  drawFlightScene,
  emitAwardFx,
  emitCrashFx,
  emitFlapFx,
  reconcileFlightPrev,
  resetFlightCombo,
  resetFlightPostClock,
  snapshotFlightPrev,
  stepFlightFxVisuals,
  stepFlightPostOutcome,
  type FlightSceneOptions,
} from "./canvasDraw";
import { createFlight, flightLearning, flightResult, type FlightInput, type FlightState } from "./engine";
import { FLIGHT_H, FLIGHT_W } from "./hull";
import { flightAward } from "./presentation";

export type FlightCanvasBoardProps = {
  atmosphere?: Atmosphere;
  level: ScrollLevel | "endless";
  seed: number;
  active: boolean;
  helper: boolean;
  outfit: OutfitId;
  onResult: (result: ArcadeResult, helped: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: ArcadeTone;
  onPause?: () => void;
  debug: boolean;
};

const flightPill = {
  backgroundColor: "#FFFDF8",
  borderWidth: 1,
  borderColor: "#C98C56",
  borderRadius: 22,
  paddingHorizontal: 14,
  paddingVertical: 5,
};

/** Backwards-compatible audio dispatcher: uses polyphonic `.play` + 8-step combo chimes when available, or plain spy otherwise. */
export function dispatchFlightTone(
  onTone: ArcadeTone,
  key: string,
  haptic: boolean,
  combo?: number,
  layerKey?: string,
) {
  if (typeof onTone.play === "function") {
    if (layerKey) onTone.play(layerKey, { haptic: false });
    onTone.play(key, combo === undefined ? { haptic } : { combo, haptic });
    return;
  }
  onTone(key, haptic);
}

/** Dev-only UI-frame scheduling budget; never substitutes for native presented-frame acceptance. */
function FlightBudget({ active }: { active: boolean }) {
  const samples = useSharedValue<number[]>([]);
  const last = useSharedValue(0);
  const [stats, setStats] = useState({ fps: 0, p95: 0, max: 0, hitches: 0 });
  const callback = useCallback<Parameters<typeof useFrameCallback>[0]>(
    info => {
      "worklet";
      const gap = info.timeSincePreviousFrame;
      if (!gap || gap <= 0) return;
      const a = [...samples.value.slice(-179), gap];
      samples.set(a);
      if (info.timestamp - last.value < 500) return;
      last.set(info.timestamp);
      const sorted = a.slice().sort((x, y) => x - y);
      runOnJS(setStats)({
        fps: (1000 * a.length) / a.reduce((sum, n) => sum + n, 0),
        p95: sorted[Math.floor(sorted.length * 0.95)],
        max: sorted[sorted.length - 1],
        hitches: a.filter(n => n > 25).length,
      });
    },
    [samples, last],
  );
  const frame = useFrameCallback(callback, false);
  useEffect(() => {
    frame.setActive(active);
    return () => frame.setActive(false);
  }, [frame, active]);
  return (
    <Text
      testID="arcade-budget"
      pointerEvents="none"
      style={{ position: "absolute", top: 110, left: 5, color: "#FFFFFF", backgroundColor: "#14273E", padding: 4, fontSize: 11 }}
    >
      UI {stats.fps.toFixed(1)} fps · p95 {stats.p95.toFixed(1)} / 16.7 ms · max {stats.max.toFixed(1)} · &gt;25 {stats.hitches}
    </Text>
  );
}

export function FlightCanvasBoard(props: FlightCanvasBoardProps) {
  const { level, seed, active, helper, outfit, onResult, onEnd, onTone, debug, atmosphere = defaultAtmosphere } = props;
  const reduced = useReducedMotion();
  const [initial] = useState(() => createFlight(level, seed, helper));
  const [size, setSize] = useState({ width: FLIGHT_W, height: FLIGHT_H });

  // Stable sprite map loaded once by GameCanvas (mango art; falls back cleanly to vector mango on frame 0).
  const sprites = useMemo(() => ({ mango: flightArt.mango() }), []);

  // UI-thread mailbox for 0ms touch-down flap commands.
  const input = useSharedValue<Commands<FlightInput>>({ helper, serial: 0, queue: [] });
  const enabled = useSharedValue(active);
  useEffect(() => {
    runOnUI((value: boolean, playing: boolean) => {
      "worklet";
      enabled.set(playing);
      input.set({ ...input.value, helper: value, queue: playing ? input.value.queue : [] });
    })(helper, active);
  }, [helper, active, input, enabled]);
  const send = useCallback(
    (action: FlightInput) => {
      runOnUI((a: FlightInput) => {
        "worklet";
        if (enabled.value) input.set(enqueueCommand(input.value, a));
      })(action);
    },
    [input, enabled],
  );

  // Single UI-thread FX store (ParticlePool, 50ms hitstop, shake, white flash, combo, 120fps interp snapshots).
  const fx = useSharedValue(createFlightFx(initial, seed));
  const frameTick = useSharedValue(0);

  const playAwardTone = useCallback(
    (mango: boolean, learn: boolean, comboStep: number) => {
      if (mango) {
        dispatchFlightTone(onTone, "flight-fruit", true, comboStep, "flight-fruit");
      } else if (learn) {
        dispatchFlightTone(onTone, "flight-clear", true, comboStep);
      } else {
        dispatchFlightTone(onTone, "flight-clear", false, comboStep);
      }
    },
    [onTone],
  );

  const playBumpTone = useCallback(
    (wrong: boolean) => {
      if (wrong) dispatchFlightTone(onTone, "shell-0", false);
      else dispatchFlightTone(onTone, "flight-bump", true);
    },
    [onTone],
  );

  const step = useCallback(
    (before: FlightState, commands: Commands<FlightInput>, dt: number): FlightState => {
      "worklet";
      const f = fx.value;
      // Visual FX always advance, even while hitstop freezes physics for 50ms.
      stepFlightFxVisuals(f, dt, reduced, before.status === "bumped");
      if (before.status !== "playing") return before;

      const simDt = advanceFlightHitstop(f, dt);
      if (simDt <= 0) return before;

      snapshotFlightPrev(f, before);
      const after = flightFrame(before, commands, simDt);
      reconcileFlightPrev(f, before, after);

      // Flap impulse: wing-gust particles + instant -25° pitch snap reset
      if (before.command !== after.command) {
        for (let i = 0; i < commands.queue.length; i++) {
          const command = commands.queue[i];
          if (command.id <= before.command || command.id > after.command || command.action.type !== "flap") continue;
          emitFlapFx(f, before.y, reduced);
        }
      }

      // Gate clear / mango pickup / Learning World answer: golden burst + rising 8-step pentatonic combo chime
      const cleared = flightAward(before, after);
      if (cleared) {
        const learn = flightLearning(after);
        const comboStep = emitAwardFx(f, cleared.x, cleared.y, cleared.gain, cleared.mango, learn, reduced);
        runOnJS(playAwardTone)(cleared.mango, learn, comboStep);
      }

      // Crash / bump: 50ms hitstop (latch prev history to post-collision state so world never oscillates),
      // damped shake, white flash, feather/leaf burst, bonk audio + heavy Taptic
      const bumped = after.bumps > before.bumps;
      if (after.status === "bumped" || (bumped && after.cue !== "try")) {
        snapshotFlightPrev(f, after);
        emitCrashFx(f, before.y, after.status === "bumped", reduced);
        runOnJS(playBumpTone)(false);
      } else if (bumped) {
        resetFlightCombo(f);
        runOnJS(playBumpTone)(true);
      }

      return after;
    },
    [fx, reduced, playAwardTone, playBumpTone],
  );

  const onFrame = useCallback(() => {
    "worklet";
    resetFlightPostClock(fx.value);
    frameTick.set(frameTick.value + 1);
  }, [fx, frameTick]);

  const { snapshot: s, outcome: result, state, clock } = useArcadeUiLoop({
    initial,
    input,
    step,
    result: flightResult,
    onFrame,
    select: flightHud,
    drain: drainCommands,
    active,
  });

  // Report terminal result after the brief crash tumble / clear celebration beat.
  const doneRef = useRef(false);
  useEffect(() => { if (result) onEnd?.({ result, helped: s.helped }); }, [result, onEnd, s.helped]);
  useEffect(() => {
    if (!result || !active || doneRef.current) return;
    const report = () => {
      doneRef.current = true;
      onResult(result, s.helped);
    };
    if (result.outcome === "stopped") {
      report();
      return;
    }
    const timer = setTimeout(report, result.outcome === "cleared" ? 380 : 320);
    return () => clearTimeout(timer);
  }, [result, active, onResult, s.helped]);

  const canFly = active && s.status === "playing";
  const flapTone = useCallback(() => {
    onTone("flight-flap", true);
  }, [onTone]);
  const flap = useCallback(() => {
    if (canFly) {
      send({ type: "flap" });
      flapTone();
    }
  }, [canFly, send, flapTone]);

  // Web keyboard support (Space / Up / W to flap)
  useEffect(() => {
    if (Platform.OS !== "web" || !canFly) return;
    const handler = (e: KeyboardEvent) => {
      if (["Space", "ArrowUp", "KeyW"].includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) flap();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [canFly, flap]);

  const world = level === "endless" ? "w1" : level.world;
  const learn = world === "learn";
  const storm = level !== "endless" && level.storm;

  // Hoist scene options outside the frame draw callback so ordinary frames allocate zero option literals.
  const sceneOptions = useMemo<FlightSceneOptions>(
    () => ({ atmosphere, world, storm, outfit, reduced, debug }),
    [atmosphere, world, storm, outfit, reduced, debug],
  );

  const draw = useCallback(
    (ctx: Draw2D, w: number, h: number) => {
      "worklet";
      const current = state.value;
      const f = fx.value;
      // Keep crash particles, shake, white flash and tumble animating during the 320ms post-outcome hold.
      if (current.status !== "playing") {
        stepFlightPostOutcome(f, Date.now(), reduced, current.status === "bumped");
      }
      const interp =
        current.status === "playing" && f.hitstop.remaining <= 0
          ? clamp(clock.value.remainder / FIXED_DT, 0, 1)
          : 1;
      drawFlightScene(ctx, w, h, current, f, interp, sceneOptions);
    },
    [state, fx, clock, reduced, sceneOptions],
  );

  const ready = useAnimatedStyle(() => ({ opacity: state.value.waiting && state.value.status === "playing" ? 1 : 0 }));
  const scoreLabel = level === "endless" ? `Score ${s.score}` : `Score ${s.score} of ${level.target}`;

  return (
    <View
      testID="flight-field"
      style={{ flex: 1, overflow: "hidden", backgroundColor: atmosphereFlightPalette(atmosphere).chrome }}
      onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setSize(previous => (previous.width === width && previous.height === height ? previous : { width, height }));
        }
      }}
    >
      <GameCanvas
        testID="flight-canvas"
        width={size.width}
        height={size.height}
        draw={draw}
        frameTick={s.status === "playing" ? frameTick : undefined}
        active={active}
        sprites={sprites}
        style={StyleSheet.absoluteFill}
      />
      <GlobalWeatherLayer atmosphere={atmosphere} width={size.width} height={size.height} active={active} reduced={reduced} tint={false} />
      <UiPlayTarget
        mailbox={input}
        action={{ type: "flap" }}
        onFeedback={flapTone}
        onAccessiblePress={flap}
        testID="flight-touch"
        accessibilityLabel="Flight sky. Tap to flap"
        active={canFly}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="box-none" style={{ position: "absolute", top: 8, left: 8, right: 8, gap: 7, alignItems: "center" }}>
        <View
          pointerEvents="box-none"
          style={{
            alignSelf: "stretch",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: learn ? "center" : "space-between",
            gap: 6,
          }}
        >
          {s.lives && (
            <View pointerEvents="none">
              <HeartsHud lives={s.lives} compact />
            </View>
          )}
          <View pointerEvents="none" accessible accessibilityLabel={scoreLabel} style={flightPill}>
            <Text testID="flight-score" maxFontSizeMultiplier={1.5} style={{ color: "#173D3A", fontSize: 26, fontWeight: "900", fontVariant: ["tabular-nums"] }}>
              {s.score}
              {level !== "endless" && (
                <Text maxFontSizeMultiplier={1.5} style={{ fontSize: 15, color: "#47645D", fontWeight: "800" }}>
                  {" "}/ {level.target}
                </Text>
              )}
            </Text>
          </View>
        </View>
        {learn && s.next && (
          <View pointerEvents="none" style={flightPill}>
            <Text testID="math-fact" maxFontSizeMultiplier={1.5} style={{ color: "#173D3A", fontSize: 23, fontWeight: "900" }}>
              {s.next}
            </Text>
          </View>
        )}
      </View>
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden={!s.waiting}
        importantForAccessibility={s.waiting ? "auto" : "no-hide-descendants"}
        style={[flightPill, { position: "absolute", top: learn ? "62%" : "31%", alignSelf: "center" }, ready]}
      >
        <Text maxFontSizeMultiplier={1.5} style={{ color: "#173D3A", fontSize: 17, fontWeight: "900" }}>
          Tap to fly
        </Text>
      </Animated.View>
      <View pointerEvents="box-none" testID="flight-controls" style={{ position: "absolute", bottom: 8, right: 12, left: 12, alignItems: "flex-end" }}>
        {level === "endless" && (
          <Button compact quiet onPress={() => send({ type: "finish" })}>
            Finish free flight
          </Button>
        )}
      </View>
      {debug && <FlightBudget active={active} />}
    </View>
  );
}

export default FlightCanvasBoard;
