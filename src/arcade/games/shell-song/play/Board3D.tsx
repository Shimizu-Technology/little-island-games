import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { announce, useScreenReader } from '../../../../components/screenReader';
import { Text } from '../../../../components/Text';
import { useActiveIslanderLook } from '../../../../islander/active';
import { useNunitoLoaded } from '../../../../ui/fonts';
import type { ArcadeTone } from '../../../audio';
import { FirstFrameWait } from '../../../kit3d/firstFrame';
import type { ArcadeBoardProps, ArcadeFixedResult } from '../../../plays';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import { song3DLevel, song3DRules } from '../song/levels3d';
import { provedSong, songScoredSeed } from '../song/proved';
import { Stage3D } from '../scene/Stage3D';
import { songDotStyles } from './dots';
import type { Song3DStageFrame } from '../scene/shore';
import { song3DButtonRects, song3DDotRects, song3DHudRect, song3DMeasured, SONG3D_HUD_LINE } from './band';
import { SONG3D_MEASURED_TEXTS, Song3DButtons, Song3DMeasurer, Song3DReaderShells, song3DLabelFont } from './Buttons';
import { SONG3D_NO_FINGERS, song3DGesture, song3DGestureCancelAll, type Song3DFingers, type Song3DRawTouch } from './gesture';
import { handleSong3DKey, Song3DKeyPresses } from './keys';
import { SONG3D_BUTTON_LABELS, SONG3D_TEXT_CAP, song3DLayout, song3DLineWidth, type Song3DButton, type Song3DMeasureLine } from './layout';
import { Song3DFrameClock, type Song3DShownFrames } from './meter';
import { realClock, Song3DRun, type Song3DClock, type Song3DHud } from './run';
import { Song3DSurface } from './Surface';
import type { Song3DInput } from '../song/engine';
import { WordPictureCards } from './WordPictureCards';
import { song3DWordRound } from './wordPictures';

export type Song3DBoardProps = {
  readonly level: ArcadeLevel | 'endless';
  /** Round entropy: a world level plays one of its eight proved seeds; Free Play keeps it. */
  readonly seed: number;
  readonly helper: boolean;
  readonly active: boolean;
  /** Mina's star outfit. */
  readonly outfit: OutfitId;
  readonly atmosphere?: Atmosphere;
  readonly onResult: (result: ArcadeResult, helped?: boolean) => void;
  readonly onEnd?: (fixed: ArcadeFixedResult) => void;
  readonly onTone: ArcadeTone;
  readonly onSay?: ArcadeBoardProps['onSay'];
  /** The arena, inside the safe areas: the GL view fills it, under the 48 pt "controls" bar too. */
  readonly width: number;
  readonly height: number;
  /** A listen-only dare is chosen: the idle glow stays off. */
  readonly listenOnly?: boolean;
  /** Opens the Pause sheet, as the header's Pause button does: the web's P key. */
  readonly onPause?: () => void;
  /**
   * Feeds the frame meter (Little Island Dev only, `showSong3DFrameMeter`). Family builds only read the iOS
   * presentation count at opening, until the shore is shown.
   */
  readonly measureFrames?: boolean;
  /** The round's clock; tests pass a fake one. */
  readonly clock?: Song3DClock;
};

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 } as const;
const MISSING_SHORE_CONTEXT_MS = 2000;
const FIRST_SHORE_DEADLINE_MS = 10000;
/** On Resume with a screen reader on, wait past ArcadeScreen's focus-to-Pause call before announcing (spec:927). */
export const SONG3D_RESUME_LEAD_MS = 300;
const at = (r: { x: number; y: number; width: number; height: number }): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });
const LABEL_OF = (b: Song3DButton) => SONG3D_BUTTON_LABELS[b];

/**
 * The 3D Shell Song board for Worlds 1–6, Sound a Word and Free Play (spec: "Screen layout", "Playback", "The child's
 * turn", "A slip", "Replay and \"In parts\"", "Sound, light and access", "Timing on the device", "Pausing, leaving and
 * turning"). It joins SS1.04's engine (through `run.ts`), SS1.06's layout and touch math, SS1.11's shore and SS1.01's
 * held notes.
 *
 * - The arena is the window less its safe areas. The shared screen's 48 pt "controls" bar holds Back and Pause; its open
 *   middle holds the song dots, and the HUD line where it is at least 360 pt wide. Below it, on upright phones, the
 *   28 pt HUD band; then the scene, the shells and the controls band.
 * - The GL view is opaque and fills the whole arena. Touch never reaches it: one gesture surface over the shell field
 *   hit-tests the layout's rectangles. With a screen reader on, that surface is unmounted and each shell is a button.
 * - The board's text (HUD line and labels) grows with the system text size up to 1.3×, and every label is measured for
 *   real, so the layout sizes the band to the drawn words.
 * - A turn of the screen, or a new window size, redraws the layout and sends the engine its turn rule. Pause and the
 *   background freeze the round where it is.
 *
 * Loaded lazily through `Round3D.tsx` -> `RoundBoard.tsx` when `SONG_3D` enables a world.
 */
export function Song3DBoard({ level, seed, helper, active, outfit, atmosphere, onResult, onEnd, onTone, onSay, width, height, listenOnly = false, onPause, measureFrames = false, clock = realClock }: Song3DBoardProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const { fontScale } = useWindowDimensions();
  const look = useActiveIslanderLook();
  const [islanderLook] = useState(look);
  const [run] = useState(() => {
    const l = level === 'endless' ? 'endless' : song3DLevel(level.id);
    const rules = song3DRules(l);
    const served = l === 'endless' ? songScoredSeed('endless', seed) : songScoredSeed({ seeds: provedSong.levels[l.id] ?? [] }, seed);
    if (rules.mode === 'word') {
      return Song3DRun.fromEngine(song3DWordRound(rules.word, served, { helper, screenReader: reader }), onTone, {}, clock);
    }
    return new Song3DRun(rules, served, { helper, listenOnly }, onTone, {}, clock);
  });
  const [hud, setHud] = useState<Song3DHud>(() => run.hud());
  const rules = run.engine.round.rules;
  const shells = rules.shells;
  const word = rules.mode === 'word' ? rules.word : undefined;
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize(previous => previous?.width === width && previous.height === height ? previous : { width, height });
  }, []);
  const arenaWidth = size?.width ?? width, arenaHeight = size?.height ?? height;

  // Choose the font once per round so a late font load cannot move the shells during playback.
  const nunito = useNunitoLoaded();
  const [roundNunito] = useState(nunito);
  const font = song3DLabelFont(roundNunito);
  const fontKey = roundNunito ? 'nunito' : 'system';
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const onMeasure = useCallback((text: string, w: number) => setMeasured(m => m[text] === w ? m : { ...m, [text]: w }), []);
  const measuredLayout = size !== null && SONG3D_MEASURED_TEXTS.every(text => measured[text] !== undefined);
  const [firstDrawn, setFirstDrawn] = useState(false);
  const hasContext = useRef(false);
  const onFirstDraw = useCallback(() => setFirstDrawn(true), []);
  const ready = measuredLayout && firstDrawn;
  useEffect(() => {
    if (!measuredLayout || firstDrawn) return;
    // Give an existing context time to present. Only a missing context uses the short fallback.
    const missing = clock.later(() => { if (!hasContext.current) onFirstDraw(); }, MISSING_SHORE_CONTEXT_MS);
    const deadline = clock.later(onFirstDraw, FIRST_SHORE_DEADLINE_MS);
    return () => { clock.cancel(missing); clock.cancel(deadline); };
  }, [clock, firstDrawn, measuredLayout, onFirstDraw]);

  // The round tells the shared screen its result once, as it is fixed, and once more when the card may open.
  // Screen-reader announcements run only while a screen reader is active.
  useLayoutEffect(() => {
    run.configure(onTone, {
      onHud: setHud,
      onEnd: fixed => onEnd?.(fixed),
      onResult: fixed => onResult(fixed.result, fixed.helped),
      onAnnounce: reader ? announce : undefined,
    }, onSay);
  }, [run, onTone, onSay, onEnd, onResult, reader]);
  useEffect(() => () => run.dispose(), [run]);
  // Helper is switched on the Pause sheet, before the round resumes, so this runs before `active` below.
  useEffect(() => { run.apply({ type: 'helper', on: helper }); }, [run, helper]);
  // On Resume with a screen reader on, wait SONG3D_RESUME_LEAD_MS so ArcadeScreen sends focus to Pause before the
  // next announcement fires (spec:927), and the 1.8 s rest starts cleanly after that announcement.
  const readerNow = useRef(reader);
  useLayoutEffect(() => { readerNow.current = reader; }, [reader]);
  const wasInactive = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (!active) {
      wasInactive.current = true;
      run.setActive(false);
      return;
    }
    if (!wasInactive.current || !readerNow.current) {
      wasInactive.current = false;
      run.setActive(true);
      return;
    }
    const timer = clock.later(() => {
      wasInactive.current = false;
      run.setActive(true);
    }, SONG3D_RESUME_LEAD_MS);
    return () => { clock.cancel(timer); };
  }, [run, active, clock, ready]);

  const measure = useMemo(() => song3DMeasured(measured, LABEL_OF), [measured]);
  const measureLine = useMemo<Song3DMeasureLine>(() => (text, scale) => (measured[text] === undefined ? song3DLineWidth(text, scale) : measured[text] * Math.min(scale, SONG3D_TEXT_CAP)), [measured]);
  const layout = useMemo(() => song3DLayout(arenaWidth, arenaHeight, NO_INSETS, fontScale, shells, hud.screen, { measure, measureLine }), [arenaWidth, arenaHeight, fontScale, shells, hud.screen, measure, measureLine]);
  const buttons = useMemo(() => song3DButtonRects(layout, measure), [layout, measure]);

  // Held web keys (keys.ts): released on pause, screen turn, blur or unmount so no note sticks.
  const [keys] = useState(() => new Song3DKeyPresses());
  const pauseRef = useRef(onPause);
  useLayoutEffect(() => { pauseRef.current = onPause; }, [onPause]);
  useEffect(() => { if (!active) keys.releaseAll(run); }, [active, keys, run]);
  useEffect(() => () => keys.releaseAll(run), [keys, run]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active || !ready || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { handleSong3DKey(run, keys, pauseRef.current, e); };
    const onBlur = () => { keys.releaseAll(run); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, [active, keys, ready, run]);

  // A turn of the screen or a new window size: every shell moves, so the song plays again (engine's turn rule).
  const fingers = useRef<Song3DFingers>(SONG3D_NO_FINGERS);
  const previousSize = useRef<typeof size>(null);
  useEffect(() => {
    const previous = previousSize.current;
    previousSize.current = size;
    if (!previous || !size || previous === size || !ready) return;
    fingers.current = SONG3D_NO_FINGERS;
    keys.releaseAll(run);
    run.apply({ type: 'rotate' });
  }, [run, keys, ready, size]);

  // A screen reader switched on or off: a held note ends as a lift, and the surface and the buttons swap at once.
  // The run starts with no reader, so one already on when the board mounts is told to it at once (review 1, NIT-1).
  const readerWas = useRef(false);
  useLayoutEffect(() => {
    if (readerWas.current === reader) return;
    readerWas.current = reader;
    const lost = song3DGestureCancelAll(fingers.current);
    fingers.current = lost.fingers;
    if (lost.input) run.apply(lost.input);
    run.apply({ type: 'screen-reader', on: reader });
  }, [run, reader]);

  const hits = useMemo(() => layout.shells.map(s => s.hit), [layout]);
  const field = layout.field;
  const onTouch = useCallback((event: Song3DRawTouch) => {
    // The surface's own points, moved onto the board.
    const step = song3DGesture(fingers.current, hits, { kind: event.kind, points: event.points.map(p => ({ id: p.id, x: p.x + field.x, y: p.y + field.y })) });
    fingers.current = step.fingers;
    if (step.input) run.apply(step.input);
  }, [run, hits, field.x, field.y]);
  const onLost = useCallback(() => {
    const step = song3DGestureCancelAll(fingers.current);
    fingers.current = step.fingers;
    if (step.input) run.apply(step.input);
  }, [run]);
  const readerPlay = useCallback((slot: number) => {
    // One activation is one tap: down and up at once, so it sounds its 180 ms, coalescing any lines into one call.
    const id = -1 - slot;
    run.batch(() => {
      run.apply({ type: 'down', touches: [{ id, shell: slot }] });
      run.apply({ type: 'up', ids: [id] });
    });
  }, [run]);

  const press = useCallback((b: Song3DButton) => {
    run.apply(BUTTON_INPUT[b]);
  }, [run]);
  const pickPicture = useCallback((choice: string) => run.apply({ type: 'picture', word: choice }), [run]);
  const enabled = useCallback((b: Song3DButton) => {
    if (b === 'hear-word' || b === 'show-picture') return active && ready && hud.screen === 'picture' && !hud.over;
    if (b === 'replay') return hud.canReplay;
    if (b === 'in-parts') return hud.canParts;
    if (b === 'finish') return hud.canFinish;
    if (b === 'whole-song') return hud.screen === 'parts-open';
    return hud.screen === 'parts-open' && !hud.partPlaying;
  }, [active, hud, ready]);

  const playing = active && ready && !hud.over;
  const activeRef = useRef(active && ready);
  useLayoutEffect(() => { activeRef.current = active && ready; }, [active, ready]);
  const overRef = useRef(hud.over);
  useLayoutEffect(() => { overRef.current = hud.over; }, [hud.over]);
  const frameClockMs = useRef(0);
  const [meter] = useState(() => (measureFrames ? new Song3DFrameClock() : null));
  const onStageTick = useCallback((dt: number, shown?: Song3DShownFrames) => {
    // The shared GL loop reaches this callback only once Expo has supplied a context.
    hasContext.current = true;
    if (!meter) return;
    const ms = Number.isFinite(dt) && dt > 0 ? dt * 1000 : 0;
    frameClockMs.current += ms;
    meter.frame(shown?.() ?? frameClockMs.current, activeRef.current && !overRef.current);
  }, [meter]);

  const read = useCallback((): Song3DStageFrame => {
    const f = run.frame();
    // Under Reduce Motion the Islander's reach is dropped; every light, the dots and the guide's ring stay exact.
    return { layout, ...f, reach: reduced ? null : f.reach, reducedMotion: reduced, atmosphere, islanderLook, outfit, seatNearShells: !word, letters: word };
  }, [layout, run, reduced, atmosphere, islanderLook, outfit, word]);
  const dots = song3DDotRects(layout, hud.dots.count);
  const line = song3DHudRect(layout);
  const picture = layout.picture && hud.picture && word
    ? <WordPictureCards pictures={layout.picture.pictures} state={hud.picture} word={word} pick={pickPicture} active={playing}/>
    : null;

  return <View style={styles.fill} onLayout={onLayout} testID="song3d-board">
    {measuredLayout
      ? <Stage3D layout={layout} read={read} active={active} islanderLook={islanderLook} outfit={outfit} onTick={onStageTick}
        onFirstDraw={firstDrawn ? undefined : onFirstDraw}/>
      : <FirstFrameWait/>}
    {ready && <>
      {picture ?? (reader
        ? <Song3DReaderShells areas={layout.shells.map(s => s.area)} play={readerPlay} word={word}/>
        : <View testID="song3d-field" style={at(field)}><Song3DSurface active={playing} onTouch={onTouch} onLost={onLost}/></View>)}
      {picture === null && <View testID="song3d-dots" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={at(layout.middle)}>
        {dots.map((d, i) => <View key={i} testID={`song3d-dot-${i}`}
          style={[songDotStyles.dot, at({ ...d, x: d.x - layout.middle.x, y: d.y - layout.middle.y }),
            i < hud.dots.filled && songDotStyles.filled, hud.dots.guide === i && songDotStyles.guide, hud.dots.lit === i && songDotStyles.lit]}/>)}
      </View>}
      <HudLine hud={hud} line={line} font={font} letters={picture && word ? word.split('').join(' · ') : undefined}/>
      <Song3DButtons buttons={buttons} enabled={enabled} press={press} idle={hud.idle} font={font} ready={ready}/>
    </>}
    <Song3DMeasurer onMeasure={onMeasure} font={font} fontKey={fontKey}/>
  </View>;
}

/** The HUD line: the song count or "Part 1 of 3"; in Free Play the hearts on the left and the score on the right. */
function HudLine({ hud, line, font, letters }: { hud: Song3DHud; line: { x: number; y: number; width: number; height: number }; font: TextStyle; letters?: string }) {
  return <View testID="song3d-hud" pointerEvents="none" style={[at(line), styles.hud]}>
    {hud.hearts ? <View testID="song3d-hearts" accessible accessibilityLabel={`${hud.hearts.left} of ${hud.hearts.max} hearts`} style={styles.hearts}>
      {Array.from({ length: hud.hearts.max }, (_, i) => <Heart key={i} full={i < hud.hearts!.left}/>)}
    </View> : null}
    {hud.line ? <View style={[styles.centre, letters && styles.pictureLine]}>
      {letters && <Text testID="song3d-letter-tiles" numberOfLines={1} maxFontSizeMultiplier={SONG3D_TEXT_CAP} style={[styles.line, font, styles.tiles]}>{letters}</Text>}
      <Text testID="song3d-hud-line" numberOfLines={1} maxFontSizeMultiplier={SONG3D_TEXT_CAP} style={[styles.line, font]}>{hud.line}</Text>
    </View> : null}
    {hud.hearts ? <Text testID="song3d-score" numberOfLines={1} maxFontSizeMultiplier={SONG3D_TEXT_CAP} accessibilityLabel={`Score ${hud.score}`} style={[styles.line, font, styles.score]}>{String(hud.score)}</Text> : null}
  </View>;
}

/** Our own heart, 16 pt. */
export const SONG3D_HEART = 16;
export const SONG3D_HEART_GAP = 3;
function Heart({ full }: { full: boolean }) {
  return <Svg testID={full ? 'song3d-heart-on' : 'song3d-heart-off'} width={SONG3D_HEART} height={SONG3D_HEART} viewBox="0 0 16 16" accessible={false} style={{ marginRight: SONG3D_HEART_GAP }}>
    <Path d="M8 14.2 2.1 8.6C.4 7 .5 4.3 2.3 2.9 3.8 1.8 6 2.1 7.2 3.5L8 4.4l.8-.9C10 2.1 12.2 1.8 13.7 2.9c1.8 1.4 1.9 4.1.2 5.7Z"
      fill={full ? '#FF7A6B' : 'rgba(255,255,255,.35)'} stroke="#3B1E2B" strokeWidth={1.2}/>
  </Svg>;
}

const shadow: TextStyle = { textShadowColor: 'rgba(16,47,57,.9)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };
const BUTTON_INPUT: Record<Song3DButton, Song3DInput> = {
  replay: { type: 'replay' }, 'in-parts': { type: 'parts-open' }, 'this-part': { type: 'parts-play' },
  'next-part': { type: 'parts-next' }, 'whole-song': { type: 'parts-close' }, finish: { type: 'finish' },
  'hear-word': { type: 'hear-word' }, 'show-picture': { type: 'show' },
};
const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  hud: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: SONG3D_HUD_LINE },
  hearts: { flexDirection: 'row', alignItems: 'center' },
  centre: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  pictureLine: { flexDirection: 'row', gap: 16 },
  tiles: { letterSpacing: 2, fontVariant: ['tabular-nums'] },
  line: { color: '#FFF8E8', ...shadow },
  score: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
};
