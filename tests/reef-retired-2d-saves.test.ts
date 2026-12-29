/**
 * RB1.03 (issue #577): Reef Builder's storage wiring, proved before any 3D world switches on.
 *
 * The real arcade route, Store and game screen run with Reef Builder's real entry wrapper, `withReef3D`. Where a test
 * needs worlds on, it supplies its own switch and a minimal test board (`TestBoard3D` below), never the real 3D board:
 * a stand-in whose every state passes `validReef3DState`, converting a v2 round with `fromSavedReef` as the real board
 * will. With the switch empty the production entry is used as it ships.
 *
 * The saves are `tests/fixtures/reef-saves/`: the 3.0.0 (28) family build's, and `program/4.0`'s at 87da8bdd and at
 * 964880e4 (README.md there). `read-before-rb.json` records what `program/4.0` at 964880e4 read from each, written
 * once on that base, before any RB1.03 change, by running this file with REEF_RECORD set to its path. It is never
 * regenerated. Every name in them is made up.
 *
 * The genre-standard lead's saved-progress conditions each have their own test below, named "condition N: …".
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arenaHost, arenaOf } from './helpers/arena';
import type { ReactTestInstance, ReactTestRenderer } from 'react-test-renderer';
import type { ArcadeBoardProps, ArcadePlay } from '../src/arcade/plays';
import type { ArcadeAction, GameProgress, ReefSession } from '../src/arcade/progress';
import type { LevelId, WorldId } from '../src/arcade/types';
import type { Save } from '../src/state/validation';
import type { Reef3DState } from '../src/arcade/games/reef-builder/play/state';
import type { ReefRecord } from '../src/state/reefRecords';
import type { ArcadeLearningCredit } from '../src/state/arcadeLearningAction';

const app = vi.hoisted(() => ({
  foreground: null as null | ((value: boolean) => void),
  /** "The store refusing writes": every arcade action is refused while this is set. */
  refuse: false,
  /** The record store is the web adapter over whatever `localStorage` is in place, not the test double. */
  web: false,
  actions: [] as unknown[],
  credits: [] as unknown[],
}));

vi.mock('../src/state/storage', async () => ({ storage: (await import('./helpers/reef-family-disk')).familyStorage }));
vi.mock('../src/state/reefRecordStorage', async () => {
  const { double } = await import('./helpers/reef-record-double');
  const { reefRecordStorage: web } = await import('../src/state/reefRecordStorage.web');
  const pick = () => (app.web ? web : double.storage);
  return { reefRecordStorage: { get: (key: string) => pick().get(key), set: (key: string, value: string) => pick().set(key, value), remove: (key: string) => pick().remove(key), keys: () => pick().keys() } };
});
vi.mock('../src/arcade/saveAction', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/saveAction')>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => { app.actions.push(args[1]); return app.refuse ? args[0] : real.applyArcadeAction(...args); } };
});
vi.mock('../src/state/arcadeLearningAction', async importOriginal => {
  const real = await importOriginal<typeof import('../src/state/arcadeLearningAction')>();
  return { ...real, applyArcadeLearning: (...args: Parameters<typeof real.applyArcadeLearning>) => { app.credits.push(args[1]); return real.applyArcadeLearning(...args); } };
});
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: 'View', Image: 'Image', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Switch: 'Switch',
    Pressable: 'Pressable', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    Animated: { createAnimatedComponent: (c: unknown) => c, View: 'AnimatedView', Value, timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }), spring: () => ({ start: () => {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: 'SafeAreaView' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop', Text: 'SvgText' }));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  return {
    default: { View: 'AnimatedView', createAnimatedComponent: (c: unknown) => c },
    createAnimatedComponent: (c: unknown) => c,
    useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
    useAnimatedRef: () => useRef(null), useAnimatedReaction: () => {}, useAnimatedStyle: () => ({}), useDerivedValue: (f: () => unknown) => ({ value: f() }),
    measure: () => null, runOnJS: (f: (...args: unknown[]) => unknown) => f, cancelAnimation: () => {},
    Easing: { linear: 'linear', quad: 'quad', cubic: 'cubic', sin: 'sin', out: (f: unknown) => f, in: (f: unknown) => f, inOut: (f: unknown) => f },
    withDelay: (_: number, a: unknown) => a, withRepeat: (a: unknown) => a, withSequence: (...a: unknown[]) => a[0], withSpring: (v: number) => v, withTiming: (v: number) => v,
  };
});
vi.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: unknown }) => children, Gesture: new Proxy({}, { get: () => () => chain }) };
});
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace: () => {}, push: () => {} }, useNavigation: () => navigation, useLocalSearchParams: () => ({ game: 'reef-builder' }) }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('expo-haptics', () => ({ selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/arcade/RenderSpike', () => ({ RenderSpike: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: 'Companion' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander', IslanderDesk: 'IslanderDesk' }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: 'PlayScene' }));
// Reef Builder's "Show me" is the shared teaching page: here, only its play button.
vi.mock('../src/arcade/Teaching', async () => {
  const { createElement } = await import('react');
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement('Pressable', { onPress: onPlay, accessibilityLabel: 'I’m ready' }) };
});
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', async importOriginal => {
  const { useState } = await import('react');
  return { ...await importOriginal<typeof import('../src/arcade/loop')>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/games/lagoon-run/three/Board3D', () => ({ Board3D: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

const React = await import('react');
const h = React.createElement;
const { act, create } = await import('react-test-renderer');
const { family } = await import('./helpers/reef-family-disk');
const { double } = await import('./helpers/reef-record-double');
const { COVE, COVE_ROW, sleep, until } = await import('./helpers/reef-store');
/** `until`, then the condition must hold: a wait that runs out fails the test. */
const waitFor = async (done: () => boolean, limit = 6_000) => { await until(done, limit); expect(done(), 'waited for').toBe(true); };
const Arcade = (await import('../src/app/arcade')).default;
const { arcadePlays } = await import('../src/arcade/plays');
const { withReef3D } = await import('../src/arcade/games/reef-builder/play/entry');
const { REEF_3D } = await import('../src/arcade/games/reef-builder/play/choose');
const { StoreProvider, useStore, reef3DRecordState } = await import('../src/state/Store');
const { ReefRecords, reefPreservedKey, reefRecordFits, reefRecordKey, reefRecordShape, reefSeal } = await import('../src/state/reefRecords');
const { fromSavedReef } = await import('../src/arcade/games/reef-builder/play/fromSavedReef');
const { rulesForReef3DLevel, validReef3DState, canPlaceCoralAt } = await import('../src/arcade/games/reef-builder/play/state');
const { reef3DLevel } = await import('../src/arcade/games/reef-builder/play/levels3d');
const { playReef3DBotRound, realReef3DEngine } = await import('../src/arcade/games/reef-builder/play/bot');
const { reef3DResult } = await import('../src/arcade/games/reef-builder/play/engine3d');
const { applyReefClear } = await import('../src/arcade/games/reef-builder/play/clear');
const { CORALS } = await import('../src/arcade/games/reef-builder/play/corals');
const { createReef, legalReefMoves, reefLevel, reefTransition } = await import('../src/arcade/games/reef-builder/engine');
const progress = await import('../src/arcade/progress');
const types = await import('../src/arcade/types');
const profiles = await import('../src/state/profiles');
const validation = await import('../src/state/validation');
const saveAction = await import('../src/arcade/saveAction');
/** RB1.01's bundle of the arcade save rules at 87da8bdd, the build before any of this. */
const previous = await import('./fixtures/reef-saves/previous-rules.mjs');

const fixture = (name: string) => readFileSync(new URL(`./fixtures/reef-saves/${name}`, import.meta.url), 'utf8');
const SAVES = ['family-3.0.0-28.json', 'program-4.0-87da8bdd.json', 'program-4.0-964880e4.json'] as const;
const RECORD = 'read-before-rb.json';
const SAVE = fixture('program-4.0-964880e4.json');
const STAR = 'learner-my43rtyq', WAVE = 'learner-my43rukl', FAMILY = 'family';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** A save's revision id is made at random when a write or upgrade happens, so it is left out of every comparison. */
const lessRevision = (raw: string) => { const id = JSON.parse(raw).saveRevision; return id ? raw.split(id).join('') : raw; };
type V2State = ReturnType<typeof createReef>;
type V2Session = ReefSession;
const PRODUCTION = arcadePlays['reef-builder'];
const { savedRound: _shipped, ...BASE } = PRODUCTION;

// ---------------------------------------------------------------------------------------------------------------------
// The minimal 3D test board. It plays by one fixed rule: the first coral in the tray goes to the first space it fits.

type Level3D = Parameters<typeof rulesForReef3DLevel>[0];
const levelId = (level: ArcadeBoardProps['level']) => (level === 'endless' ? 'endless' : level.id);
const rulesOf = (id: string) => rulesForReef3DLevel((id === 'endless' ? 'endless' : reef3DLevel(id)!) as Level3D);
function deal(rules: Reef3DState['rules'], learn: boolean, seed: number): Reef3DState['pieces'] {
  return [0, 1, 2].map(i => ({ shape: learn ? 0 : (seed + i) % Math.min(rules.pool, 3), value: learn ? 1 + ((seed + i) % 4) : 1, color: (seed + i) % 4, source: 'dealt' as const }));
}
function fresh(id: string, seed: number, helper: boolean): Reef3DState {
  const rules = rulesOf(id), learn = id.startsWith('learn-');
  const board = Array<number>(64).fill(0), appearance = Array<number>(64).fill(-1);
  for (const r of rules.rocks) { board[r] = 9; appearance[r] = 0; }
  return {
    version: 1, level: id as Reef3DState['level'], rules, board, appearance, fish: [], pieces: deal(rules, learn, seed), seed: seed >>> 0,
    helper, helped: helper, hearts: rules.hearts === 0 ? 0 : helper ? rules.helperHearts : rules.hearts, tides: 0, streak: 0, emptyDrops: 0,
    moves: 0, lines: 0, rescued: 0, score: 0, pastTen: 0, status: 'playing', lastClear: [], lastFishCells: [], lastPoints: 0,
  };
}
/** One drop by the fixed rule, settled with the one clear rule. */
function dropOnce(s: Reef3DState): Reef3DState {
  const slot = s.pieces.findIndex(p => p !== null), piece = s.pieces[slot]!;
  let at: [number, number] | null = null;
  for (let r = 0; r < 8 && !at; r++) for (let c = 0; c < 8 && !at; c++) if (canPlaceCoralAt(s.board, piece, r, c, s.rules.rocks, s.rules.targetSum)) at = [r, c];
  if (!at) throw new Error('The test board found no space.');
  const board = [...s.board], appearance = [...s.appearance];
  for (const [dr, dc] of CORALS[piece.shape].cells) { board[(at[0] + dr) * 8 + at[1] + dc] = piece.value; appearance[(at[0] + dr) * 8 + at[1] + dc] = piece.color; }
  let pieces = s.pieces.map((p, i) => (i === slot ? null : p));
  if (pieces.every(p => p === null)) pieces = deal(s.rules, s.level !== 'endless' && s.level.startsWith('learn-'), s.seed + s.moves + 1);
  const settled = applyReefClear(board, appearance, s.fish, { rocks: s.rules.rocks, targetSum: s.rules.targetSum });
  const lines = s.lines + settled.clear.count, rescued = s.rescued + settled.clear.freedFish.length;
  const points = CORALS[piece.shape].cells.length * 10 + settled.clear.count * 80 + settled.clear.freedFish.length * 50;
  return { ...s, board: settled.board, appearance: settled.appearance, fish: settled.fish, pieces, moves: s.moves + 1, lines, rescued, score: s.score + points, lastClear: settled.clear.cells, lastFishCells: settled.clear.freedFish, lastPoints: points, status: s.rules.target !== null && lines >= s.rules.target ? 'cleared' : 'playing' };
}
/** Helper switched for the round, as a mid-round switch: on adds the extra hearts and latches `helped`. */
const withHelper = (s: Reef3DState, on: boolean): Reef3DState => s.rules.hearts === 0 ? { ...s, helper: on, helped: s.helped || on } : { ...s, helper: on, helped: s.helped || on, hearts: (on ? s.rules.helperHearts : s.rules.hearts) - s.tides };
function opening(p: ArcadeBoardProps): Reef3DState {
  const saved = p.savedReef;
  if (saved?.version === 1) return saved;
  // A v2 round is converted by the board itself, as the real 3D board will.
  if (saved?.version === 2) { const c = fromSavedReef({ version: 1, game: 'reef-builder', round: 'converted', state: saved as never }); if (c) return c.state; }
  return fresh(levelId(p.level), p.seed, p.helper);
}
type Live = { props: ArcadeBoardProps; state: Reef3DState; drop: () => void; pastTen: () => void; end: (how?: { cleared?: boolean; stars?: 1 | 2 | 3; score?: number; stopped?: boolean }) => void; result: () => void };
/** `skipOpening` makes the board leave out its opening `onSaveReef`, as a board that broke its contract would. */
const board3D = { live: null as Live | null, opened: [] as { level: string; saved?: unknown; helper: boolean }[], skipOpening: false, waitFirstFrame: false, shown: null as null | (() => void) };
function TestBoard3D(p: ArcadeBoardProps) {
  const [state, setState] = React.useState(() => opening(p));
  const nowRef = React.useRef(state), sentRef = React.useRef<{ result: { cleared: boolean; outcome: 'cleared' | 'game-over' | 'stopped'; stars: 0 | 1 | 2 | 3; score: number; detail: string; facts: { fish: number } }; helped: boolean } | null>(null);
  React.useLayoutEffect(() => {
    nowRef.current = state;
    board3D.live = {
      props: p, state,
      drop: () => { const next = dropOnce(nowRef.current); nowRef.current = next; setState(next); p.onSaveReef?.(next); },
      pastTen: () => { const next = { ...nowRef.current, pastTen: nowRef.current.pastTen + 1 }; nowRef.current = next; setState(next); p.onSaveReef?.(next); },
      end: (how = {}) => {
        const s = nowRef.current, cleared = how.stopped ? false : how.cleared ?? true;
        const result = { cleared, outcome: how.stopped ? 'stopped' as const : cleared ? 'cleared' as const : 'game-over' as const, stars: cleared ? how.stars ?? 3 : 0 as const, score: how.score ?? s.score, detail: 'A test reef', facts: { fish: s.rescued } };
        sentRef.current = { result, helped: s.helped || s.pastTen > 0 };
        p.onEnd?.(sentRef.current);
      },
      result: () => { if (sentRef.current) p.onResult(sentRef.current.result, sentRef.current.helped); },
    };
  });
  // The board sends its opening state as the 2D board does, so a record exists from the first frame.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { board3D.opened.push({ level: levelId(p.level), saved: p.savedReef, helper: p.helper }); if (!board3D.skipOpening) p.onSaveReef?.(nowRef.current); }, []);
  // A real switch during play changes the round's Helper, as the engine will, and the board sends that state at once,
  // on or off, as plays.tsx asks of every 3D board. Only a change of `helper` sends; the props are read as they are then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (p.helper !== nowRef.current.helper) { const next = withHelper(nowRef.current, p.helper); nowRef.current = next; setState(next); p.onSaveReef?.(next); } }, [p.helper]);
  // `waitFirstFrame`: the board asks the screen to keep the start card up until its first picture, as every GLStage
  // does (kit3d/firstFrame.ts); `board3D.shown` draws that picture.
  const ask = p.firstFrame;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useLayoutEffect(() => { if (board3D.waitFirstFrame && ask) board3D.shown = ask(); }, []);
  return h('View', { testID: 'test-board-3d', level: levelId(p.level), helper: p.helper, moves: state.moves });
}

// ---------------------------------------------------------------------------------------------------------------------
// Mounting the arcade route, as the app does, and acting as a child.

let root: ReactTestRenderer | undefined;
const seen: { store?: ReturnType<typeof useStore> } = {};
function Probe() { const s = useStore(); React.useLayoutEffect(() => { seen.store = s; }, [s]); return null; }
const store = () => seen.store!;
/** Mounts the route over the family save on disk. `on` supplies a switch and the test board; without it the entry ships as is. */
async function launch(on?: readonly (WorldId | 'endless')[]) {
  arcadePlays['reef-builder'] = on ? withReef3D(BASE, { on: new Set(on), Board3D: TestBoard3D }) : PRODUCTION;
  seen.store = undefined;
  await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe)), { createNodeMock: arenaHost(arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await waitFor(() => !!seen.store?.ready);
  await settle();
}
/** Only the Store, with no screen: what loading alone does. */
async function loadOnly() {
  seen.store = undefined;
  await act(async () => { root = create(h(StoreProvider, null, h(Probe))); });
  await waitFor(() => !!seen.store?.ready);
  await settle(60);
}
async function close() { if (root) { const r = root; root = undefined; await act(async () => { r.unmount(); }); } }
const settle = (ms = 30) => act(async () => { await sleep(ms); });
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
const screenText = () => textOf(root!.root);
const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === 'function' && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ''))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  await settle();
}
async function flip(label: RegExp, value: boolean) {
  const found = root!.root.findAll(n => (String(n.type) === 'Switch' || (typeof n.type === 'string' && n.props.accessibilityRole === 'switch')) && label.test(String(n.props.accessibilityLabel)));
  expect(found, String(label)).toHaveLength(1);
  await act(async () => { const props = found[0].props; if (props.onValueChange) props.onValueChange(value); else if (props.accessibilityState?.checked !== value) props.onPress(); });
  await settle();
}
const helperSwitch = () => root!.root.findAll(n => typeof n.type === 'string' && n.props.accessibilityRole === 'switch' && /^Helper$/.test(String(n.props.accessibilityLabel)))[0]?.props.accessibilityState?.checked;
async function pickLevel(id: string) {
  const find = () => root!.root.findAll(n => n.props.testID === `level-${id}` && typeof n.props.onPress === 'function');
  if (!find().length) {
    const world = id.split('-')[0], tab = world === 'learn' ? /^Discover$/ : new RegExp(`^World ${world.slice(1)}$`);
    const tabs = root!.root.findByProps({ testID: 'arcade-world-tabs' }).findAll(n => typeof n.props.onPress === 'function' && tab.test(textOf(n)));
    await act(async () => { tabs[0].props.onPress(); });
    await settle();
  }
  const level = find();
  expect(level.length, id).toBeGreaterThan(0);
  await act(async () => { level[0].props.onPress(); });
  await settle();
}
async function pickFreePlay() {
  const card = root!.root.findByProps({ testID: 'arcade-free-play-card' });
  const button = card.findAll(n => typeof n.props.onPress === 'function' && !n.props.disabled)[0];
  await act(async () => { button.props.onPress(); });
  await settle();
}
/** The start dock's button: straight into play once coached, else through "Show me". */
async function startRound() {
  await press(/Let.s play|Show me & play/);
  if (pressables(/I.m ready/).length) await press(/I.m ready/);
}
async function selectLearner(id: string) { await act(async () => { store().selectLearner(id); }); await settle(); }
const onBoard = async (f: (live: Live) => void) => { await act(async () => { f(board3D.live!); }); await settle(); };
const testBoard = () => root!.root.findAll(n => n.props.testID === 'test-board-3d');
const board2D = () => root!.root.findAll(n => typeof n.props.onSave === 'function' && 'helper' in n.props && 'initial' in n.props);
const refusedLine = () => root!.root.findAll(n => n.props.testID === 'arcade-start-refused' && typeof n.type === 'string');
const continueOffered = () => pressables(/Continue saved Reef Builder round/).length > 0;
const warned = () => screenText().includes('Starting a new round replaces your saved reef');
const person = (id: string) => progress.arcadeLearner(store().save.arcade, id);
const me = () => ({ epoch: store().epoch, learner: store().save.learning?.active ?? FAMILY });
const onDisk = () => JSON.parse(family.raw!) as Save;
const recordOnDisk = (id: string) => double.data.get(reefRecordKey(id));
const removals = () => double.calls.filter(c => c.method === 'remove');
const actionsOf = (type: ArcadeAction['type']) => app.actions.filter(a => (a as { type: string }).type === type) as ArcadeAction[];
/** Everything a player has earned, as one comparable value: every game's progress, stickers, chests, rounds and the board, and the learning record. */
function earned(save: Save) {
  const people = Object.fromEntries(Object.entries(save.arcade?.people ?? {}).map(([id, p]) => [id, { games: p.games, stickers: p.stickers, chest: p.chest, rounds: p.rounds, helper: p.helper }]));
  return { people, scores: save.arcade?.scores ?? [], learning: save.learning ?? null, players: save.players ?? null, settings: save.settings };
}
const sessionOf = (save: Save, id: string) => save.arcade?.people[id]?.session;

/** A 3D round as the test board would have left it: `drops` drops into a fresh reef of `id`. */
function played(id: string, drops: number, { seed = 7, helper = false } = {}) {
  let s = fresh(id, seed, helper);
  for (let i = 0; i < drops; i++) s = dropOnce(s);
  expect(validReef3DState(s), id).toBe(true);
  return s;
}
/** A record exactly as the screen writes it, sealed against the fixture save. */
function record(learner: string, state: Reef3DState, patch: Partial<ReefRecord> = {}, save = validation.parseSave(SAVE)): ReefRecord {
  return { version: 1, learner, round: sessionOf(save, learner)?.round ?? `reef-3d-${learner}`, level: state.level, helped: state.helped, seal: reefSeal(save, learner), state, ...patch };
}
const put = (r: ReefRecord) => { const text = JSON.stringify(r); double.data.set(reefRecordKey(r.learner), text); return text; };
/** A v2 round of `level` with `moves` drops of the 2D engine, as today's board saves it. */
function v2(level: Parameters<typeof reefLevel>[0], seed: number, moves: number): V2State {
  let s = createReef(reefLevel(level), seed);
  for (let i = 0; i < moves; i++) { const m = legalReefMoves(s); const next = m.map(o => reefTransition(s, { type: 'place', ...o })).find(n => n.status === 'playing'); if (!next) break; s = next; }
  return s;
}
/** The fixture save with these learners' v2 sessions taken out, as if they had none. */
function noSession(...learners: string[]) {
  const v = JSON.parse(SAVE);
  for (const id of learners) delete v.arcade.people[id].session;
  return JSON.stringify(v);
}
/** Writes a v2 session straight into the family save on disk, as an earlier build would have left it. */
function withSession(raw: string, learner: string, session: V2Session) {
  const v = JSON.parse(raw);
  v.arcade.people[learner].session = session;
  return JSON.stringify(v);
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('__DEV__', false);
  Object.assign(app, { refuse: false, web: false, actions: [], credits: [] });
  board3D.live = null; board3D.opened = []; board3D.skipOpening = false; board3D.waitFirstFrame = false; board3D.shown = null;
  double.reset(); family.reset(SAVE);
  double.data.set(COVE, COVE_ROW);
});
afterEach(async () => {
  try { await close(); } finally {
    arcadePlays['reef-builder'] = PRODUCTION;
    double.settleAll(); await sleep(5);
    vi.unstubAllGlobals();
  }
});

// ---------------------------------------------------------------------------------------------------------------------

describe('saves from before the 3D reef', () => {
  async function read(name: string) {
    const raw = fixture(name);
    family.reset(raw);
    seen.store = undefined;
    await act(async () => { root = create(h(StoreProvider, null, h(Probe))); });
    await waitFor(() => !!seen.store?.ready);
    const save = store().save;
    expect(store().recovery).toBeNull();
    const people = Object.keys(save.arcade!.people).sort();
    const out = {
      reef: Object.fromEntries(people.map(id => {
        const p = progress.arcadeLearner(save.arcade, id), game = progress.gameProgress(p, 'reef-builder');
        return [id, { game, stars: types.starCount(game.stars), helper: p.helper, stickers: p.stickers, chest: p.chest, rounds: p.rounds, session: p.session ?? null, dares: [4000, 4001].map(slot => saveAction.dareMarked(save, id, slot)) }];
      })),
      scores: save.arcade!.scores.filter(r => r.game === 'reef-builder'),
      players: save.players ?? null,
      learning: sha(JSON.stringify(save.learning ?? null)),
      held: sha(lessRevision(JSON.stringify(save))),
      encoded: sha(lessRevision(profiles.encodeSave(save))),
      stored: sha(lessRevision(family.raw!)),
      storedUnchanged: family.raw === raw,
      writes: family.writes.length,
      preserved: family.preserved.length,
    };
    await close();
    return out;
  }
  it('are read exactly as the last build with only the 2D reef read them', async () => {
    const got: Record<string, Awaited<ReturnType<typeof read>>> = {};
    for (const name of SAVES) got[name] = await read(name);
    if (process.env.REEF_RECORD) writeFileSync(process.env.REEF_RECORD, `${JSON.stringify(got, null, 2)}\n`);
    expect(got).toEqual(JSON.parse(fixture(RECORD)));
  });
  it('hold the stars, bests, outfits, stickers, board rows and half-built reefs this compares', () => {
    const before = JSON.parse(fixture(RECORD)) as Record<string, { reef: Record<string, { stars: number; game: { best: number; outfit: string }; stickers: string[]; session: V2Session | null }>; scores: unknown[] }>;
    for (const name of SAVES) {
      const learners = Object.values(before[name].reef);
      expect(learners.filter(l => l.stars > 0).length, name).toBeGreaterThanOrEqual(2);
      expect(learners.some(l => l.game.best > 0), name).toBe(true);
      // The family builds' saves have a bought outfit and a sticker; 87da8bdd's is from before the closet held one.
      if (name !== 'program-4.0-87da8bdd.json') expect(learners.some(l => l.game.outfit === 'sunhat' && l.stickers.length > 0), name).toBe(true);
      expect(learners.filter(l => l.session).length, name).toBe(2);
      expect(before[name].scores.length, name).toBeGreaterThan(0);
      // As this build opens it, each is a save the build before any of this reads as it is.
      const opened = validation.parseSave(fixture(name)).arcade!;
      expect(previous.validArcade(opened), name).toBe(true);
      expect(previous.migrateArcade(opened), name).toBe(opened);
    }
    // The newest save: a half-built W1-3 reef, and a W5-4 reef with "Free 8 fish" and a rocky line filled around its rock.
    const now = before['program-4.0-964880e4.json'].reef;
    expect(now[STAR].session!.state.level).toMatchObject({ id: 'w1-3' });
    const w54 = now[FAMILY].session!;
    expect(w54.dare).toBe(4001);
    const rocks = (w54.state.level as { rocks: number[] }).rocks, column = [2, 10, 18, 26, 34, 42, 50, 58];
    expect(column.some(c => rocks.includes(c)) && column.every(c => w54.state.board[c] > 0) && column.some(c => w54.state.fish.includes(c))).toBe(true);
    expect(before['program-4.0-964880e4.json'].scores).toHaveLength(5);
  });
});

describe('the leaving card (hub/small-screens, N6 and N8)', () => {
  const coverOf = () => root!.root.findAll(n => n.props.testID === 'arcade-round-cover' && typeof n.type === 'string');
  it('Start drops the saved reef, and the card leaving over the round still shows the warning it showed, until it is gone', async () => {
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await pickLevel('w1-5');
    expect(warned()).toBe(true);
    const card = textOf(root!.root.findByProps({ testID: 'arcade-start-card' }));
    // Held at the moment between the drop and the new round's first record (its opening save is left out here), when a
    // card drawn from the save as it is now has no saved reef to warn about.
    board3D.waitFirstFrame = true; board3D.skipOpening = true;
    await startRound();
    // Start was accepted: the saved reef has gone from the family save, so a card drawn now would have no warning.
    await waitFor(() => !person(STAR).session);
    expect(testBoard()).toHaveLength(1);
    // The leaving card is the card the child pressed Start on, warning and all, and stays so while it is up.
    expect(coverOf()).toHaveLength(1);
    const leaving = textOf(coverOf()[0]);
    expect(leaving).toContain('Starting a new round replaces your saved reef');
    expect(leaving).toContain(card);
    await settle();
    await act(async () => { root!.update(h(StoreProvider, null, h(Arcade), h(Probe))); });
    expect(textOf(coverOf()[0])).toBe(leaving);
    await act(async () => { board3D.shown?.(); });
  });
  it('Free Play: Start remembers the typed name, and the leaving card keeps the chips it had, with no new one', async () => {
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await pickFreePlay();
    const field = root!.root.findAll(n => n.props.accessibilityLabel === 'Free-play player name' && typeof n.type === 'string')[0];
    await act(async () => { field.props.onChangeText('Moana Tide'); });
    expect(store().save.players ?? []).not.toContain('Moana Tide');
    const chips = (n: ReactTestInstance) => n.findAll(k => typeof k.type === 'string' && k.props.accessibilityRole === 'button' && textOf(k) === 'Moana Tide');
    expect(chips(root!.root.findByProps({ testID: 'arcade-start-card' }))).toHaveLength(0);
    board3D.waitFirstFrame = true;
    await startRound();
    await waitFor(() => (store().save.players ?? []).includes('Moana Tide'));
    expect(coverOf()).toHaveLength(1);
    expect(chips(coverOf()[0])).toHaveLength(0);
    await act(async () => { board3D.shown?.(); });
  });
});

describe('the savedRound seam', () => {
  it('no registered game but Reef Builder sets savedRound, and the shipped Reef entry always carries it, 3D nowhere', () => {
    const setters = Object.entries(arcadePlays).filter(([, play]) => (play as ArcadePlay).savedRound !== undefined).map(([id]) => id);
    expect(setters).toEqual(['reef-builder']);
    expect(REEF_3D.size).toBe(0);
    for (const level of [...PRODUCTION.levels, 'endless' as const]) expect(PRODUCTION.savedRound!.plays3D(level)).toBe(false);
    // Every other field is today's 2D entry's, value for value.
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) expect(PRODUCTION[k], k).toBe(BASE[k]);
  });
  it('the shipped entry, with no record held, plays today\'s 2D reef and Start sends no drop-round', async () => {
    await launch();
    await selectLearner(STAR);
    expect(warned()).toBe(false);
    await pickLevel('w1-3');
    expect(warned()).toBe(true);
    await startRound();
    expect(board2D()).toHaveLength(1);
    expect(testBoard()).toHaveLength(0);
    expect(actionsOf('drop-round')).toEqual([]);
    // Today's first save of the new round replaces the old session, and no record is ever written.
    expect(person(STAR).session?.round).not.toBe('reef-star-w13');
    expect(double.calls.filter(c => c.method === 'set')).toEqual([]);
  });
  it('the shipped entry in an emptied build: a record is gated at Start, Continue offers the same-id v2 session, never the record, and U1 latches helped', async () => {
    const held = put(record(STAR, withHelper(played('w1-3', 2), true), { round: 'reef-star-w13', helped: true }));
    await launch();
    await selectLearner(STAR);
    expect(store().reefRecords[STAR]).toBeDefined();
    // Start is gated: with the store refusing writes, nothing starts and nothing changes.
    await pickLevel('w1-5');
    expect(warned()).toBe(true);
    const sessionBefore = JSON.stringify(person(STAR).session);
    app.refuse = true;
    await startRound();
    expect(refusedLine()).toHaveLength(1);
    expect(board2D()).toHaveLength(0);
    expect(JSON.stringify(person(STAR).session)).toBe(sessionBefore);
    expect(recordOnDisk(STAR)).toBe(held);
    app.refuse = false;
    await press(/^Map$/);
    // Continue: the 2D session, latched helped from the record, which goes once that first save is accepted.
    expect(continueOffered()).toBe(true);
    await press(/Continue saved Reef Builder round/);
    expect(testBoard()).toHaveLength(0);
    expect(board2D()).toHaveLength(1);
    expect(person(STAR).session?.round).toBe('reef-star-w13');
    expect(person(STAR).session?.state.helped).toBe(true);
    await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
    expect(store().reefRecords[STAR]).toBeUndefined();
  });
});

describe('the saved-progress conditions', () => {
  it('condition 1: stars, levels, bests, closet, outfits, stickers and the learning record stay byte-identical across every Reef record case', async () => {
    const save = validation.parseSave(SAVE);
    // Wave with an empty Reef progress: what "Show me" or an outfit makes for a learner with no Reef progress.
    const emptyWave = (() => { const v = JSON.parse(SAVE); v.arcade.people[WAVE].games['reef-builder'] = { stars: {}, openWorlds: ['w1', 'learn'], best: 0, outfit: 'island', unlockedOutfits: ['island'], coached: true }; return JSON.stringify(v); })();
    const cases: [string, readonly (WorldId | 'endless')[] | undefined, () => void, string?][] = [
      ['a valid 3D round', ['w1', 'endless'], () => { put(record(STAR, played('w1-3', 3), {}, save)); }],
      ['an invalid record', ['w1', 'endless'], () => { put(record(STAR, { ...played('w1-3', 3), hearts: 2 }, {}, save)); }],
      ['a corrupt record', ['w1', 'endless'], () => { double.data.set(reefRecordKey(STAR), '{"version":1,"learner":"lear'); }],
      ['an old-version record', ['w1', 'endless'], () => { double.data.set(reefRecordKey(STAR), JSON.stringify({ ...record(STAR, played('w1-3', 3), {}, save), version: 0 })); }],
      ['a retired-2D round', ['w1', 'endless'], () => {}],
      ['no record', undefined, () => {}],
      // (c) Moving between no Reef progress and an empty one never touches the main save.
      ['no Reef progress, with a "none"-sealed record', ['w1', 'endless'], () => { const r = record(WAVE, played('w1-2', 2), {}, save); expect(r.seal).toBe('none'); put(r); }],
      ['empty Reef progress, with a "none"-sealed record', ['w1', 'endless'], () => { const r = record(WAVE, played('w1-2', 2), { seal: 'none' }, validation.parseSave(emptyWave)); expect(reefSeal(validation.parseSave(emptyWave), WAVE)).toBe('none'); put(r); }, emptyWave],
    ];
    for (const [name, on, place, raw = SAVE] of cases) {
      const save = validation.parseSave(raw);
      double.reset(); family.reset(raw); double.data.set(COVE, COVE_ROW); place();
      const device = double.snapshot();
      // Loading: the whole family save and Puzzles' row are byte for byte as stored, and nothing was written.
      await loadOnly();
      expect(family.raw, name).toBe(raw);
      expect(family.writes, name).toEqual([]);
      expect(double.data.get(COVE), name).toBe(COVE_ROW);
      expect(lessRevision(profiles.encodeSave(store().save)), name).toBe(lessRevision(profiles.encodeSave(save)));
      await close();
      // Then the arcade itself, with its map.
      await launch(on);
      expect(encodeEarned(store().save), name).toBe(encodeEarned(save));
      // A "none" seal fits no progress and empty progress alike, so that record is held and offered.
      if (name.includes('"none"-sealed')) expect(store().reefRecords[WAVE]?.seal, name).toBe('none');
      // Opening the map, and each learner's: still nothing earned changes.
      for (const id of [STAR, WAVE, FAMILY]) { await selectLearner(id); expect(encodeEarned(store().save), `${name} ${id}`).toBe(encodeEarned(save)); }
      await waitFor(() => !store().saving, 1_000);
      expect(encodeEarned(onDisk()), name).toBe(encodeEarned(save));
      // The record store: the record as it was, plus at most a kept copy of an unreadable one; Puzzles' row untouched.
      const after = double.snapshot();
      for (const [k, v] of Object.entries(device)) expect(after[k], `${name} ${k}`).toBe(v);
      expect(Object.keys(after).filter(k => !(k in device)).every(k => k.startsWith('reef-3d-preserved-')), name).toBe(true);
      await close();
    }
  });
  /** Which learner is chosen, and the arcade a learner last opened, are not earned; opening the arcade sets the second. */
  const encodeEarned = (save: Save) => JSON.stringify(earned(save), (k, v) => (k === 'active' || k === 'recentArcade' ? undefined : v));

  it('condition 2: a record that fails validReef3DState is kept aside with its original bytes, never deleted and never offered', async () => {
    const save = validation.parseSave(SAVE);
    const bad = {
      // A full line left on a settled reef, hearts that don't add up, and a state for another level than the record's.
      [STAR]: JSON.stringify(record(STAR, { ...played('w1-3', 2), board: [1, 1, 1, 1, 1, 1, 1, 1, ...Array(56).fill(0)], appearance: [0, 0, 0, 0, 0, 0, 0, 0, ...Array(56).fill(-1)] }, {}, save)),
      [WAVE]: JSON.stringify(record(WAVE, { ...played('w1-3', 2), hearts: 1 }, {}, save)),
      [FAMILY]: JSON.stringify(record(FAMILY, played('w1-2', 2), { level: 'w1-3' }, save)),
    };
    for (const [id, text] of Object.entries(bad)) double.data.set(reefRecordKey(id), text);
    await launch(['w1', 'endless']);
    expect(store().reefRecords).toEqual({});
    expect(store().reefUnsure).toEqual([]);
    await waitFor(() => Object.entries(bad).every(([id, text]) => double.data.has(reefPreservedKey(id, text))), 1_000);
    for (const [id, text] of Object.entries(bad)) {
      expect(double.data.get(reefPreservedKey(id, text)), id).toBe(text);
      expect(recordOnDisk(id), id).toBe(text);
    }
    expect(removals()).toEqual([]);
    // Never offered: Wave has nothing to continue, Star's Continue is their v2 session, and the family's is theirs.
    await selectLearner(WAVE);
    expect(continueOffered()).toBe(false);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(sessionOf(validation.parseSave(SAVE), STAR)!.state);
    // The same check offers a record whose state passes it.
    await close();
    double.reset(); double.data.set(COVE, COVE_ROW);
    put(record(WAVE, played('w1-3', 2), {}, save));
    await launch(['w1', 'endless']);
    expect(Object.keys(store().reefRecords)).toEqual([WAVE]);
    await selectLearner(WAVE);
    expect(continueOffered()).toBe(true);
  });

  async function continueStar(drops = 1) {
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(testBoard()).toHaveLength(1);
    for (let i = 0; i < drops; i++) await onBoard(b => b.drop());
    await waitFor(() => !store().saving, 1_000);
  }
  it('condition 3: when the finish\'s family write fails, the unfinished round is still there', async () => {
    put(record(STAR, played('w1-3', 1)));
    await launch(['w1', 'endless']);
    await continueStar();
    const kept = recordOnDisk(STAR)!;
    family.failNext = 1;
    await onBoard(b => b.end({ stars: 2 }));
    await onBoard(b => b.result());
    await waitFor(() => !store().saving, 1_000);
    expect(store().error).not.toBeNull();
    await sleep(50);
    expect(recordOnDisk(STAR)).toBe(kept);
    // The next launch reads the family save without that finish, and offers the round again from its record.
    await close();
    await launch(['w1', 'endless']);
    expect(onDisk().arcade!.people[STAR].rounds).not.toContain('reef-star-w13');
    expect(store().reefRecords[STAR]?.round).toBe('reef-star-w13');
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(JSON.parse(kept).state);
  });
  it('condition 3: when a finish is refused because the round was already credited, the round is still there', async () => {
    put(record(STAR, played('w1-3', 1)));
    await launch(['w1', 'endless']);
    await continueStar();
    const kept = recordOnDisk(STAR)!;
    // Another path credits the same round first; the board's own finish is then refused.
    await act(async () => { expect(store().arcade({ type: 'finish', game: 'reef-builder', level: 'w1-3', stars: 1, score: 5, round: 'reef-star-w13', name: 'Star' }, me())).toBe(true); });
    await onBoard(b => b.end());
    await onBoard(b => b.result());
    expect(screenText()).toContain('Your result could not be saved');
    expect(store().reefRecords[STAR]?.round).toBe('reef-star-w13');
    await waitFor(() => !store().saving, 1_000);
    await sleep(50);
    expect(recordOnDisk(STAR)).toBe(kept);
    expect(removals()).toEqual([]);
  });
  it('condition 3: the app going to the background during the result beat saves once, and removes the record only after the write lands', async () => {
    put(record(STAR, played('w1-3', 1)));
    await launch(['w1', 'endless']);
    await continueStar(2);
    const round = 'reef-star-w13', finishes = () => actionsOf('finish').filter(a => (a as { round: string }).round === round).length;
    await onBoard(b => b.end({ stars: 3 }));
    expect(finishes()).toBe(0);
    family.holdNext = true;
    await act(async () => { app.foreground!(false); });
    await settle();
    expect(finishes()).toBe(1);
    expect(person(STAR).rounds).toContain(round);
    // Map and Continue no longer offer it, but the device keeps the record until the finish is on disk.
    expect(store().reefRecords[STAR]).toBeUndefined();
    await sleep(60);
    expect(recordOnDisk(STAR)).toBeDefined();
    expect(removals()).toEqual([]);
    family.held[0].release();
    await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
    expect(onDisk().arcade!.people[STAR].rounds).toContain(round);
    // Coming back, the board's own result finds the round already saved: no second finish.
    await act(async () => { app.foreground!(true); });
    await onBoard(b => b.result());
    expect(finishes()).toBe(1);
    expect(onDisk().arcade!.people[STAR].rounds.filter(r => r === round)).toHaveLength(1);
  });

  it('condition 3: after a record write misses its 2 s bound (Z7) and the round finishes, a 2D Start while that finish\'s family write is held removes nothing, and the write failing leaves the round', async () => {
    put(record(STAR, played('w1-3', 1)));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    // One record write takes 2.5 s: past the bound, so Star is unsure for the session (Z7), but no key is unread.
    double.next('set', 'slow');
    await onBoard(b => b.drop());
    await waitFor(() => store().reefUnsure.includes(STAR), 4_000);
    await waitFor(() => double.waiting.length === 0, 4_000);
    expect(store().reefUnread).toEqual([]);
    const kept = recordOnDisk(STAR)!;
    expect(JSON.parse(kept).state.moves).toBe(board3D.live!.state.moves);
    // R1 finishes, and its family write is held.
    family.holdNext = true;
    await onBoard(b => b.end({ stars: 2 })); await onBoard(b => b.result());
    expect(person(STAR).rounds).toContain('reef-star-w13');
    expect(store().reefRecords[STAR]).toBeUndefined();
    // A 2D round starts before that write lands: the Start is gated, and removes nothing.
    await press(/^Map$/);
    await pickLevel('w2-1'); await startRound();
    expect(board2D()).toHaveLength(1);
    await sleep(60); await settle();
    expect(removals()).toEqual([]);
    expect(recordOnDisk(STAR)).toBe(kept);
    // The finish's write fails: the unfinished round is still on the device.
    family.held[0].fail();
    await sleep(100); await settle();
    expect(recordOnDisk(STAR)).toBe(kept);
    expect(removals()).toEqual([]);
  });

  it('leaving a round that only a device record holds says the reef is saved, and Continue brings it back', async () => {
    await launch(['w1', 'endless']);
    await selectLearner(WAVE);
    await pickLevel('w1-2'); await startRound();
    expect(testBoard()).toHaveLength(1);
    // Wave had no Reef progress, so the round's seal is "none". "Show me" then marks Wave coached, which makes an empty
    // Reef progress: no change of stars or best (R10), so the seal is still "none" and the round's records are written.
    expect(store().save.arcade!.people[WAVE].games['reef-builder']).toMatchObject({ coached: true, best: 0, stars: {} });
    expect(reefSeal(store().save, WAVE)).toBe('none');
    await onBoard(b => b.drop());
    expect(person(WAVE).session).toBeUndefined();
    await waitFor(() => store().reefRecords[WAVE]?.state !== undefined, 1_000);
    // The header's Map button mid-round asks first, and says what happens to the round.
    await press(/^Map$/);
    expect(screenText()).toContain('Back to the map?');
    expect(screenText()).toContain('Your reef is saved. Continue this round from the map next time.');
    expect(screenText()).not.toContain('This round will start fresh next time.');
    await press(/^Leave round · back to map$/);
    expect(continueOffered()).toBe(true);
    const held = store().reefRecords[WAVE]!.state as Reef3DState;
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(held);
    expect(board3D.live!.state.moves).toBe(1);
  });

  it('condition 4: every record Continue offers passes validReef3DState and resumes', async () => {
    const save = validation.parseSave(SAVE);
    put(record(STAR, played('w1-3', 4), {}, save));
    put(record(FAMILY, played('endless', 3), { round: 'reef-3d-free' }, save));
    double.data.set(reefRecordKey(WAVE), JSON.stringify(record(WAVE, { ...played('w1-2', 2), moves: -1 }, {}, save)));
    // The family's v2 W5-4 session has another round id, so their record goes (a newer session) and the session is offered.
    family.reset(SAVE);
    await launch(['w1', 'endless']);
    for (const id of [STAR, WAVE, FAMILY]) {
      await selectLearner(id);
      const held = store().reefRecords[id];
      if (!continueOffered()) { expect(id).toBe(WAVE); continue; }
      await press(/Continue saved Reef Builder round/);
      const opened = board3D.opened.at(-1);
      if (held && testBoard().length) {
        expect(validReef3DState(held.state), id).toBe(true);
        expect(opened!.saved, id).toEqual(held.state);
        expect(opened!.level, id).toBe(held.level);
      }
      await press(/^Pause$/);
      await press(/^Back to level map$/);
    }
    expect(store().reefRecords[STAR]).toBeDefined();
    expect(store().reefRecords[WAVE]).toBeUndefined();
  });
  it('condition 4: nothing but an accepted Start after the warning, a credit, a newer session, a restore or removeLearner removes a record', async () => {
    const held = put(record(STAR, played('w1-3', 2), { round: 'reef-star-w13' }));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    // Looking around, switching learners, choosing levels and Helper, leaving mid-round and relaunching remove nothing.
    await pickLevel('w1-2'); await press(/^Map$/);
    await pickFreePlay(); await flip(/^Helper$/, true); await flip(/^Helper$/, false); await press(/^Map$/);
    await selectLearner(WAVE); await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await press(/^Pause$/); await press(/^Back to level map$/);
    await close(); await launch(['w1', 'endless']); await selectLearner(STAR);
    expect(removals()).toEqual([]);
    expect(JSON.parse(recordOnDisk(STAR)!).round).toBe('reef-star-w13');
    expect(held).toBeDefined();
    // A new Start removes it only once the child has been warned, and only when the drop is accepted.
    await pickLevel('w1-4');
    expect(warned()).toBe(true);
    app.refuse = true;
    await startRound();
    expect(removals()).toEqual([]);
    app.refuse = false;
    await startRound();
    expect(actionsOf('drop-round').length).toBeGreaterThanOrEqual(2);
    expect(store().reefRecords[STAR]?.round).not.toBe('reef-star-w13');
    expect(removals().map(c => c.key)).toEqual([reefRecordKey(STAR)]);
  });
  it('condition 4: a v2 session of a different round is newer, and its older record goes', async () => {
    put(record(STAR, played('w1-2', 2), { round: 'reef-3d-older' }));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
    expect(store().reefRecords[STAR]).toBeUndefined();
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(sessionOf(validation.parseSave(SAVE), STAR)!.state);
  });

  it('condition 5: today\'s half-built reefs continue in 3D through fromSavedReef, and the family save\'s session is untouched until the round\'s own finish', async () => {
    const before = validation.parseSave(SAVE);
    await launch(['w1', 'w5', 'endless']);
    // Star's W1-3: the same board, fish, tray, moves, lines and score.
    await selectLearner(STAR);
    const v2Star = sessionOf(before, STAR)!.state;
    await press(/Continue saved Reef Builder round/);
    const opened = board3D.live!.state;
    expect(opened.level).toBe('w1-3');
    expect({ board: opened.board, fish: opened.fish, moves: opened.moves, lines: opened.lines, score: opened.score }).toEqual({ board: v2Star.board, fish: v2Star.fish, moves: v2Star.moves, lines: v2Star.lines, score: v2Star.score });
    expect(opened.pieces.map(p => p && CORALS[p.shape].cells)).toEqual(v2Star.pieces.map(p => p && p.cells));
    await onBoard(b => b.drop()); await onBoard(b => b.drop());
    await waitFor(() => !store().saving, 1_000);
    expect(JSON.stringify(sessionOf(onDisk(), STAR))).toBe(JSON.stringify(sessionOf(before, STAR)));
    expect(actionsOf('save-round')).toEqual([]);
    expect(JSON.parse(recordOnDisk(STAR)!).state.moves).toBe(v2Star.moves + 2);
    await onBoard(b => b.end({ stars: 2 })); await onBoard(b => b.result());
    await waitFor(() => !store().saving && recordOnDisk(STAR) === undefined, 1_000);
    expect(sessionOf(onDisk(), STAR)).toBeUndefined();
    // The family's W5-4: the rocky line clears once on opening, its fish counts toward the dare, and the state is valid.
    await press(/^Map$/);
    await selectLearner(FAMILY);
    const v2Family = sessionOf(before, FAMILY)!;
    await press(/Continue saved Reef Builder round/);
    const w54 = board3D.live!.state;
    expect(w54.level).toBe('w5-4');
    expect(validReef3DState(w54)).toBe(true);
    expect(w54.lines).toBe(v2Family.state.lines + 1);
    expect(w54.rescued).toBe(v2Family.state.rescued + 1);
    expect([2, 10, 18, 26, 34, 42, 50, 58].filter(c => ![10, 26].includes(c)).every(c => w54.board[c] === 0)).toBe(true);
    await waitFor(() => !!recordOnDisk(FAMILY), 1_000);
    expect(JSON.parse(recordOnDisk(FAMILY)!)).toMatchObject({ round: 'reef-family-w54', level: 'w5-4', dare: 4001 });
    expect(JSON.stringify(sessionOf(onDisk(), FAMILY))).toBe(JSON.stringify(v2Family));
    await onBoard(b => b.end({ stars: 1 })); await onBoard(b => b.result());
    await waitFor(() => !store().saving && recordOnDisk(FAMILY) === undefined, 1_000);
    expect(actionsOf('finish').filter(a => (a as { round: string }).round === 'reef-family-w54')).toHaveLength(1);
    expect(actionsOf('finish').find(a => (a as { round: string }).round === 'reef-family-w54')).toMatchObject({ dare: 4001, level: 'w5-4' });
    // The family save after both 3D finishes is one the build before any of this still reads, as it is.
    expect(previous.validArcade(onDisk().arcade)).toBe(true);
    const arcadeAfter = onDisk().arcade!;
    expect(previous.migrateArcade(arcadeAfter)).toBe(arcadeAfter);
    // Everything earned is the same or higher than the base read.
    const read = (JSON.parse(fixture(RECORD)) as Record<string, { reef: Record<string, { game: GameProgress; stickers: string[] }>; scores: { name: string; score: number }[] }>)['program-4.0-964880e4.json'];
    const after = onDisk();
    for (const [id, was] of Object.entries(read.reef)) {
      const now = progress.gameProgress(progress.arcadeLearner(after.arcade, id), 'reef-builder');
      for (const [level, n] of Object.entries(was.game.stars)) expect(now.stars[level as LevelId]!, `${id} ${level}`).toBeGreaterThanOrEqual(n!);
      expect(now.best).toBeGreaterThanOrEqual(was.game.best);
      expect(now.unlockedOutfits).toEqual(expect.arrayContaining(was.game.unlockedOutfits));
      expect(now.outfit).toBe(was.game.outfit);
      expect(after.arcade!.people[id].stickers).toEqual(expect.arrayContaining(was.stickers));
    }
    for (const row of read.scores) expect(after.arcade!.scores.find(s => s.game === 'reef-builder' && s.name === row.name)?.score).toBeGreaterThanOrEqual(row.score);
  });
  it('condition 5: with REEF_3D empty, a retired-2D round plays in today\'s 2D game and keeps its stars and bests', async () => {
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(testBoard()).toHaveLength(0);
    expect(board2D()).toHaveLength(1);
    expect(board2D()[0].props.initial).toEqual(sessionOf(validation.parseSave(SAVE), STAR)!.state);
    await waitFor(() => !store().saving, 1_000);
    expect(double.calls.filter(c => c.method !== 'get' && c.method !== 'keys')).toEqual([]);
    expect(person(STAR).games['reef-builder']).toEqual(validation.parseSave(SAVE).arcade!.people[STAR].games['reef-builder']);
  });

  it('condition 6: a backup taken while a record is held restores the family save exactly, and by R17 no record crosses it', async () => {
    put(record(STAR, played('w1-3', 2), { round: 'reef-star-w13' }));
    await launch(['w1', 'endless']);
    const backup = await store().backup();
    expect(backup).not.toContain('reef-3d');
    await continueStar(2);
    await press(/^Pause$/); await press(/^Back to level map$/);
    await act(async () => { await store().restore(backup); });
    // The in-memory copy is clear before the restored save shows; the device's once the record queue drains.
    expect(store().reefRecords).toEqual({});
    await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
    expect(lessRevision(profiles.encodeSave(store().save))).toBe(lessRevision(backup));
    // The round goes back to the v2 session the backup holds, which Continue converts again.
    await settle();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(sessionOf(validation.parseSave(SAVE), STAR)!.state);
  });
  it('condition 6: restoring an older backup that has no Reef record gives a clean state, and does not fail', async () => {
    put(record(STAR, played('w1-3', 2), { round: 'reef-star-w13' }));
    double.data.set(reefPreservedKey(STAR, 'x'), 'x');
    await launch(['w1', 'endless']);
    const older = fixture('family-3.0.0-28.json');
    await act(async () => { await store().restore(older); });
    expect(store().recovery).toBeNull();
    expect(store().reefRecords).toEqual({});
    await waitFor(() => [...double.data.keys()].every(k => k === COVE), 1_000);
    const was = (JSON.parse(fixture(RECORD)) as Record<string, { reef: Record<string, unknown> }>)['family-3.0.0-28.json'].reef;
    for (const [id, read] of Object.entries(was)) {
      const p = progress.arcadeLearner(store().save.arcade, id);
      expect({ game: progress.gameProgress(p, 'reef-builder'), stickers: p.stickers, session: p.session ?? null }).toEqual({ game: (read as { game: unknown }).game, stickers: (read as { stickers: unknown }).stickers, session: (read as { session: unknown }).session });
    }
  });
  it('condition 6: a backup that fails validation changes no record', async () => {
    put(record(STAR, played('w1-3', 2), { round: 'reef-star-w13' }));
    double.data.set(reefPreservedKey(WAVE, 'y'), 'y');
    await launch(['w1', 'endless']);
    const memory = store().reefRecords, device = double.snapshot();
    for (const bad of ['{"version":3', JSON.stringify({ ...JSON.parse(SAVE), arcade: { ...JSON.parse(SAVE).arcade, version: 9 } })]) {
      await act(async () => { await expect(store().restore(bad)).rejects.toThrow(); });
      expect(store().reefRecords).toBe(memory);
      await sleep(30);
      expect(double.snapshot()).toEqual(device);
    }
  });
  it('condition 6: the web store fails closed: no record is kept, the family save opens exactly and every save lands', async () => {
    app.web = true;
    vi.stubGlobal('localStorage', undefined);
    await launch(['w1', 'endless']);
    expect(encodeEarned(store().save)).toBe(encodeEarned(validation.parseSave(SAVE)));
    expect([...store().reefUnsure].sort()).toEqual([FAMILY, STAR, WAVE].sort());
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await onBoard(b => b.drop());
    await onBoard(b => b.end({ stars: 2 })); await onBoard(b => b.result());
    await waitFor(() => !store().saving, 3_000);
    expect(onDisk().arcade!.people[STAR].rounds).toContain('reef-star-w13');
    expect(sessionOf(onDisk(), STAR)).toBeUndefined();
  });

  it('condition 7: Helper switched on from Pause writes the record at once through the validated reef-3d-v1 path, with no second format and no save-round', async () => {
    for (const learnerHelper of [false, true]) {
      double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW); app.actions = [];
      put(record(STAR, played('w1-3', 2), { round: 'reef-star-w13' }));
      await launch(['w1', 'endless']);
      await selectLearner(STAR);
      if (learnerHelper) await act(async () => { store().arcade({ type: 'helper', value: true }, me()); });
      await press(/Continue saved Reef Builder round/);
      // The round's own Helper, off, whatever the learner's setting.
      expect(testBoard()[0].props.helper).toBe(false);
      await press(/^Pause$/);
      expect(helperSwitch()).toBe(false);
      const sets = double.calls.filter(c => c.method === 'set').length, before = JSON.parse(recordOnDisk(STAR)!);
      await flip(/^Helper$/, true);
      // At once, before any drop, on the one record key, in the one format.
      await waitFor(() => double.calls.filter(c => c.method === 'set').length > sets, 1_000);
      const written = double.calls.filter(c => c.method === 'set').slice(sets);
      expect(written.map(c => c.key)).toEqual([reefRecordKey(STAR)]);
      const after = JSON.parse(recordOnDisk(STAR)!);
      expect(reefRecordShape(after)).toBe(true);
      expect(after).toMatchObject({ version: 1, learner: STAR, round: 'reef-star-w13', level: 'w1-3', helped: true });
      // The board's own state after the switch: its Helper on, its helper hearts, and nothing else changed.
      expect(after.state).toEqual(withHelper(before.state, true));
      expect(after.state).toMatchObject({ helper: true, helped: true, hearts: 5 });
      expect(reef3DRecordState(after.state, after)).toBe(true);
      expect([...double.data.keys()].sort()).toEqual([COVE, reefRecordKey(STAR)].sort());
      expect(actionsOf('save-round')).toEqual([]);
      expect(JSON.stringify(sessionOf(store().save, STAR))).toBe(JSON.stringify(sessionOf(validation.parseSave(SAVE), STAR)));
      await press(/Resume play/);
      expect(testBoard()[0].props.helper).toBe(true);
      // Leaving before any drop and continuing comes back with that Helper and those hearts.
      await press(/^Pause$/); await press(/^Back to level map$/);
      await press(/Continue saved Reef Builder round/);
      expect(testBoard()[0].props.helper).toBe(true);
      expect(board3D.live!.state).toMatchObject({ helper: true, hearts: 5 });
      // And switched off again: the record says off and three hearts, still helped, and so does the resumed round.
      await press(/^Pause$/);
      const offSets = double.calls.filter(c => c.method === 'set').length;
      await flip(/^Helper$/, false);
      await waitFor(() => double.calls.filter(c => c.method === 'set').length > offSets, 1_000);
      expect(double.calls.filter(c => c.method === 'set').slice(offSets).map(c => c.key)).toEqual([reefRecordKey(STAR)]);
      expect(JSON.parse(recordOnDisk(STAR)!)).toMatchObject({ helped: true, state: { helper: false, helped: true, hearts: 3 } });
      await press(/^Back to level map$/);
      await press(/Continue saved Reef Builder round/);
      expect(testBoard()[0].props.helper).toBe(false);
      expect(board3D.live!.state).toMatchObject({ helper: false, helped: true, hearts: 3 });
      await close();
    }
  });
  it('condition 7: continuing a round whose record already has Helper on writes its record once, not twice', async () => {
    put(record(STAR, withHelper(played('w1-3', 2), true), { round: 'reef-star-w13', helped: true }));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    const sets = double.calls.filter(c => c.method === 'set').length;
    await press(/Continue saved Reef Builder round/);
    expect(testBoard()[0].props.helper).toBe(true);
    await sleep(100); await settle();
    // Only the board's opening state; the Helper being on already is no second write.
    expect(double.calls.filter(c => c.method === 'set').slice(sets).map(c => c.key)).toEqual([reefRecordKey(STAR)]);
  });
});

describe('the round\'s own Helper (R11)', () => {
  /** A Make Ten round and a dare round, each resumed from its record with its own Helper against the learner's. */
  async function resumeWith(round: { level: string; helper: boolean; dare?: number }, learnerHelper: boolean) {
    double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW); app.actions = []; app.credits = [];
    const state = round.helper ? withHelper(played(round.level, 1), true) : played(round.level, 1);
    family.reset(noSession(STAR));
    put(record(STAR, state, { round: `reef-own-${round.level}`, level: state.level, helped: state.helped, ...(round.dare !== undefined ? { dare: round.dare } : {}) }));
    await launch(['w1', 'learn', 'endless']);
    await selectLearner(STAR);
    await act(async () => { store().arcade({ type: 'helper', value: learnerHelper }, me()); });
    await press(/Continue saved Reef Builder round/);
    expect(testBoard()[0].props.helper, 'board').toBe(round.helper);
    await press(/^Pause$/);
    expect(helperSwitch(), 'pause').toBe(round.helper);
    await press(/Resume play/);
    await onBoard(b => b.drop());
    await onBoard(b => b.end({ stars: 3 })); await onBoard(b => b.result());
    await waitFor(() => !store().saving, 1_000);
    const finish = actionsOf('finish').at(-1) as { helped?: boolean; dare?: number };
    const credit = app.credits.at(-1) as ArcadeLearningCredit | undefined;
    await close();
    return { finish, credit };
  }
  it('learner Helper on, round Helper off: the dare and Make Ten credit are the child\'s own; the reverse is helped', async () => {
    const dareOwn = await resumeWith({ level: 'w1-4', helper: false, dare: 4000 }, true);
    expect(dareOwn.finish).toMatchObject({ dare: 4000, helped: false });
    const tenOwn = await resumeWith({ level: 'learn-3', helper: false }, true);
    expect(tenOwn.credit).toMatchObject({ level: 'learn-3', helped: false });
    const dareHelped = await resumeWith({ level: 'w1-4', helper: true, dare: 4000 }, false);
    expect(dareHelped.finish).toMatchObject({ dare: 4000, helped: true });
    const tenHelped = await resumeWith({ level: 'learn-3', helper: true }, false);
    expect(tenHelped.credit).toMatchObject({ level: 'learn-3', helped: true });
  });
  it('resuming never ends a round because the record and the learner\'s Helper differ', async () => {
    const tides = { ...played('w1-3', 1), helper: true, helped: true, tides: 3, hearts: 2 };
    expect(validReef3DState(tides)).toBe(true);
    put(record(STAR, tides, { round: 'reef-star-w13', helped: true }));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    expect(person(STAR).helper).toBe(false);
    await press(/Continue saved Reef Builder round/);
    expect(testBoard()[0].props.helper).toBe(true);
    expect(board3D.live!.state.status).toBe('playing');
    expect(screenText()).not.toContain('So close');
  });
});

describe('Start, the one gate (W1, Y1, Z1, Z5)', () => {
  const LINE = 'Couldn’t start just now. Your saved reef is safe. Tap Start to try again.';
  it('a refused drop-round starts nothing and keeps the session and record byte-identical, from the level card, Free Play, "Show me" and a 2D world in the checkpoint build', async () => {
    put(record(STAR, withHelper(played('w1-3', 2), true), { round: 'reef-star-w13', helped: true }));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    const disk = () => ({ session: JSON.stringify(sessionOf(store().save, STAR)), record: recordOnDisk(STAR) });
    const was = disk();
    app.refuse = true;
    // "Show me": Star hasn't seen the lesson, so Start opens it; its Play closes it first, and the line shows on the card.
    await pickLevel('w2-1');
    await startRound();
    expect(pressables(/I.m ready/)).toHaveLength(0);
    expect(refusedLine().map(textOf)).toEqual([LINE]);
    expect(testBoard().length + board2D().length).toBe(0);
    expect(disk()).toEqual(was);
    // With no other button; gone on Map, on another level, and when the learner changes.
    expect(pressables(/Try saving again|Save my result/)).toHaveLength(0);
    await press(/^Map$/);
    expect(refusedLine()).toHaveLength(0);
    for (const origin of ['level', 'free'] as const) {
      if (origin === 'level') await pickLevel('w1-5'); else await pickFreePlay();
      expect(refusedLine(), origin).toHaveLength(0);
      await startRound();
      expect(refusedLine().map(textOf), origin).toEqual([LINE]);
      expect(disk(), origin).toEqual(was);
      await press(/^Map$/);
    }
    await pickLevel('w1-5'); await startRound();
    await selectLearner(WAVE); await selectLearner(STAR);
    expect(refusedLine()).toHaveLength(0);
    // Accepted: the session and the record both go, and the new round begins. A finish that leaves `{ stars, best }`
    // unchanged never brings the old record back.
    app.refuse = false;
    await pickLevel('w2-1'); await startRound();
    expect(board2D()).toHaveLength(1);
    await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
    expect(person(STAR).session?.round).not.toBe('reef-star-w13');
    await act(async () => { board2D()[0].props.onResult({ cleared: false, outcome: 'game-over', stars: 0, score: 0, detail: 'x' }, false); });
    await settle();
    await press(/^Map$/);
    expect(continueOffered()).toBe(false);
  });
  it('a refused Start from the result card\'s Try again and compact Play again shows the line on that card', async () => {
    await launch(['w1', 'endless']);
    await selectLearner(FAMILY);
    for (const [how, label] of [[{ cleared: false }, /^Try again$/], [{ stars: 3 as const }, /^Play again$/]] as const) {
      await pickLevel('w1-2'); await startRound();
      await onBoard(b => b.end(how)); await onBoard(b => b.result());
      expect(root!.root.findAll(n => n.props.testID === 'arcade-result-screen')).toHaveLength(1);
      // A session left by an older build is still held when the child taps the card's own Start.
      const v2Session: V2Session = { version: 1, game: 'reef-builder', round: `reef-old-${String(label)}`.replace(/[^a-z0-9-]/gi, ''), state: v2('w1-3', 3, 2) };
      await act(async () => { store().arcade({ type: 'save-round', session: v2Session }, me()); });
      app.refuse = true;
      await press(label);
      expect(refusedLine().map(textOf), String(label)).toEqual([LINE]);
      expect(root!.root.findAll(n => n.props.testID === 'arcade-result-screen')).toHaveLength(1);
      expect(person(FAMILY).session).toEqual(v2Session);
      app.refuse = false;
      await press(label);
      expect(refusedLine()).toHaveLength(0);
      expect(testBoard()).toHaveLength(1);
      expect(person(FAMILY).session).toBeUndefined();
      await press(/^Pause$/); await press(/^Back to level map$/);
    }
  });
  it('in an emptied build, a learner whose record read failed and who holds a v2 session is gated too', async () => {
    double.nextOn(reefRecordKey(STAR), 'get', 'fail', 'fail');
    await launch();
    expect(store().reefUnsure).toContain(STAR);
    await selectLearner(STAR);
    await pickLevel('w1-5');
    app.refuse = true;
    await startRound();
    expect(refusedLine()).toHaveLength(1);
    expect(person(STAR).session?.round).toBe('reef-star-w13');
  });
});

describe('loaded before ready, failed reads and slow writes (Z3, Z4, Z7)', () => {
  it('the arcade waits for the records; Continue at the first frame resumes a helped round helped, in the checkpoint and the rollback build', async () => {
    for (const on of [['w1', 'endless'] as const, undefined]) {
      double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW); app.actions = [];
      put(record(STAR, withHelper(played('w1-3', 2), true), { round: 'reef-star-w13', helped: true }));
      const v = JSON.parse(SAVE); v.learning.active = STAR; family.reset(JSON.stringify(v));
      double.next('get', 'hold', 'hold', 'hold');
      arcadePlays['reef-builder'] = on ? withReef3D(BASE, { on: new Set(on), Board3D: TestBoard3D }) : PRODUCTION;
      seen.store = undefined;
      await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe)), { createNodeMock: arenaHost(arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
      await sleep(60);
      expect(store().ready).toBe(false);
      expect(screenText()).toContain('Getting the arcade ready…');
      expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
      for (const w of [...double.waiting]) w.release();
      await waitFor(() => continueOffered(), 2_000);
      await press(/Continue saved Reef Builder round/);
      if (on) {
        expect(testBoard()[0].props.helper).toBe(true);
      } else {
        // Rollback: the v2 session in 2D, latched helped from the record (U1).
        expect(board2D()).toHaveLength(1);
        await waitFor(() => !!person(STAR).session?.state.helped, 1_000);
      }
      await close();
    }
  });
  it('a read that never settles still opens the arcade in about 2 s, with that learner gated', async () => {
    double.nextOn(reefRecordKey(STAR), 'get', 'hang');
    const t = performance.now();
    await launch(['w1', 'endless']);
    expect(performance.now() - t).toBeLessThan(6_000);
    expect(store().reefUnsure).toEqual([STAR]);
  });
  it('Z4: a failed read never freezes the key: a converted fallback round writes each drop and Helper at once, and the next launch holds both', async () => {
    double.data.set(reefRecordKey(STAR), JSON.stringify(record(STAR, played('w1-3', 1), { round: 'reef-star-w13' })));
    double.nextOn(reefRecordKey(STAR), 'get', 'fail', 'fail');
    await launch(['w1', 'endless']);
    expect(store().reefUnsure).toEqual([STAR]);
    expect(store().reefRecords[STAR]).toBeUndefined();
    await selectLearner(STAR);
    // The fallback: the v2 session, converted.
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(sessionOf(validation.parseSave(SAVE), STAR)!.state);
    await onBoard(b => b.drop());
    const moves = board3D.live!.state.moves;
    await waitFor(() => JSON.parse(recordOnDisk(STAR)!).state.moves === moves, 1_000);
    await press(/^Pause$/); await flip(/^Helper$/, true);
    await waitFor(() => JSON.parse(recordOnDisk(STAR)!).helped === true, 1_000);
    await close();
    await launch(['w1', 'endless']);
    expect(store().reefRecords[STAR]).toMatchObject({ round: 'reef-star-w13', helped: true });
    expect((store().reefRecords[STAR].state as Reef3DState).moves).toBe(moves);
  });
  it('Z4: for a learner whose read failed, the first accepted 2D save removes the unread key, and so does a new round\'s Start', async () => {
    for (const how of ['2D save', 'Start', '2D save, then Start'] as const) {
      double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW);
      const text = put(record(STAR, played('w1-3', 1), { round: 'reef-star-w13' }));
      double.nextOn(reefRecordKey(STAR), 'get', 'fail', 'fail');
      await launch();
      await selectLearner(STAR);
      expect(store().reefUnread).toEqual([STAR]);
      expect(recordOnDisk(STAR)).toBe(text);
      if (how === 'Start') { await pickLevel('w1-5'); await startRound(); }
      else await press(/Continue saved Reef Builder round/);
      await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
      expect(store().reefUnread, how).toEqual([]);
      // Once removed, the key is decided: neither the new round's first 2D save nor a later Start removes it again.
      if (how === '2D save, then Start') { await press(/^Pause$/); await press(/^Back to level map$/); await pickLevel('w1-5'); await startRound(); }
      await sleep(60); await settle();
      expect(board2D(), how).toHaveLength(1);
      expect(removals().map(c => c.key), how).toEqual([reefRecordKey(STAR)]);
      // Star stays gated for the session (Z5), as before.
      expect(store().reefUnsure, how).toContain(STAR);
      await close();
    }
  });
  it('Z7: a converted W1-4 dare round\'s Helper write takes 2.5 s; Continue in the same session resumes it helped with its 3D moves, and the finish is helped', async () => {
    const session: V2Session = { version: 1, game: 'reef-builder', round: 'reef-star-w14', state: v2('w1-4', 19, 3), dare: 4000 };
    family.reset(withSession(SAVE, STAR, session));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await onBoard(b => b.drop());
    const moves = board3D.live!.state.moves;
    await waitFor(() => JSON.parse(recordOnDisk(STAR) ?? '{}').state?.moves === moves, 1_000);
    double.next('set', 'slow');
    await press(/^Pause$/); await flip(/^Helper$/, false); await flip(/^Helper$/, true);
    await press(/^Back to level map$/);
    expect(store().reefRecords[STAR]).toMatchObject({ round: 'reef-star-w14', helped: true, dare: 4000 });
    await press(/Continue saved Reef Builder round/);
    expect(board3D.live!.state.moves).toBe(moves);
    await onBoard(b => b.end({ stars: 3 })); await onBoard(b => b.result());
    expect(actionsOf('finish').at(-1)).toMatchObject({ round: 'reef-star-w14', dare: 4000, helped: true });
    await waitFor(() => store().reefUnsure.includes(STAR), 3_000);
  });
});

describe('the seal with no Reef progress (R10)', () => {
  it('seal (a): a learner with no Reef progress keeps their round\'s record when "Show me" coaches them, and Continue after a relaunch resumes it', async () => {
    await launch(['w1', 'endless']);
    await selectLearner(WAVE);
    expect(store().save.arcade!.people[WAVE].games['reef-builder']).toBeUndefined();
    await pickLevel('w1-2'); await startRound();
    // "Show me" made an empty Reef progress; the round's seal, taken at Start, is still "none", and it still fits.
    expect(store().save.arcade!.people[WAVE].games['reef-builder']).toMatchObject({ stars: {}, best: 0, coached: true });
    await onBoard(b => b.drop()); await onBoard(b => b.drop());
    const state = board3D.live!.state;
    await waitFor(() => !!recordOnDisk(WAVE) && JSON.parse(recordOnDisk(WAVE)!).state.moves === 2, 1_000);
    const written = JSON.parse(recordOnDisk(WAVE)!) as ReefRecord;
    expect(written).toMatchObject({ learner: WAVE, level: 'w1-2', seal: 'none' });
    expect(written.state).toEqual(state);
    await press(/^Pause$/); await press(/^Back to level map$/);
    await waitFor(() => !store().saving, 1_000);
    // Relaunched: the record still fits the family save as it now is, and Continue resumes the round as it was.
    await close();
    await launch(['w1', 'endless']);
    expect(onDisk().arcade!.people[WAVE].games['reef-builder']).toMatchObject({ stars: {}, best: 0, coached: true });
    expect(store().reefRecords[WAVE]?.round).toBe(written.round);
    await selectLearner(WAVE);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(state);
    expect(board3D.live!.state).toEqual(state);
  });
  it('seal (a): an outfit chosen by a learner with no Reef progress makes an empty progress, and the round\'s record still resumes after a relaunch', async () => {
    const state = played('w1-2', 2), r = record(WAVE, state);
    expect(r.seal).toBe('none');
    put(r);
    await launch(['w1', 'endless']);
    await selectLearner(WAVE);
    expect(store().save.arcade!.people[WAVE].games['reef-builder']).toBeUndefined();
    await act(async () => { expect(store().arcade({ type: 'outfit', game: 'reef-builder', outfit: 'island' }, me())).toBe(true); });
    expect(store().save.arcade!.people[WAVE].games['reef-builder']).toMatchObject({ stars: {}, best: 0, outfit: 'island' });
    await waitFor(() => !store().saving, 1_000);
    await close();
    await launch(['w1', 'endless']);
    expect(store().reefRecords[WAVE]?.round).toBe(r.round);
    expect(recordOnDisk(WAVE)).toBe(JSON.stringify(r));
    await selectLearner(WAVE);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.live!.state).toEqual(state);
  });
  it('seal (b): the seal still binds: a "none"-sealed record is dropped, never kept aside, when the learner\'s Reef stars or best really change, or a restore brings other stars', async () => {
    const base = validation.parseSave(SAVE), r = record(WAVE, played('w1-2', 2), {}, base);
    expect(r.seal).toBe('none');
    const changed = (action: ArcadeAction) => { const v = JSON.parse(SAVE); v.arcade = progress.arcadeTransition(base.arcade, WAVE, action); return JSON.stringify(v); };
    const cases: [string, string, object][] = [
      ['a star', changed({ type: 'finish', game: 'reef-builder', level: 'w1-1', stars: 1, score: 0, round: 'reef-wave-star', name: 'Wave' }), { stars: { 'w1-1': 1 }, best: 0 }],
      ['a best only', changed({ type: 'finish', game: 'reef-builder', level: 'endless', stars: 0, score: 100, round: 'reef-wave-best', name: 'Wave' }), { stars: {}, best: 100 }],
    ];
    for (const [name, raw, seal] of cases) {
      double.reset(); double.data.set(COVE, COVE_ROW); family.reset(raw);
      const text = put(r), save = validation.parseSave(raw);
      expect(reefSeal(save, WAVE), name).toEqual(seal);
      expect(reefRecordFits(save, reefRecordKey(WAVE), r), name).toBe(false);
      await launch(['w1', 'endless']);
      expect(store().reefRecords[WAVE], name).toBeUndefined();
      // The drop rules: the key goes; an unreadable record would be kept aside, but this one is only no longer offered.
      await waitFor(() => recordOnDisk(WAVE) === undefined, 1_000);
      expect([...double.data.keys()].filter(k => k.startsWith(`reef-3d-preserved-${WAVE}`)), name).toEqual([]);
      expect(removals().map(c => c.key), name).toEqual([reefRecordKey(WAVE)]);
      expect(text).toBe(JSON.stringify(r));
      await selectLearner(WAVE);
      expect(continueOffered(), name).toBe(false);
      await close();
    }
    // A restore bringing other Reef stars: the held record goes (R17) and is not kept aside, and nothing offers it.
    double.reset(); double.data.set(COVE, COVE_ROW); family.reset(SAVE);
    put(r);
    await launch(['w1', 'endless']);
    expect(store().reefRecords[WAVE]?.seal).toBe('none');
    await act(async () => { await store().restore(cases[0][1]); });
    expect(store().reefRecords[WAVE]).toBeUndefined();
    await waitFor(() => recordOnDisk(WAVE) === undefined, 1_000);
    expect([...double.data.keys()].filter(k => k.startsWith(`reef-3d-preserved-${WAVE}`))).toEqual([]);
    expect(reefSeal(store().save, WAVE)).toEqual({ stars: { 'w1-1': 1 }, best: 0 });
    await selectLearner(WAVE);
    expect(continueOffered()).toBe(false);
  });
  it('a finish decides an unread key (Z4): with a board that skips its opening write, a 2D Start while the finish\'s family write is held removes nothing', async () => {
    const text = put(record(STAR, played('w1-3', 1)));
    double.nextOn(reefRecordKey(STAR), 'get', 'fail', 'fail');
    board3D.skipOpening = true;
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    expect(store().reefUnread).toEqual([STAR]);
    // The fallback v2 round, converted, ends with no drop: the board never wrote, so the key is still unread.
    await press(/Continue saved Reef Builder round/);
    expect(double.calls.filter(c => c.method === 'set')).toEqual([]);
    expect(store().reefUnread).toEqual([STAR]);
    family.holdNext = true;
    await onBoard(b => b.end({ stars: 1 })); await onBoard(b => b.result());
    expect(person(STAR).rounds).toContain('reef-star-w13');
    expect(store().reefUnread).toEqual([]);
    await press(/^Map$/);
    await pickLevel('w2-1'); await startRound();
    expect(board2D()).toHaveLength(1);
    await sleep(60); await settle();
    expect(removals()).toEqual([]);
    family.held[0].fail();
    await sleep(100); await settle();
    expect(recordOnDisk(STAR)).toBe(text);
    expect(removals()).toEqual([]);
  });
  it('a load names in unread only the learners its save has', async () => {
    const bound = async <T,>(work: Promise<T>) => ({ ok: true as const, value: await work });
    const records = new ReefRecords(double.storage, bound, () => true, () => {});
    const save = validation.parseSave(SAVE), check = () => true;
    double.nextOn(reefRecordKey(WAVE), 'get', 'fail', 'fail');
    await records.load(save, check, () => true);
    expect(records.view().unread).toEqual([WAVE]);
    // Wave is gone from the next save loaded (a restore): no Start or 2D save of Wave's is left to remove a key.
    const gone = structuredClone(save);
    gone.learning!.people = gone.learning!.people.filter(p => p.id !== WAVE);
    delete gone.arcade!.people[WAVE];
    await records.load(gone, check, () => true);
    expect(records.view().unread).toEqual([]);
  });
});

describe('finish order, seal, restore and removeLearner (R10, R17, Z8, N6)', () => {
  it('Z8: with R1\'s finish write held back, R1 leaves Map at once, and R2 started and dropped before it lands keeps its record in memory and on disk', async () => {
    put(record(STAR, played('w1-3', 2), { round: 'reef-r1' }));
    const v = JSON.parse(SAVE); delete v.arcade.people[STAR].session; family.reset(JSON.stringify(v));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    family.holdNext = true;
    await onBoard(b => b.end({ stars: 2 })); await onBoard(b => b.result());
    await press(/^Map$/);
    expect(continueOffered()).toBe(false);
    await pickLevel('w1-2'); await startRound();
    await onBoard(b => b.drop());
    const r2 = store().reefRecords[STAR];
    expect(r2.round).not.toBe('reef-r1');
    family.held[0].release();
    await waitFor(() => !store().saving, 1_000);
    await sleep(80);
    expect(store().reefRecords[STAR]).toEqual(r2);
    expect(JSON.parse(recordOnDisk(STAR)!).round).toBe(r2.round);
    expect(onDisk().arcade!.people[STAR].rounds).toContain('reef-r1');
  });
  it('the seal: an outfit or coached change mid-round keeps the record offered; a changed Reef stars or best drops it', async () => {
    put(record(FAMILY, played('w1-3', 2), { round: 'reef-sealed' }));
    const v = JSON.parse(SAVE); delete v.arcade.people.family.session; family.reset(JSON.stringify(v));
    await launch(['w1', 'endless']);
    await act(async () => { store().arcade({ type: 'outfit', game: 'reef-builder', outfit: 'island' }, me()); });
    await waitFor(() => !store().saving, 1_000);
    await close(); await launch(['w1', 'endless']);
    expect(store().reefRecords[FAMILY]?.round).toBe('reef-sealed');
    expect(continueOffered()).toBe(true);
    await act(async () => { store().arcade({ type: 'finish', game: 'reef-builder', level: 'w1-5', stars: 1, score: 10, round: 'reef-other-finish', name: 'Family' }, me()); });
    await waitFor(() => !store().saving, 1_000);
    await close(); await launch(['w1', 'endless']);
    expect(store().reefRecords[FAMILY]).toBeUndefined();
    await waitFor(() => recordOnDisk(FAMILY) === undefined, 1_000);
  });
  it('removeLearner removes that learner\'s record and kept copies only; a restore removes both for every learner in both saves', async () => {
    put(record(STAR, played('w1-3', 2), { round: 'reef-star-w13' }));
    put(record(WAVE, played('w1-2', 2)));
    double.data.set(reefPreservedKey(STAR, 'a'), 'a');
    double.data.set(reefPreservedKey(WAVE, 'b'), 'b');
    await launch(['w1', 'endless']);
    await act(async () => { expect(await store().removeLearner(STAR)).toBe(true); });
    await waitFor(() => !double.data.has(reefPreservedKey(STAR, 'a')) && recordOnDisk(STAR) === undefined, 1_000);
    expect([...double.data.keys()].sort()).toEqual([COVE, reefPreservedKey(WAVE, 'b'), reefRecordKey(WAVE)].sort());
    await act(async () => { await store().restore(SAVE); });
    expect(store().reefRecords).toEqual({});
    await waitFor(() => double.data.size === 1, 1_000);
    expect([...double.data.keys()]).toEqual([COVE]);
  });
});

describe('rollback, retune and old rounds (R4, R5, U1, V1)', () => {
  it('W1 switched back off holds the record untouched and offers the same-id session; switched on again offers the record', async () => {
    const text = put(record(STAR, played('w1-3', 4), { round: 'reef-star-w13' }));
    app.refuse = true;
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board2D()).toHaveLength(1);
    await press(/^Pause$/); await press(/^Back to level map$/);
    // A refused first 2D save keeps the record, so a reopen still finds it.
    expect(recordOnDisk(STAR)).toBe(text);
    app.refuse = false;
    await close();
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(JSON.parse(text).state);
  });
  it('rollback then 2D play: Helper from Pause and a drop in 2D; switched on again, Continue converts the 2D round with helped latched', async () => {
    put(record(STAR, played('w1-3', 4), { round: 'reef-star-w13' }));
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await waitFor(() => recordOnDisk(STAR) === undefined, 1_000);
    await press(/^Pause$/); await flip(/^Helper$/, true); await press(/Resume play/);
    await waitFor(() => !!person(STAR).session?.state.helped, 1_000);
    const twoD = person(STAR).session!;
    await press(/^Pause$/); await press(/^Back to level map$/);
    await close();
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.opened.at(-1)!.saved).toEqual(twoD.state);
    expect(board3D.live!.state.helped).toBe(true);
  });
  it('a helped W1-4 dare round rolled back to 2D sends helped on its first save and its finish; a Make Ten round past ten records its practice as helped', async () => {
    const dare: V2Session = { version: 1, game: 'reef-builder', round: 'reef-dare-w14', state: v2('w1-4', 19, 2), dare: 4000 };
    put(record(STAR, withHelper(withHelper(played('w1-4', 2), true), false), { round: 'reef-dare-w14', dare: 4000, helped: true }));
    family.reset(withSession(SAVE, STAR, dare));
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await waitFor(() => !!person(STAR).session?.state.helped, 1_000);
    expect(actionsOf('save-round')[0]).toMatchObject({ session: { round: 'reef-dare-w14', state: { helped: true } } });
    await act(async () => { board2D()[0].props.onResult({ cleared: true, outcome: 'cleared', stars: 2, score: 300, detail: 'x', facts: { fish: 4 } }, false); });
    await settle();
    expect(actionsOf('finish').at(-1)).toMatchObject({ round: 'reef-dare-w14', dare: 4000, helped: true });
    await press(/^Map$/);
    // Make Ten: a 3D drop past ten, rolled back to 2D and finished, is practice with help.
    await close();
    double.reset(); double.data.set(COVE, COVE_ROW); app.credits = [];
    const ten: V2Session = { version: 1, game: 'reef-builder', round: 'reef-ten', state: v2('learn-3', 5, 2) };
    put(record(STAR, { ...played('learn-3', 1), pastTen: 1 }, { round: 'reef-ten' }));
    family.reset(withSession(SAVE, STAR, ten));
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await act(async () => { board2D()[0].props.onResult({ cleared: true, outcome: 'cleared', stars: 3, score: 90, detail: 'x' }, false); });
    await settle();
    expect(app.credits.at(-1)).toMatchObject({ level: 'learn-3', round: 'reef-ten', helped: true });
  });
  it('an app update: a v1 record written under one level table continues after the table is retuned', async () => {
    const state = played('w1-3', 2);
    put(record(STAR, state, { round: 'reef-star-w13' }));
    const level = reef3DLevel('w1-3')! as { target: number; pool: number }, was = { target: level.target, pool: level.pool };
    try {
      Object.assign(level, { target: was.target + 2, pool: was.pool + 1 });
      await launch(['w1', 'endless']);
      expect(store().reefRecords[STAR]?.state).toEqual(state);
      await selectLearner(STAR);
      await press(/Continue saved Reef Builder round/);
      expect(board3D.live!.state.rules).toEqual(state.rules);
    } finally { Object.assign(level, was); }
  });
  it('the trap stays shut: a changed 3D level-table field leaves every fixture session valid', () => {
    const level = reef3DLevel('w5-4')! as { target: number }, was = level.target;
    try {
      level.target = was + 5;
      const sessions = Object.entries(JSON.parse(fixture('v2-sessions.json')) as Record<string, V2State>).map(([id, state]) => ({ version: 1 as const, game: 'reef-builder' as const, round: `fixture-${id}`, state }));
      for (const name of SAVES) for (const p of Object.values(JSON.parse(fixture(name)).arcade.people) as { session?: V2Session }[]) if (p.session) sessions.push(p.session as never);
      expect(sessions.length).toBe(14);
      for (const s of sessions) expect(progress.validReefSession(s), s.round).toBe(true);
      for (const name of SAVES) expect(() => validation.parseSave(fixture(name)), name).not.toThrow();
    } finally { level.target = was; }
  });
  it('a converted W1 round whose tray holds a Fan and a Brain coral converts, validates and plays, and its record passes the Store\'s check', async () => {
    const fan = CORALS.find(c => c.id === 'fan')!, brain = CORALS.find(c => c.id === 'brain')!;
    const state = { ...v2('w1-3', 31, 1), pieces: [{ cells: fan.cells.map(c => [...c]), value: 1, color: 1 }, { cells: brain.cells.map(c => [...c]), value: 1, color: 2 }, null] } as V2State;
    const session: V2Session = { version: 1, game: 'reef-builder', round: 'reef-fan-brain', state };
    expect(progress.validReefSession(session)).toBe(true);
    family.reset(withSession(SAVE, STAR, session));
    await launch(['w1', 'endless']);
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board3D.live!.state.pieces.map(p => p?.source ?? null)).toEqual(['converted', 'converted', null]);
    await onBoard(b => b.drop());
    await waitFor(() => !!recordOnDisk(STAR), 1_000);
    const written = JSON.parse(recordOnDisk(STAR)!) as ReefRecord;
    expect(reef3DRecordState(written.state, written)).toBe(true);
  });
});

describe('the family board after a new Free Play round (R0)', () => {
  it('keeps five Reef rows by score, each name at max(old, new), and lowers no player\'s best, stars or outfits', async () => {
    await launch(['w1', 'endless']);
    const before = validation.parseSave(SAVE);
    await pickFreePlay();
    const name = root!.root.findAll(n => n.props.accessibilityLabel === 'Free-play player name')[0];
    await act(async () => { name.props.onChangeText('Tide'); });
    await startRound();
    await onBoard(b => b.drop());
    await onBoard(b => b.end({ stopped: true, score: 1300 })); await onBoard(b => b.result());
    await waitFor(() => !store().saving, 1_000);
    const after = onDisk(), rows = after.arcade!.scores.filter(s => s.game === 'reef-builder');
    expect(rows).toHaveLength(5);
    expect(rows.map(r => r.score)).toEqual([...rows.map(r => r.score)].sort((a, b) => b - a));
    expect(rows.map(r => r.name)).toEqual(['Family', 'Coral', 'Tide', 'Shelly', 'Star']);
    for (const row of before.arcade!.scores.filter(s => s.game === 'reef-builder')) {
      const now = rows.find(r => r.name === row.name);
      if (now) expect(now.score).toBe(row.score);
    }
    for (const id of Object.keys(before.arcade!.people)) {
      const was = progress.gameProgress(progress.arcadeLearner(before.arcade, id), 'reef-builder'), now = progress.gameProgress(progress.arcadeLearner(after.arcade, id), 'reef-builder');
      expect(now.best, id).toBeGreaterThanOrEqual(was.best);
      expect(now.stars, id).toEqual(was.stars);
      expect(now.unlockedOutfits, id).toEqual(was.unlockedOutfits);
      expect(now.outfit, id).toBe(was.outfit);
    }
  });
});

describe('today\'s half-built reef finishes in 3D (Q7, RB1.10)', () => {
  it('planning bot plays the converted w1-3 and w5-4 fixture reefs to their targets and finishes them, leaving every saved metric equal or higher than read-before-rb.json', async () => {
    const before = validation.parseSave(SAVE);
    const read = (
      JSON.parse(fixture(RECORD)) as Record<
        string,
        {
          reef: Record<
            string,
            {
              game: GameProgress;
              stars: number;
              stickers: string[];
              chest: { game: string; level: string; round: string; sticker: string } | null;
              dares: boolean[];
            }
          >;
          scores: { game: string; name: string; score: number }[];
        }
      >
    )['program-4.0-964880e4.json'];

    let botLive: { state: Reef3DState; playAndFinish: () => Reef3DState } | null = null;
    function BotBoard3D(p: ArcadeBoardProps) {
      const [state, setState] = React.useState(() => opening(p));
      const nowRef = React.useRef(state);
      React.useLayoutEffect(() => {
        nowRef.current = state;
        botLive = {
          state,
          playAndFinish: () => {
            const run = playReef3DBotRound(nowRef.current, {}, realReef3DEngine);
            expect(run.ok, run.problems.join('; ')).toBe(true);
            expect(run.state.status).toBe('cleared');
            expect(run.state.lines).toBeGreaterThanOrEqual(run.state.rules.target!);
            const res = reef3DResult(run.state);
            expect(res?.cleared).toBe(true);
            nowRef.current = run.state;
            setState(run.state);
            p.onSaveReef?.(run.state);
            const helped = run.state.helped || run.state.pastTen > 0;
            p.onEnd?.({ result: res!, helped });
            p.onResult(res!, helped);
            return run.state;
          },
        };
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
      React.useEffect(() => { p.onSaveReef?.(nowRef.current); }, []);
      return h('View', { testID: 'bot-board-3d', level: levelId(p.level), lines: state.lines });
    }

    arcadePlays['reef-builder'] = withReef3D(BASE, { on: new Set(['w1', 'w5', 'endless']), Board3D: BotBoard3D });
    seen.store = undefined;
    await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe)), { createNodeMock: arenaHost(arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    await waitFor(() => !!seen.store?.ready);
    await settle();

    // 1. Star continues w1-3 in 3D; RB1.08's planning bot plays it to its line target and finishes it.
    await selectLearner(STAR);
    const v2Star = sessionOf(before, STAR)!.state;
    await press(/Continue saved Reef Builder round/);
    expect(botLive!.state.level).toBe('w1-3');
    expect(botLive!.state.moves).toBe(v2Star.moves);
    expect(botLive!.state.lines).toBe(v2Star.lines);
    await act(async () => { botLive!.playAndFinish(); });
    await settle();
    await waitFor(() => !store().saving && recordOnDisk(STAR) === undefined, 2_000);
    expect(sessionOf(onDisk(), STAR)).toBeUndefined();

    // 2. Family continues w5-4 in 3D (welcome-back rocky line clear + "Free 8 fish" dare); planning bot plays to target and finishes it.
    await press(/^Map$/);
    await selectLearner(FAMILY);
    const v2Family = sessionOf(before, FAMILY)!;
    await press(/Continue saved Reef Builder round/);
    expect(botLive!.state.level).toBe('w5-4');
    expect(botLive!.state.lines).toBe(v2Family.state.lines + 1);
    expect(botLive!.state.rescued).toBe(v2Family.state.rescued + 1);
    let w54Final!: Reef3DState;
    await act(async () => { w54Final = botLive!.playAndFinish(); });
    await settle();
    await waitFor(() => !store().saving && recordOnDisk(FAMILY) === undefined, 2_000);
    expect(sessionOf(onDisk(), FAMILY)).toBeUndefined();

    // Every saved metric is equal or higher than read-before-rb.json; nothing earlier is lower.
    const after = onDisk();
    expect(previous.validArcade(after.arcade)).toBe(true);
    expect(previous.migrateArcade(after.arcade!)).toBe(after.arcade);

    // N4: assert the 4001 ("Free 8 fish") dare mark matches the fish the converted W5-4 round freed.
    expect(w54Final.rescued).toBeGreaterThanOrEqual(1);
    expect(saveAction.dareMarked(after, FAMILY, 4001)).toBe(w54Final.rescued >= 8);
    expect(actionsOf('finish').find(a => (a as { round?: string }).round === 'reef-family-w54')).toMatchObject({
      dare: 4001,
      level: 'w5-4',
      facts: { fish: w54Final.rescued },
    });

    for (const [id, was] of Object.entries(read.reef)) {
      const pAfter = progress.arcadeLearner(after.arcade, id);
      const now = progress.gameProgress(pAfter, 'reef-builder');
      expect(types.starCount(now.stars), `${id} total stars`).toBeGreaterThanOrEqual(was.stars);
      for (const [lvl, n] of Object.entries(was.game.stars)) {
        expect(now.stars[lvl as LevelId]!, `${id} ${lvl}`).toBeGreaterThanOrEqual(n!);
      }
      expect(now.best, `${id} best`).toBeGreaterThanOrEqual(was.game.best);
      expect(now.unlockedOutfits, `${id} unlockedOutfits`).toEqual(expect.arrayContaining(was.game.unlockedOutfits));
      expect(now.outfit, `${id} outfit`).toBe(was.game.outfit);
      expect(pAfter.stickers, `${id} stickers`).toEqual(expect.arrayContaining(was.stickers));
      // N6: an already-open waiting chest keeps every field (game, level, round, sticker) unchanged;
      // a previously empty chest either stays null or gains a valid new chest offer.
      if (was.chest !== null) {
        expect(pAfter.chest, `${id} chest`).toEqual(was.chest);
      } else if (pAfter.chest !== null) {
        expect(pAfter.chest, `${id} new chest`).toMatchObject({
          game: 'reef-builder',
          level: expect.any(String),
          round: expect.any(String),
          sticker: expect.any(String),
        });
      }
      const nowDares = [4000, 4001].map(slot => saveAction.dareMarked(after, id, slot));
      for (let i = 0; i < was.dares.length; i++) {
        if (was.dares[i]) expect(nowDares[i], `${id} dare ${i}`).toBe(true);
      }
    }

    // Both finished levels actually earned stars (w1-3 for Star, w5-4 for Family).
    expect(progress.gameProgress(progress.arcadeLearner(after.arcade, STAR), 'reef-builder').stars['w1-3']).toBeGreaterThanOrEqual(1);
    expect(progress.gameProgress(progress.arcadeLearner(after.arcade, FAMILY), 'reef-builder').stars['w5-4']).toBeGreaterThanOrEqual(1);

    // Every board row from read-before-rb.json keeps at least its prior score.
    const reefScores = after.arcade!.scores.filter(s => s.game === 'reef-builder');
    expect(reefScores.length).toBeLessThanOrEqual(5);
    for (const row of read.scores) {
      const nowRow = reefScores.find(s => s.name === row.name);
      expect(nowRow?.score, row.name).toBeGreaterThanOrEqual(row.score);
    }
  });
});
