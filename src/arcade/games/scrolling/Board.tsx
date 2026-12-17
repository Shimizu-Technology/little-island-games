import type { Atmosphere } from '../../../atmosphere/palette';
import Constants from 'expo-constants';
import {lagoonMeasurement} from '../lagoon-run/measurement';
import { LagoonFeedback, LandingDust, useRunFeedback, type RunFeedbackVisual } from '../lagoon-run/RunFeedback';
import { runSwipe } from "../lagoon-run/swipe";
import { RunHitFlash } from "../lagoon-run/RunReaction";
import { useLocalSearchParams } from "expo-router";
import { useLagoonUiLoop } from "../lagoon-run/useLagoonUiLoop";
import { useRunMeter, runEventTags } from "../lagoon-run/useRunMeter";
import { fixtureInput } from "../lagoon-run/fixtures";
import { runLevels } from "./content";
import { RunHud, HUD_TEXT_MAX } from '../lagoon-run/Hud';
import { HarborPlanks, HarborEnvironment, RunCamera, SpeedLines } from '../lagoon-run/World';
import { DeckBase, DeckHaze, DeckLight } from '../lagoon-run/Backdrop';
import { RunArena, type LagoonInsets } from '../lagoon-run/Arena';
import { LagoonSkiaScene } from '../lagoon-run/LagoonSkiaScene';
import { Board3D } from '../lagoon-run/three/Board3D';
import { consumeLagoonHitstop, createLagoonFxState, emitLagoonFxEvents, setLagoonPrevState, stepLagoonTerminalFx, stepLagoonVisualFx, syncTrackMetrics, type LagoonFxState } from '../lagoon-run/skiaTrackDraw';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, View } from "react-native";
import Svg, { Path, Rect, Text as SvgText } from "react-native-svg";
import { runOnJS, runOnUI, useAnimatedReaction, useSharedValue, type SharedValue } from "react-native-reanimated";
import { useReducedMotion } from "../../../components/motion";
import { Button } from "../../../components/ui";
import { Text } from "../../../components/Text";
import { UiPlayTarget } from "../../Input";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import type { ArcadeTone } from "../../audio";
import { enqueueCommand, drainCommands } from "../../mailbox";
import { runHud } from "../../publication";
import { samePublication } from "../../poses";
import { ArcadeSprite, type SpritePose } from "../../Sprite";
import type { ArcadeResult, WorldId } from "../../types";
import type { OutfitId } from "../../progress";
import { FlightCanvasBoard } from "../fruit-bat-flight/FlightCanvasBoard";
import { createRun, runLearning, runResult, type RunInput, type RunState } from "../lagoon-run/engine";
import { isCanoe } from "../lagoon-run/geometry";
import { Deck, Canoe, PowerRing, RunTeachingCue, KiteRig } from "../lagoon-run/Art";
import { BakedHazard, BakedPower, BakedShell } from "../lagoon-run/Baked";
import { DepthSprite } from "../lagoon-run/DepthSprite";

import { hazardBox } from "../lagoon-run/course";
import { equation, type ScrollGame, type ScrollLevel } from "./content";
import { NEAR_START, CANOE_START, INCLINE_START, INCLINE_STRIDE, POWER_AURA } from "./render";

import { runFrame, type Commands } from "./commands";
export type BoardProps = { atmosphere?: Atmosphere; level: ScrollLevel | "endless"; seed: number; active: boolean; helper: boolean; outfit: OutfitId; onResult: (result: ArcadeResult, helped: boolean) => void; onTone: ArcadeTone; onPause?: () => void; debug: boolean; overlayTop?: number; overlayInsets?: LagoonInsets };
const W = 390, H = 660;
const Portal = memo(function Portal({ value, index }: { value: number; index: number }) { return <Svg width={64} height={64} viewBox="0 0 64 64"><Rect x={3} y={3} width={58} height={58} rx={16} fill={["#F6C76D", "#A9E7E1", "#DEB1EF"][index]} stroke="#374565" strokeWidth={3}/><SvgText x={32} y={45} textAnchor="middle" fill="#27364E" fontWeight="900" fontSize={36}>{value}</SvgText></Svg>; });
const Particle = memo(function Particle() { return <Svg width={12} height={12}><Path d="M6 0L8 4L12 6L8 8L6 12L4 8L0 6L4 4Z" fill="#FFE294"/></Svg>; });
function useKeyboard(active: boolean, action: (key: string) => void) {
  useEffect(() => { if (Platform.OS !== "web" || !active) return; const handler = (e: KeyboardEvent) => { if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyA", "KeyD", "KeyW", "KeyS"].includes(e.code)) { e.preventDefault(); if (!e.repeat) action(e.code); } }; window.addEventListener("keydown", handler); return () => window.removeEventListener("keydown", handler); }, [active, action]);
}
function Control<I>({ label, glyph, mailbox, action, onPress, feedback, disabled = false, overlay = false }: { overlay?: boolean; label: string; glyph: string; mailbox: SharedValue<Commands<I>>; action: I; onPress: () => void; feedback: () => void; disabled?: boolean }) {
  return <UiPlayTarget mailbox={mailbox} action={action} active={!disabled} onFeedback={feedback} onAccessiblePress={onPress} accessibilityLabel={label} style={{ minWidth: overlay ? 44 : 58, minHeight: overlay ? 44 : 52, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: overlay ? "#FFF2CC99" : "#FFF2CC", borderWidth: overlay ? 1 : 2, borderBottomWidth: overlay ? 2 : 5, borderColor: "#725B66" }}><Text maxFontSizeMultiplier={overlay ? HUD_TEXT_MAX : undefined} style={{ fontSize: overlay ? 21 : 25, fontWeight: "900", color: "#34354D" }}>{glyph}</Text></UiPlayTarget>;
}
function useMailbox<I>(helper: boolean, active: boolean) {
  const input = useSharedValue<Commands<I>>({ helper, serial: 0, queue: [] }), enabled = useSharedValue(active);
  useEffect(() => { runOnUI((value: boolean, playing: boolean) => { "worklet"; enabled.set(playing); input.set({ ...input.value, helper: value, queue: playing ? input.value.queue : [] }); })(helper, active); }, [helper, active, input, enabled]);
  const send = useCallback((action: I) => { runOnUI((a: I) => { "worklet"; if (enabled.value) input.set(enqueueCommand(input.value, a)); })(action); }, [input, enabled]);
  return { input, send };
}
type OutcomeHud = ReturnType<typeof runHud>;
function useOutcome(s: Pick<OutcomeHud, "helped"> & Partial<Pick<OutcomeHud, "event" | "cue">>, result: ArcadeResult | null, props: BoardProps) {
  const done = useRef(false), last = useRef(0), { active, onResult, onTone } = props;
  useEffect(() => {
    if (s.event !== undefined && s.cue !== undefined && s.event !== last.current) { last.current = s.event; if (["fruit", "answer"].includes(s.cue)) onTone("clear", true); else if (s.cue === "try") onTone("shell-0", false); }
  }, [s.event, s.cue, onTone]);
  useEffect(() => {
    if (!result || !active || done.current) return;
    const report = () => { done.current = true; onResult(result, s.helped); };
    if (result.outcome === "stopped") { report(); return; }
    const timer = setTimeout(report, result.outcome === "cleared" ? 380 : 320); return () => clearTimeout(timer);
  }, [result, active, onResult, s.helped]);
}
export function FlightBoard(props: BoardProps) {
  return <FlightCanvasBoard {...props} />;
}
type RunRowSpec=ReturnType<typeof runHud>["spec"][number];
const RunRow=memo(function RunRow({poses,row,i,learn,reduced,front=false}:{poses:SharedValue<SpritePose[]>;row:RunRowSpec;i:number;learn:boolean;reduced:boolean;front?:boolean}) {
  const actor=(kind:RunRowSpec["kind"],index:number,canoe:number)=>{const box=isCanoe(kind)?{width:390,height:660}:hazardBox(kind);return <DepthSprite front={front} poses={poses} index={index} rotate={kind!=="coconut"} width={box.width} height={box.height}>{isCanoe(kind)?<Canoe poses={poses} index={CANOE_START+canoe*4} moving={kind==="moving-canoe"} reduced={reduced}/>:<BakedHazard kind={kind} width={box.width} height={box.height} poses={poses} index={index}/>}</DepthSprite>;};
  return <>{actor(row.kind,1+i*2,i*3)}{actor(row.secondKind,2+i*2,i*3+1)}{actor(row.kind,75+i,i*3+2)}<DepthSprite front={front} poses={poses} index={167+i} width={44} height={44}><BakedPower kind={row.power} size={44}/></DepthSprite>{[0, 1, 2].map(c => <DepthSprite key={c} front={front} poses={poses} index={11 + i * 3 + c} width={30} height={30}><BakedShell size={30}/></DepthSprite>)}{learn && !front && row.choices.map((n, c) => <DepthSprite key={`a${c}`} poses={poses} index={60 + i * 3 + c} width={64} height={64}><Portal value={n} index={c}/></DepthSprite>)}</>;
},(a,b)=>a.poses===b.poses && a.i===b.i && a.learn===b.learn && a.reduced===b.reduced && a.front===b.front && samePublication(a.row,b.row));
/** Effects never depend on the course, so a spawn or crossing cannot re-render them. */
const RunEffects = memo(function RunEffects({ poses }: { poses: SharedValue<SpritePose[]> }) {
  return <>
    <LandingDust poses={poses}/>
    {Array.from({ length: 6 }, (_, i) => <ArcadeSprite key={`splash${i}`} poses={poses} index={26 + i} width={12} height={12}><Svg width={12} height={12}><Path d="M6 0Q-3 9 6 12Q15 9 6 0Z" fill="#9BE9E8" stroke="#287984" strokeWidth={1}/></Svg></ArcadeSprite>)}
    {Array.from({ length: 6 }, (_, i) => <ArcadeSprite key={`near${i}`} poses={poses} index={NEAR_START + i} width={12} height={12}><Particle/></ArcadeSprite>)}
    <ArcadeSprite poses={poses} index={56} width={64} height={30}><View style={{ width: 64, height: 30, borderRadius: 15, backgroundColor: "#FFF2CF", borderWidth: 2, borderColor: "#B76A20", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#5B4844", fontSize: 18, lineHeight: 22, fontWeight: "900" }}>+10</Text></View></ArcadeSprite>
  </>;
});
const RunnerPowers=memo(function RunnerPowers({poses}:{poses:SharedValue<SpritePose[]>}) {
  return <><ArcadeSprite poses={poses} index={POWER_AURA + 2} width={104} height={132}>
    <Svg width={104} height={132} accessible={false}>
      <Path d="M25 121Q2 111 9 82M79 121Q102 111 95 82M19 55Q10 75 15 91M85 55Q94 75 89 91" fill="none" stroke="#F5C249" strokeWidth={3} strokeLinecap="round"/>
      <Path d="M7 121L2 128M97 121l5 7M19 120l-3 9M85 120l3 9" stroke="#FFFDF8" strokeWidth={3} strokeLinecap="round"/>
    </Svg>
  </ArcadeSprite><ArcadeSprite poses={poses} index={POWER_AURA} width={112} height={154}><Svg width={112} height={154}><Path d="M20 127Q-12 72 17 29M95 127Q125 72 96 29" fill="none" stroke="#B1FFF2" strokeWidth={4} strokeDasharray="8 7"/><Path d="M6 72L17 66M101 66L110 72M12 105L22 99M91 99L103 105" stroke="#FFE49A" strokeWidth={3}/></Svg></ArcadeSprite><ArcadeSprite poses={poses} index={POWER_AURA+1} width={86} height={28}><Svg width={86} height={28}><Path d="M10 22Q24 7 37 20M49 20Q62 7 78 22" stroke="#FFF5A3" strokeWidth={7} fill="none"/><Path d="M8 5L13 12M77 5L72 12" stroke="#FFF5A3" strokeWidth={3}/></Svg></ArcadeSprite><ArcadeSprite poses={poses} index={172} width={72} height={110}><KiteRig/></ArcadeSprite><ArcadeSprite poses={poses} index={173} width={96} height={142}><Svg width={96} height={142}><Path d="M48 3C109 3 109 139 48 139C-13 139-13 3 48 3Z" fill="#AEE1BA" fillOpacity={.18} stroke="#E9FFD3" strokeWidth={3}/></Svg></ArcadeSprite></>;
});
const LAYER={position:"absolute" as const,left:0,top:0,width:W,height:H};
/**
 * Layer containers are never collapsed: flattening would merge every zIndex into one sibling list
 * and draw actors over the runner.
 * Fixed native draw order: scene, decks, actors behind the runner, effects, runner, actors in
 * front of the runner. Nothing reorders past the runner (see DepthSprite); a passing row hands
 * off between its pre-mounted twins by opacity only.
 */
export const RunLayer = memo(function RunLayer({ poses, spec, learn, world, runner, feedback }: { poses: SharedValue<SpritePose[]>; spec: RunRowSpec[]; learn: boolean; world: WorldId; runner?: React.ReactNode; feedback?: RunFeedbackVisual }) {
  const reduced = feedback?.reduced ?? false;
  return <RunCamera poses={poses} impact={feedback?.impact} reduced={reduced}><View testID="run-art" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", width: W, height: H }}><DeckBase world={world}/><HarborPlanks poses={poses} world={world}/><DeckHaze world={world}/><DeckLight world={world}/><HarborEnvironment poses={poses} world={world}/><ArcadeSprite poses={poses} index={50} width={70} height={14}><Svg width={70} height={14}><Path d="M2 7Q35-5 68 7Q35 20 2 7Z" fill="#173F67" opacity={.48}/></Svg></ArcadeSprite>
    <View collapsable={false} style={LAYER}>{spec.map((row,i)=><React.Fragment key={i}><Deck poses={poses} index={147+i*4} surface={row.surface}/>{row.surface==="ramp"&&<Deck poses={poses} index={INCLINE_START+i*INCLINE_STRIDE} surface={row.surface} incline/>}</React.Fragment>)}</View>
    <View collapsable={false} testID="run-behind" style={LAYER}>{spec.map((row,i)=><RunRow key={i} row={row} i={i} poses={poses} learn={learn} reduced={reduced}/>)}</View>
    <RunEffects poses={poses}/>
    <View collapsable={false} style={LAYER}>{runner}<RunnerPowers poses={poses}/>{feedback && <LagoonFeedback {...feedback}/>}</View>
    <View collapsable={false} testID="run-front" style={LAYER}>{spec.map((row,i)=><RunRow key={i} row={row} i={i} poses={poses} learn={learn} reduced={reduced} front/>)}</View>
    <SpeedLines poses={poses}/></View></RunCamera>;
});
function selectRun(s: RunState) { "worklet"; return {helped:s.status !== "playing" && s.helped}; }
function useRunSnapshot<T>(state:SharedValue<RunState>, select:(s:RunState)=>T) {
  const [snapshot,setSnapshot]=useState(()=>select(state.value));
  useAnimatedReaction(()=>select(state.value),(next,previous)=>{if(!samePublication(next,previous))runOnJS(setSnapshot)(next);},[state,select]);
  return snapshot;
}
const RunScene=memo(function RunScene({state,renderAlpha,fx,frameTick,world,atmosphere,outfit,reduced,active}:{state:SharedValue<RunState>;renderAlpha:SharedValue<number>;fx:SharedValue<LagoonFxState>;frameTick:SharedValue<number>;world:WorldId;atmosphere?:Atmosphere;outfit:OutfitId;reduced:boolean;active:boolean}) {
  return <LagoonSkiaScene state={state} renderAlpha={renderAlpha} fx={fx} frameTick={frameTick} world={world} atmosphere={atmosphere} outfit={outfit} reduced={reduced} active={active}/>;
});
function displayRun(s:RunState) {"worklet";const h=runHud(s);return {level:h.level,passed:h.passed,score:h.score,lives:h.lives,powers:h.powers,next:h.next,shellNotes:runLearning(s)?0:s.shells};}
/**
 * Top chrome in one column under the shared header's measured height (P2-2): the slim HUD, then the
 * learning equation, then power rings and the teaching cue. Each sits below the content before it,
 * so nothing is placed by a fixed offset that larger text could overrun. The cue subscribes to
 * nothing: it reads the UI-thread state directly.
 */
export function RunTopChrome({state,learn,poses,top,insets}:{state:SharedValue<RunState>;learn:boolean;poses?:SharedValue<SpritePose[]>;top:number;insets?:LagoonInsets}) {
  const s=useRunSnapshot(state,displayRun);
  return <View pointerEvents="none" testID="run-top" style={{position:"absolute",left:10+(insets?.left??0),right:10+(insets?.right??0),top:top+4,gap:6}}>
    <RunHud s={s} learning={learn}/>
    {learn&&s.next?<View style={{alignSelf:"center",padding:8,borderRadius:14,backgroundColor:"#192B49"}}><Text testID="math-fact" maxFontSizeMultiplier={HUD_TEXT_MAX} style={{color:"#FFF4D3",fontSize:28,fontWeight:"900"}}>{equation(s.next)}</Text></View>:null}
    <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"flex-start"}}><View style={{flexDirection:"row",gap:4}}>{(["magnet","kite","sandals","shield"] as const).filter(k=>s.powers[k]>0).map(k=><PowerRing key={k} kind={k} remaining={s.powers[k]} state={state}/>)}</View><RunTeachingCue state={state} poses={poses}/></View>
  </View>;
}
/** Arrow buttons are an option, not the default look (LG-S3). The choice lasts for this app
 * session only, like teaching memory: no save field. VoiceOver users get them by default. */
let runArrowsChoice: boolean | null = null;
function useRunArrows(): [boolean, (v: boolean) => void] {
  const [screenReader, setScreenReader] = useState(false), [choice, setChoice] = useState(runArrowsChoice);
  useEffect(() => { let live = true; AccessibilityInfo.isScreenReaderEnabled().then(v => { if (live) setScreenReader(v); }).catch(() => {}); const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader); return () => { live = false; sub.remove(); }; }, []);
  const set = useCallback((v: boolean) => { runArrowsChoice = v; setChoice(v); }, []);
  return [choice ?? screenReader, set];
}
const TOGGLE_SLOP=8, BUTTON_SLOP=4;
function ArrowToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return <Pressable accessibilityRole="switch" accessibilityState={{ checked: shown }} accessibilityLabel="Arrow buttons" onPress={onToggle} hitSlop={TOGGLE_SLOP} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: shown ? "#FFF2CCDD" : "#10303ECC", borderWidth: 1, borderColor: "#FFF2CC" }}><Text maxFontSizeMultiplier={1} style={{ fontSize: 18, fontWeight: "900", color: shown ? "#34354D" : "#FFF2CC" }}>✥</Text></Pressable>;
}
/**
 * Bottom chrome (P2-1). Finish and the arrow switch share one flex row, at opposite ends, with at
 * least a gap wider than both touch slops, so their hit areas can never overlap at any text size (a
 * long Finish wraps above the switch). The arrow pad has its own row, PAD_GAP below. Nothing here is absolutely placed. Their
 * labels stop growing at the HUD cap so the largest text never covers the runner.
 */
export const OPTION_GAP = TOGGLE_SLOP + BUTTON_SLOP + 2, PAD_GAP = 24;
export function RunControls({ arrows, onToggle, pad, finish, insets }: { arrows: boolean; onToggle: () => void; pad: React.ReactNode; finish?: React.ReactNode; insets?: LagoonInsets }) {
  return <View pointerEvents="box-none" testID="run-chrome-bottom" style={{ position: "absolute", left: 12 + (insets?.left ?? 0), right: 12 + (insets?.right ?? 0), bottom: 10 + (insets?.bottom ?? 0), gap: PAD_GAP }}>
    <View pointerEvents="box-none" testID="run-option-row" style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: OPTION_GAP }}>{finish ?? <View/>}<ArrowToggle shown={arrows} onToggle={onToggle}/></View>
    {arrows && <View pointerEvents="box-none" style={{ flexDirection: "row", justifyContent: "center", gap: 10 }}>{pad}</View>}
  </View>;
}
// Runtime-only teaching memory is deliberately outside saves; reload starts a new app session.
let learnedRunMoves = 0;
function rememberRunMoves(moves: number) { learnedRunMoves |= moves; }
export function RunBoard(props: BoardProps) {
  return <Board3D level={props.level} seed={props.seed} active={props.active} helper={props.helper} outfit={props.outfit} onResult={props.onResult} onTone={props.onTone} atmosphere={props.atmosphere} overlayTop={props.overlayTop} overlayInsets={props.overlayInsets}/>;
}
/** The 2D Skia runner, kept for its dev measurement replays until the 3D run is accepted. */
export function LegacyRunBoard(props: BoardProps) {
  const params = useLocalSearchParams<{replay?:string;witness?:string;quietHud?:string;level?:string}>(), replay = props.debug && params.replay === "1" && lagoonMeasurement(Constants.expoConfig,props.debug);
  const witness=replay && /^\d+$/.test(params.witness??'')?Math.min(10000,Number(params.witness)):0;
    // Look witnesses may replay another authored level (dev measurement build only); meter receipts use W1-8.
  const replayLevel=replay?runLevels.find(l=>l.id===params.level)??runLevels[7]:runLevels[7];
  return <RunRound key={`${replay?"replay":"play"}-${witness}-${replayLevel.id}`} {...props} replay={replay} witness={witness} replayLevel={replayLevel} quietHud={replay && params.quietHud==="1"}/>;
}
function RunRound(props:BoardProps & {replay:boolean;witness:number;quietHud:boolean;replayLevel:typeof runLevels[number]}) {
  const { helper, onTone, debug, replay, witness, quietHud, replayLevel } = props, reduced = useReducedMotion();
  // Mount and decode the complete scene during a short ready beat, before time advances.
  const [ready,setReady]=useState(false);
  useEffect(()=>{const timer=setTimeout(()=>setReady(true),120);return()=>clearTimeout(timer);},[]);
  const active=props.active && ready;
  const level = replay ? replayLevel : props.level, seed = replay ? 771 : props.seed;
  const [initial] = useState(() => ({...createRun(level, seed, replay?false:helper),learned:replay?0:learnedRunMoves}));
  const tick = useSharedValue(0), tags = useSharedValue<string[]>([]);
  const frameTick = useSharedValue(0), renderAlpha = useSharedValue(1);
  const arenaSize = useSharedValue({ w: 390, h: 660 });
  const fx = useSharedValue<LagoonFxState>(createLagoonFxState(seed));
  const { observe, visual } = useRunFeedback(reduced, active, onTone);
  const measure = useMemo(() => ({ enabled: debug, tick, tags, events: runEventTags }), [debug, tick, tags]);
  const step = useCallback((before: RunState, i: Commands<RunInput>, dt: number) => {
    "worklet";
    if (replay && witness && Math.round(before.time * 60) >= witness) {
      setLagoonPrevState(fx.value, before);
      return before;
    }
    const metrics = syncTrackMetrics(fx.value.metrics, arenaSize.value.w, arenaSize.value.h);
    const simDt = consumeLagoonHitstop(fx.value, dt);
    if (simDt <= 0) {
      setLagoonPrevState(fx.value, before);
      return before;
    }
    const start = replay && runResult(before) ? createRun(replayLevel, 771, false) : before;
    const after = replay
      ? runFrame(start, { ...i, helper: false, queue: [{ id: start.command + 1, action: fixtureInput(start) }] }, simDt)
      : runFrame(start, i, simDt);
    emitLagoonFxEvents(fx.value, start, after, metrics, reduced);
    setLagoonPrevState(fx.value, fx.value.hitstop.remaining > 0 || start !== before ? after : start);
    observe(start, after);
    if (!replay && start.learned !== after.learned) runOnJS(rememberRunMoves)(after.learned);
    return after;
  }, [replay, witness, replayLevel, observe, fx, arenaSize, reduced]);
  const onFrame = useCallback((next: RunState, alpha: number, frameDt: number) => {
    "worklet";
    const metrics = syncTrackMetrics(fx.value.metrics, arenaSize.value.w, arenaSize.value.h);
    stepLagoonVisualFx(fx.value, next, frameDt, metrics, reduced);
    renderAlpha.set(alpha);
    frameTick.set(frameTick.value + 1);
  }, [fx, arenaSize, reduced, renderAlpha, frameTick]);
  const onTerminalFrame = useCallback((terminalState: RunState, frameDt: number) => {
    "worklet";
    setLagoonPrevState(fx.value, terminalState);
    renderAlpha.set(1);
    const keepGoing = stepLagoonTerminalFx(fx.value, terminalState, frameDt, reduced);
    frameTick.set(frameTick.value + 1);
    return keepGoing;
  }, [fx, renderAlpha, frameTick, reduced]);
  const resultFn = useCallback((s:RunState)=>{ "worklet"; return replay ? null : runResult(s); },[replay]);
  const { input, send } = useMailbox<RunInput>(helper, active);
  const { snapshot: s, outcome: result, state } = useLagoonUiLoop({ initial, input, step, onFrame, onTerminalFrame, result: resultFn, select: selectRun, drain: drainCommands, active, measure });
  useEffect(() => {
    runOnUI(() => {
      "worklet";
      setLagoonPrevState(fx.value, state.value);
      renderAlpha.set(1);
    })();
  }, [active, fx, state, renderAlpha]);
  const meterLabel=useRunMeter(lagoonMeasurement(Constants.expoConfig,debug), active, state,tick,tags,replay,seed);
  useOutcome(s, result, props);
  const onArenaSize = useCallback((w: number, h: number) => {
    runOnUI((width: number, height: number) => {
      "worklet";
      arenaSize.set({ w: width, h: height });
    })(w, h);
  }, [arenaSize]);
  const actionTone=useCallback((_a?:RunInput)=>{},[]); // Accepted actions emit from the fixed-step event observer.
  const action = useCallback((a:RunInput)=>{if(active)send(a);},[active,send]);
  useKeyboard(active, useCallback(key => action({ type: ["ArrowLeft", "KeyA"].includes(key) ? "left" : ["ArrowRight", "KeyD"].includes(key) ? "right" : ["ArrowDown", "KeyS"].includes(key) ? "duck" : "jump" }), [action]));
  const origin=useSharedValue({x:0,y:0});
  const swipe=useMemo(()=>runSwipe(input,origin).enabled(active),[input,origin,active]);
  const learn = level !== "endless" && level.world === "learn";
  const [arrows,setArrows]=useRunArrows();
  const toggleArrows=useCallback(()=>setArrows(!arrows),[arrows,setArrows]);
  const world = level === "endless" ? "w3" : level.world;
  const pad = <><Control overlay disabled={!active} label="Move left" glyph="←" mailbox={input} action={{ type: "left" }} feedback={() => actionTone({ type: "left" })} onPress={() => action({ type: "left" })}/><Control overlay disabled={!active} label="Jump" glyph="↑" mailbox={input} action={{ type: "jump" }} feedback={() => actionTone({ type: "jump" })} onPress={() => action({ type: "jump" })}/><Control overlay disabled={!active} label="Roll or drop" glyph="↓" mailbox={input} action={{ type: "duck" }} feedback={() => actionTone({ type: "duck" })} onPress={() => action({ type: "duck" })}/><Control overlay disabled={!active} label="Move right" glyph="→" mailbox={input} action={{ type: "right" }} feedback={() => actionTone({ type: "right" })} onPress={() => action({ type: "right" })}/></>;
  const controls = <RunControls insets={props.overlayInsets} arrows={arrows} onToggle={toggleArrows} pad={pad} finish={level === "endless" ? <Button compact quiet maxFontSizeMultiplier={HUD_TEXT_MAX} onPress={() => send({ type: "finish" })}>Finish free run</Button> : undefined}/>;
  return <RunArena canvas onArenaSize={onArenaSize} active={active} world={world} controls={controls} overlay={<RunHitFlash impact={visual.impact} reduced={reduced}/>} hud={quietHud?null:<RunTopChrome state={state} learn={learn} top={props.overlayTop ?? 0} insets={props.overlayInsets}/>}><RunScene state={state} renderAlpha={renderAlpha} fx={fx} frameTick={frameTick} world={world} atmosphere={props.atmosphere} outfit={props.outfit} reduced={reduced} active={active}/><GestureDetector gesture={swipe} touchAction="none"><Animated.View collapsable={false} testID="run-touch" accessible accessibilityRole="button" accessibilityLabel="Lagoon track. Swipe to steer, up to jump, down to duck" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, ...(Platform.OS === "web" ? { touchAction: "none" as const } : {}) }}/></GestureDetector>{debug && <Text testID="lagoon-meter" pointerEvents="none" style={{position:"absolute",top:150,left:5,color:"white",backgroundColor:"#14273E",fontSize:11}}>{witness?`${replayLevel.id.toUpperCase()} / 771 / frozen tick ${witness} | `:""}{meterLabel}</Text>}</RunArena>;
}
export function ScrollBoard({ game, ...props }: BoardProps & { game: ScrollGame }) { return game === "fruit-bat-flight" ? <FlightBoard {...props}/> : <RunBoard {...props}/>; }
