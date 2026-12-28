/**
 * SS1.09 (issue #608): Shell Song's saves, proved before any 3D world switches on (spec *Score, stars, saves and
 * dares*). Shell Song saves nothing in the middle of a round, so only finished rounds reach the family save.
 *
 * The saves are `tests/fixtures/song-saves/`: the 3.0.0 (28) family build's, and `program/4.0`'s at d07ed6d0 (README.md
 * there). `read-before-song.json` records what `program/4.0` read from each, written once on the base, before any
 * SS1.09 change, by running this file with SONG_RECORD set to its path. It is never regenerated. Every name in them is
 * made up.
 *
 * Each test runs at the three stages of the switch: `SONG_3D` empty (the entry as it ships), the checkpoint (World 1
 * and Free Play) and every world. The test supplies its switch with `withSong3D(entry, { on })`, as
 * `tests/song-off-switch.test.ts` does, and its own minimal boards (`tests/helpers/song-save-board.ts`), never the real
 * 3D board: a level the switch turns on plays the pure 3D engines, and a level it leaves off plays today's 2D engine
 * from the state today's entry builds. Both report through the real screen's save path (`onEnd`, `onResult`, `Store`).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactTestInstance, ReactTestRenderer } from 'react-test-renderer';
import type { ArcadeBoardProps, ArcadePlay } from '../src/arcade/plays';
import type { ArcadeAction } from '../src/arcade/progress';
import type { WorldId } from '../src/arcade/types';
import type { Save } from '../src/state/validation';
import type { ArcadeLearningCredit } from '../src/state/arcadeLearningAction';
import type { SongPlan } from './helpers/song-save-board';
import type { SongView } from './helpers/song-saves-view';
import type { Song3DClock } from '../src/arcade/games/shell-song/play/run';

const app = vi.hoisted(() => ({ actions: [] as unknown[], credits: [] as unknown[], reader: false }));

vi.mock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set() }));
vi.mock('../src/state/storage', async () => ({ storage: (await import('./helpers/reef-family-disk')).familyStorage }));
vi.mock('../src/arcade/saveAction', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/saveAction')>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => { app.actions.push(args[1]); return real.applyArcadeAction(...args); } };
});
vi.mock('../src/state/arcadeLearningAction', async importOriginal => {
  const real = await importOriginal<typeof import('../src/state/arcadeLearningAction')>();
  return { ...real, applyArcadeLearning: (...args: Parameters<typeof real.applyArcadeLearning>) => { app.credits.push(args[1]); return real.applyArcadeLearning(...args); } };
});
// Today's 2D board, as a minimal test board that plays today's 2D engine.
vi.mock('../src/arcade/games/shell-song/View', async () => ({ SongBoard: (await import('./helpers/song-save-board')).TestSongBoard2D }));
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
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace: () => {}, push: () => {} }, useNavigation: () => navigation, useLocalSearchParams: () => ({ game: 'shell-song' }) }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('expo-haptics', () => ({ selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => app.reader, announce: () => {} }));
vi.mock('../src/arcade/games/shell-song/play/Surface', () => ({ Song3DSurface: () => null }));
vi.mock('../src/arcade/games/shell-song/scene/Stage3D', async () => {
  const { useLayoutEffect } = await import('react');
  // The board stops passing onFirstDraw once its first frame has drawn (#679's ready gate).
  return { Stage3D: ({ onFirstDraw }: { onFirstDraw?: () => void }) => {
    useLayoutEffect(() => { onFirstDraw?.(); }, [onFirstDraw]);
    return null;
  } };
});
vi.mock('../src/learn/art/Objects', () => ({ PictureObject: () => null }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/arcade/RenderSpike', () => ({ RenderSpike: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: 'Companion' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander', IslanderDesk: 'IslanderDesk' }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: 'PlayScene' }));
// Shell Song's "Show me" is the shared teaching page: here, only its play button.
vi.mock('../src/arcade/Teaching', async () => {
  const { createElement } = await import('react');
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement('Pressable', { onPress: onPlay, accessibilityLabel: 'I’m ready' }) };
});
// These journeys go through the real sheet frame and play the round. The lesson's stage and audio have their own tests.
vi.mock('../src/arcade/games/shell-song/play/ShowMe', () => ({ SongLesson: () => null }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', async importOriginal => ({ ...await importOriginal<typeof import('../src/arcade/loop')>(), useArcadeForeground: () => true }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/games/lagoon-run/three/Board3D', () => ({ Board3D: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

const React = await import('react');
const h = React.createElement;
const { act, create } = await import('react-test-renderer');
const { family } = await import('./helpers/reef-family-disk');
const { sleep, until } = await import('./helpers/reef-store');
const { boards, resetBoards, TestSongBoard3D, play3D, engine3D } = await import('./helpers/song-save-board');
const { songView, learnerId, expectOnlyRises, SONG_DARES } = await import('./helpers/song-saves-view');
const Arcade = (await import('../src/app/arcade')).default;
const { arcadePlays } = await import('../src/arcade/plays');
const { withSong3D } = await import('../src/arcade/games/shell-song/play/entry');
const { Song3DBoard, SONG3D_RESUME_LEAD_MS } = await import('../src/arcade/games/shell-song/play/Board3D');
const { measureText, hostsById } = await import('./helpers/song-3d-mounted');
const { SONG_3D } = await import('../src/arcade/games/shell-song/play/choose');
const { song3DLevel, song3DLevels } = await import('../src/arcade/games/shell-song/song/levels3d');
const { StoreProvider, useStore } = await import('../src/state/Store');
const progress = await import('../src/arcade/progress');
const types = await import('../src/arcade/types');
const profiles = await import('../src/state/profiles');
const validation = await import('../src/state/validation');
/** Today's arcade save rules, bundled from `program/4.0` before SS1.09 (README.md). */
const previous = await import('./fixtures/song-saves/previous-rules.mjs');

const fixture = (name: string) => readFileSync(new URL(`./fixtures/song-saves/${name}`, import.meta.url), 'utf8');
const OLD = 'family-3.0.0-28.json', NOW = 'program-4.0-d07ed6d0.json';
const SAVES = [OLD, NOW] as const;
const RECORD = 'read-before-song.json';
type Read = { view: SongView; players: unknown; learning: string; held: string; encoded: string; stored: string; storedUnchanged: boolean; writes: number; preserved: number };
const BEFORE = (): Record<string, Read> => JSON.parse(fixture(RECORD));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** A save's revision id is made at random when a write or upgrade happens, so it is left out of every comparison. */
const lessRevision = (raw: string) => { const id = JSON.parse(raw).saveRevision; return id ? raw.split(id).join('') : raw; };
const PRODUCTION = arcadePlays['shell-song'];
type On = readonly (WorldId | 'endless')[];
/** The three stages of the switch: empty, the checkpoint, and every world. */
const STAGES: [string, On | null][] = [['SONG_3D empty', null], ['the checkpoint', ['w1', 'endless']], ['every world', [...types.worldIds, 'endless']]];
const where = (level: ArcadeBoardProps['level']) => (level === 'endless' ? 'endless' : level.world);
/** The entry for a stage: the isolated 2D one, or `withSong3D` with the test's switch and its minimal 3D board. */
function entryFor(on: On | null): ArcadePlay {
  if (!on) return PRODUCTION;
  const wrapped = withSong3D(PRODUCTION, { on: new Set(on) });
  return { ...wrapped, Board: p => (on.includes(where(p.level)) ? h(TestSongBoard3D, p) : PRODUCTION.Board(p)) };
}
const boardFor = (on: On | null, at: WorldId | 'endless') => (on?.includes(at) ? '3d' : '2d');

// ---------------------------------------------------------------------------------------------------------------------
// Mounting the arcade route, as the app does, and acting as a child.

let root: ReactTestRenderer | undefined;
const seen: { store?: ReturnType<typeof useStore> } = {};
function Probe() { const s = useStore(); React.useLayoutEffect(() => { seen.store = s; }, [s]); return null; }
const store = () => seen.store!;
const waitFor = async (done: () => boolean, limit = 6_000) => { await until(done, limit); expect(done(), 'waited for').toBe(true); };
const settle = (ms = 30) => act(async () => { await sleep(ms); });
async function launch(on: On | null, entry = entryFor(on)) {
  arcadePlays['shell-song'] = entry;
  seen.store = undefined;
  await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe))); });
  await waitFor(() => !!seen.store?.ready);
  await settle();
}
async function loadOnly() {
  seen.store = undefined;
  await act(async () => { root = create(h(StoreProvider, null, h(Probe))); });
  await waitFor(() => !!seen.store?.ready);
  await settle(60);
}
async function close() { if (root) { const r = root; root = undefined; await act(async () => { r.unmount(); }); } }
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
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
const onDisk = () => JSON.parse(family.raw!) as Save;
const actionsOf = (type: ArcadeAction['type']) => app.actions.filter(a => (a as { type: string }).type === type) as ArcadeAction[];

/**
 * One round on the screen, from the level map to its saved result: the board on screen plays `plan`, and reports it
 * once more, as a board might. Returns the finish actions that reached the save and the learning credits.
 */
async function round(learner: string, at: string, plan: SongPlan, { dare, helper }: { dare?: string; helper?: boolean } = {}) {
  await selectLearner(learner);
  if (at === 'endless') await pickFreePlay(); else await pickLevel(at);
  if (dare) await flip(new RegExp(`^Dare: ${dare}`), true);
  if (helper !== undefined) await flip(/^Helper$/, helper);
  const before = app.actions.length, credits = app.credits.length;
  await startRound();
  expect(boards.live?.level, at).toBe(at);
  // Shell Song saves nothing in the middle of a round: no session, and the save is as it was when the round began.
  expect(actionsOf('save-round'), at).toEqual([]);
  expect(Object.values(store().save.arcade!.people).every(p => !Object.hasOwn(p, 'session')), at).toBe(true);
  let played!: ReturnType<NonNullable<typeof boards.live>['play']>;
  await act(async () => { played = boards.live!.play(plan); });
  await settle();
  await act(async () => { boards.live?.report(); });
  await waitFor(() => !store().saving, 2_000);
  await settle(40);
  const sent = app.actions.slice(before).filter(a => (a as { type: string }).type === 'finish') as Extract<ArcadeAction, { type: 'finish' }>[];
  return { played, sent, credits: app.credits.slice(credits) as ArcadeLearningCredit[] };
}

function controlledClock() {
  let now = 0;
  const timers = new Map<() => void, number>();
  const clock: Song3DClock = {
    now: () => now,
    later: (fn, ms) => { timers.set(fn, now + ms); return fn; },
    cancel: fn => { timers.delete(fn as () => void); },
  };
  function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      const next = [...timers].filter(([, at]) => at <= end).sort((a, b) => a[1] - b[1])[0];
      if (!next) break;
      const [fn, at] = next;
      timers.delete(fn);
      now = at;
      fn();
    }
    now = end;
  }
  return { clock, advance };
}

async function realWordRound(learner: string, lit: readonly number[] = [], helperAt?: 'launch' | 'pause') {
  app.reader = true;
  const { clock, advance } = controlledClock();
  const entry = withSong3D(PRODUCTION, {
    on: new Set(['learn']),
    Board3D: p => h(Song3DBoard, { ...p, clock }),
  });
  await launch(null, entry);
  await selectLearner(learner);
  await pickLevel('learn-3');
  if (helperAt === 'launch') await flip(/^Helper$/, true);
  if (helperAt === 'pause') expect(store().save.arcade!.people[learner].helper).toBe(false);
  await startRound();
  expect(actionsOf('save-round')).toEqual([]);
  const tree = root!;
  if (helperAt === 'launch') expect(tree.root.findByType(Song3DBoard).props.helper).toBe(true);
  measureText(tree);
  const tap = async (slot: number) => {
    const [shell] = hostsById(tree, `song3d-reader-shell-${slot}`);
    await act(async () => shell.props.onPress());
  };
  await act(async () => advance(2_400 + 3 * 3_200));
  for (const slot of [0, 1, 2]) {
    if (lit.includes(slot)) {
      await tap((slot + 1) % 3);
      await act(async () => advance(480 + 1_900));
    }
    await tap(slot);
    await act(async () => advance(300));
    if (slot === 0 && helperAt === 'pause') {
      await press(/^Pause$/);
      await flip(/^Helper$/, true);
      expect(tree.root.findByType(Song3DBoard).props.helper).toBe(true);
      await press(/^Resume play$/);
      await act(async () => advance(SONG3D_RESUME_LEAD_MS));
    }
  }
  const pictures = hostsById(tree, /^song3d-picture-\d$/);
  expect(pictures).toHaveLength(3);
  const correct = pictures.find(picture => picture.props.accessibilityLabel === `Word picture: ${song3DLevel('learn-3').word}`);
  expect(correct).toBeDefined();
  await act(async () => correct!.props.onPress());
  await act(async () => advance(2_000));
  await waitFor(() => !store().saving);
  await settle();
  const finishes = actionsOf('finish') as Extract<ArcadeAction, { type: 'finish' }>[];
  expect(finishes).toHaveLength(1);
  return finishes[0];
}

function saveWithStableIds(save: Save, round?: string): Save {
  const raw = JSON.stringify(save);
  const revision = save.saveRevision ? raw.split(save.saveRevision).join('tested-revision') : raw;
  return JSON.parse(round ? revision.split(round).join('tested-round') : revision) as Save;
}

/** Compare the persisted changes even when they occur outside Shell Song's own save keys. */
function saveDiff(before: unknown, after: unknown, path = ''): Record<string, unknown> {
  if (JSON.stringify(before) === JSON.stringify(after)) return {};
  const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!record(before) || !record(after)) return { [path]: after };
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.assign({}, ...[...keys].map(key => saveDiff(before[key], after[key], path ? `${path}.${key}` : key)));
}

/** After every round: today's save rules accept what was written, nothing unknown and no mid-round session is in it. */
function written(label: string) {
  const saved = onDisk();
  expect(previous.validArcade(saved.arcade), `${label}: today's rules accept the written save`).toBe(true);
  expect(previous.migrateArcade(saved.arcade!), `${label}: and have nothing to migrate`).toBe(saved.arcade);
  expect(() => validation.parseSave(family.raw!), label).not.toThrow();
  for (const [id, p] of Object.entries(saved.arcade!.people)) expect(Object.hasOwn(p, 'session'), `${label}: ${id} session`).toBe(false);
  expect(actionsOf('save-round'), label).toEqual([]);
  return saved;
}

/** Everything the Store reads from a stored save, and what it stores: `read-before-song.json` holds this for each fixture. */
async function read(name: string): Promise<Read> {
  const raw = fixture(name);
  family.reset(raw);
  await loadOnly();
  const save = store().save;
  expect(store().recovery).toBeNull();
  const out = {
    view: songView(save),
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

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('__DEV__', false);
  Object.assign(app, { actions: [], credits: [], reader: false });
  resetBoards();
  family.reset(fixture(NOW));
});
afterEach(async () => {
  try { await close(); } finally {
    arcadePlays['shell-song'] = PRODUCTION;
    vi.unstubAllGlobals();
  }
});

// ---------------------------------------------------------------------------------------------------------------------

describe('saves from before the 3D shore', () => {
  it('are read exactly as the build before Shell Song 3D read them', async () => {
    const got: Record<string, Read> = {};
    for (const name of SAVES) got[name] = await read(name);
    if (process.env.SONG_RECORD) writeFileSync(process.env.SONG_RECORD, `${JSON.stringify(got, null, 2)}\n`);
    expect(got).toEqual(BEFORE());
  });

  it.each(STAGES)('open unchanged with %s: the same stored bytes, and every star, best, outfit, sticker, chest, board row, dare mark and learning record', async (_stage, on) => {
    for (const name of SAVES) {
      const raw = fixture(name), before = BEFORE()[name];
      arcadePlays['shell-song'] = entryFor(on);
      // The Store reads it as the base did, byte for byte: the same stored bytes, the same writes (none for the
      // program/4.0 save at rest; the 3.0.0 envelope's one upgrade), and the same values.
      expect(await read(name), name).toEqual(before);
      if (name === NOW) expect([before.storedUnchanged, before.writes], name).toEqual([true, 0]);
      family.reset(raw);
      // Then the arcade with Shell Song's map open, at this stage, for every learner. Opening it marks the visit (as
      // today); nothing a learner earned changes, and nothing is written but that.
      await launch(on);
      for (const id of Object.keys(before.view.people)) {
        await selectLearner(id);
        expect(songView(store().save), `${name} ${id}`).toEqual(before.view);
      }
      await waitFor(() => !store().saving, 2_000);
      expect(songView(onDisk()), name).toEqual(before.view);
      expect(boards.mounted, name).toEqual([]);
      expect(actionsOf('finish'), name).toEqual([]);
      await close();
    }
  });

  it('hold what the save test compares: a full five-name Shell Song board, stars in every world, both stickers, a chest, both dare marks and a learn-3 reading record', () => {
    const before = BEFORE();
    for (const name of SAVES) {
      // As this build opens it, each is a save that today's rules read as it is.
      const opened = validation.parseSave(fixture(name)).arcade!;
      expect(previous.validArcade(opened), name).toBe(true);
      expect(previous.migrateArcade(opened), name).toBe(opened);
      const learners = Object.values(before[name].view.people);
      expect(learners.some(l => l.song.outfit === 'starlight' && l.stickers.includes('singing-shell') && l.stickers.includes('star-shell')), name).toBe(true);
      expect(learners.some(l => l.song.best > 0 && l.chest), name).toBe(true);
      expect(before[name].view.scores.some(r => r.game !== 'shell-song'), name).toBe(true);
    }
    const now = before[NOW].view, pearl = Object.values(now.people).find(l => l.name === 'Pearl')!;
    expect(now.scores.filter(r => r.game === 'shell-song')).toHaveLength(5);
    for (const world of types.worldIds) expect(Object.keys(pearl.song.stars).some(id => id.startsWith(`${world}-`)), world).toBe(true);
    expect(pearl.song.outfit).toBe('starlight');
    expect(pearl.song.best).toBe(Math.max(...now.scores.filter(r => r.game === 'shell-song').map(r => r.score)));
    expect(pearl.chest).toMatchObject({ game: 'shell-song' });
    expect(pearl.dares).toEqual([true, true]);
    const learn3 = PRODUCTION.learningSkill(PRODUCTION.level('learn-3'))!;
    expect(pearl.learning!.notes[`which-one:easy:${learn3.skill}`].independent).toBeGreaterThan(0);
    expect(SONG_DARES.map(d => [d.level, d.title, d.fact, d.at, d.value])).toEqual([['w1-6', 'Listen-only song', 'replays', 'most', 0], ['w3-6', 'Listen-only chorus', 'replays', 'most', 0]]);
  });
});

describe('the full-board Free Play round', () => {
  it.each(STAGES)('with %s: a sixth name above the lowest row takes its place, and a round below every row changes none', async (stage, on) => {
    const before = BEFORE()[NOW], tide = learnerId(validation.parseSave(fixture(NOW)), 'Tide');
    const song = (scores: SongView['scores']) => scores.filter(r => r.game === 'shell-song'), others = (scores: SongView['scores']) => scores.filter(r => r.game !== 'shell-song');
    const lowest = song(before.view.scores).at(-1)!;
    expect(song(before.view.scores).map(r => r.name)).not.toContain('Tide');
    await launch(on);
    // Six finished songs: 2 + 3 + … + 7 taps, 10 points a tap, above the board's lowest row.
    const first = await round(tide, 'endless', { songs: 6 });
    expect(boards.mounted.at(-1)?.board, stage).toBe(boardFor(on, 'endless'));
    expect(first.sent, stage).toHaveLength(1);
    expect(first.sent[0]).toMatchObject({ level: 'endless', stars: 0, score: 270, name: 'Tide' });
    expect(first.sent[0].score).toBeGreaterThan(lowest.score);
    let saved = written(`${stage} first`), after = songView(saved);
    expect(song(after.scores)).toHaveLength(5);
    expect(song(after.scores)).toEqual([...song(before.view.scores).slice(0, -1), { game: 'shell-song', name: 'Tide', score: 270 }].sort((a, b) => b.score - a.score));
    expect(song(after.scores).map(r => r.name)).not.toContain(lowest.name);
    expect(others(after.scores)).toEqual(others(before.view.scores));
    // Free Play never awards level stars: every learner's stars are as they were, Tide's best is the round's.
    for (const [id, l] of Object.entries(before.view.people)) expect(after.people[id].song.stars, id).toEqual(l.song.stars);
    expect(after.people[tide].song.best).toBe(270);
    expectOnlyRises(before.view, after, `${stage} first`);
    const board = after.scores;
    await act(async () => { root!.root.findAll(n => typeof n.props.onPress === 'function' && /^Map$/.test(textOf(n)))[0]?.props.onPress(); });
    await settle();
    // One finished song, 20 points: below every row, so no row changes, and Tide's best stays.
    const second = await round(tide, 'endless', { songs: 1 });
    expect(second.sent).toHaveLength(1);
    expect(second.sent[0]).toMatchObject({ level: 'endless', stars: 0, score: 20 });
    expect(Math.min(...song(board).map(r => r.score))).toBeGreaterThan(20);
    saved = written(`${stage} second`); after = songView(saved);
    expect(after.scores).toEqual(board);
    expect(after.people[tide].song.best).toBe(270);
    expectOnlyRises(before.view, after, `${stage} second`);
  });

  it.each(STAGES)('with %s: on the 3.0.0 (28) save, a new name joins the board and every other row stays', async (stage, on) => {
    family.reset(fixture(OLD));
    const before = BEFORE()[OLD], tide = learnerId(validation.parseSave(fixture(OLD)), 'Tide');
    await launch(on);
    const { sent } = await round(tide, 'endless', { songs: 6 });
    expect(sent).toHaveLength(1);
    const after = songView(written(stage));
    expect(after.scores).toEqual([...before.view.scores.filter(r => r.game === 'shell-song'), { game: 'shell-song', name: 'Tide', score: 270 }].sort((a, b) => b.score - a.score).concat(before.view.scores.filter(r => r.game !== 'shell-song')));
    for (const [id, l] of Object.entries(before.view.people)) expect(after.people[id].song.stars, id).toEqual(l.song.stars);
    expectOnlyRises(before.view, after, stage);
  });
});

describe('later rounds', () => {
  it.each(STAGES)('with %s: W1-6 with "Listen-only song" and two slips saves once, with 1 star, and earns the dare mark', async (stage, on) => {
    const before = BEFORE()[NOW], board = boardFor(on, 'w1');
    const fam = before.view.people.family;
    expect(fam.dares[0]).toBe(false);
    expect(fam.song.stars['w1-6']).toBeUndefined();
    await launch(on);
    const { played, sent } = await round('family', 'w1-6', { slips: { 0: 2 } }, { dare: 'Listen-only song' });
    expect(boards.mounted.at(-1)?.board, stage).toBe(board);
    expect(sent, stage).toHaveLength(1);
    // Two slips on one song: the guide played it with the child, so the 3D round reports helped. The 2D game marks
    // no help for a slip, as today.
    expect(sent[0]).toMatchObject({ level: 'w1-6', stars: 1, dare: SONG_DARES[0].slot, helped: board === '3d', facts: { replays: 0 } });
    expect(played.result).toMatchObject({ cleared: true, stars: 1 });
    expect(played.helped).toBe(board === '3d');
    const after = songView(written(stage)), now = after.people.family;
    expect(now.dares).toEqual([true, false]);
    // The same games["shell-song"]: every star it had, and W1-6's one star.
    expect(now.song.stars).toEqual({ ...fam.song.stars, 'w1-6': 1 });
    expect(now.song.best).toBe(Math.max(fam.song.best, sent[0].score));
    expect(Object.keys(now.games)).toEqual(Object.keys(fam.games));
    expectOnlyRises(before.view, after, stage);
  });

  it.each(STAGES)('with %s: learn-3 with one sound lit records independent reading credit', async (stage, on) => {
    const before = BEFORE()[NOW], pearl = learnerId(validation.parseSave(fixture(NOW)), 'Pearl'), board = boardFor(on, 'learn');
    const skill = PRODUCTION.learningSkill(PRODUCTION.level('learn-3'))!.skill, key = `which-one:easy:${skill}`;
    const note = before.view.people[pearl].learning!.notes[key];
    await launch(on);
    // In 3D one lit sound position is still the child's own reading. The 2D game has no lit sounds: its own reading
    // is a round with no wrong tap.
    const { sent, credits } = await round(pearl, 'learn-3', board === '3d' ? { lit: [1] } : {});
    expect(boards.mounted.at(-1)?.board, stage).toBe(board);
    if (board === '3d') expect(boards.played.at(-1)!.events.filter(e => e.kind === 'cue')).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ level: 'learn-3', stars: 3 });
    expect(credits).toEqual([expect.objectContaining({ level: 'learn-3', skill, helped: false, round: sent[0].round })]);
    const after = songView(written(stage)), now = after.people[pearl].learning!.notes[key];
    expect(now.independent).toBe(note.independent + 1);
    expect(now.helped).toBe(note.helped);
    expect(now.rounds).toEqual([...note.rounds, sent[0].round]);
    expectOnlyRises(before.view, after, stage);
  });

  it.each(STAGES)('with %s: learn-3 with two sounds lit records practice and leaves the earlier reading record untouched', async (stage, on) => {
    const before = BEFORE()[NOW], pearl = learnerId(validation.parseSave(fixture(NOW)), 'Pearl'), board = boardFor(on, 'learn');
    const skill = PRODUCTION.learningSkill(PRODUCTION.level('learn-3'))!.skill, key = `which-one:easy:${skill}`;
    const note = before.view.people[pearl].learning!.notes[key];
    await launch(on);
    // In 3D two lit positions count as practice. In 2D a wrong tap in Sound a Word does, as today.
    const { sent, credits } = await round(pearl, 'learn-3', board === '3d' ? { lit: [0, 1] } : { lit: [0] });
    expect(boards.mounted.at(-1)?.board, stage).toBe(board);
    if (board === '3d') expect(boards.played.at(-1)!.events.filter(e => e.kind === 'cue')).toHaveLength(2);
    expect(sent).toHaveLength(1);
    // Sound a Word finishes with 3 stars in 3D, whatever was used; the 2D game gives 2 for its one wrong tap, as today.
    expect(sent[0]).toMatchObject({ level: 'learn-3', stars: board === '3d' ? 3 : 2 });
    expect(credits).toEqual([expect.objectContaining({ level: 'learn-3', skill, helped: true, round: sent[0].round })]);
    const after = songView(written(stage)), now = after.people[pearl].learning!.notes[key];
    // The earlier reading record: its independent count, days and rounds, exactly as they were.
    expect({ independent: now.independent, days: now.days, rounds: now.rounds }).toEqual({ independent: note.independent, days: note.days, rounds: note.rounds });
    expect(now.helped).toBe(note.helped + 1);
    expect(now.items).toEqual([...note.items, `${sent[0].round}:arcade-level`]);
    expectOnlyRises(before.view, after, stage);
  });
});

describe('real 3D Sound a Word saves', () => {
  function learningFixture() {
    const save = validation.parseSave(fixture(NOW));
    const skill = PRODUCTION.learningSkill(PRODUCTION.level('learn-3'))!.skill;
    const key = `which-one:easy:${skill}`;
    const learner = save.learning!.people.find(person => person.notes[key]?.independent)!;
    return { save, skill, key, learner };
  }

  function expectPractice(finish: Awaited<ReturnType<typeof realWordRound>>, label: string) {
    const { skill, key, learner } = learningFixture();
    const earlier = learner.notes[key];
    expect(finish).toMatchObject({ level: 'learn-3', stars: 3 });
    expect(app.credits).toEqual([expect.objectContaining({ skill, helped: true, round: finish.round })]);
    const after = written(label);
    const next = after.learning!.people.find(person => person.id === learner.id)!.notes[key];
    expect(next.independent).toBe(earlier.independent);
    expect(next.days).toEqual(earlier.days);
    expect(next.rounds).toEqual(earlier.rounds);
    expect(next.items.slice(0, earlier.items.length)).toEqual(earlier.items);
    expect(next.helped).toBe(earlier.helped + 1);
    expect(next.items).toHaveLength(earlier.items.length + 1);
    expect(next.items.at(-1)).toBe(`${finish.round}:arcade-level`);
    return after;
  }

  async function compare2D(plan: SongPlan, helper?: boolean) {
    const { save, learner } = learningFixture();
    await launch(null);
    const { sent, credits } = await round(learner.id, 'learn-3', plan, { helper });
    expect(sent).toHaveLength(1);
    expect(credits).toEqual([expect.objectContaining({ helped: true })]);
    const diff = saveDiff(saveWithStableIds(save), saveWithStableIds(written('2D practice'), sent[0].round));
    await close();
    family.reset(fixture(NOW));
    app.actions.length = 0;
    app.credits.length = 0;
    resetBoards();
    return diff;
  }

  it('records one lit position as independent reading on the real board', async () => {
    const { save, skill, key, learner } = learningFixture();
    const note = learner.notes[key];
    const finish = await realWordRound(learner.id, [1]);
    expect(finish).toMatchObject({ level: 'learn-3', stars: 3 });
    expect(app.credits).toEqual([expect.objectContaining({ skill, helped: false, round: finish.round })]);
    const after = written('3D independent reading');
    const next = after.learning!.people.find(person => person.id === learner.id)!.notes[key];
    expect(next.independent).toBe(note.independent + 1);
    expect(next.helped).toBe(note.helped);
    expect(next.rounds).toEqual([...note.rounds, finish.round]);
    expectOnlyRises(songView(save), songView(after), '3D independent reading');
  });

  it('adds practice after two lit positions with exactly the 2D save changes', async () => {
    const { save, learner } = learningFixture();
    const before = saveWithStableIds(save);
    const diff2D = await compare2D({ lit: [0] });
    const finish = await realWordRound(learner.id, [0, 1]);
    const after = expectPractice(finish, '3D practice');
    expect(saveDiff(before, saveWithStableIds(after, finish.round))).toStrictEqual(diff2D);
  });

  it('saves practice with the same diff as 2D when Helper switches on from Pause mid-turn', async () => {
    const { save, learner } = learningFixture();
    const diff2D = await compare2D({}, true);
    const finish = await realWordRound(learner.id, [], 'pause');
    const after = expectPractice(finish, '3D Helper from Pause');
    expect(saveDiff(saveWithStableIds(save), saveWithStableIds(after, finish.round))).toStrictEqual(diff2D);
  });

  it('saves practice when the real board starts with Helper on', async () => {
    const { learner } = learningFixture();
    const finish = await realWordRound(learner.id, [], 'launch');
    expectPractice(finish, '3D Helper at launch');
  });
});

describe('what the new build writes', () => {
  it('today\'s rules refuse a save carrying any field they don\'t know', () => {
    const v = JSON.parse(fixture(NOW)), pearl = learnerId(validation.parseSave(fixture(NOW)), 'Pearl');
    const variants: [string, (a: Record<string, any>) => void][] = [
      ['the arcade', a => { a.songRound = { level: 'w1-6' }; }],
      ['a learner', a => { a.people[pearl].songSession = { level: 'w1-6' }; }],
      ['Shell Song\'s progress', a => { a.people[pearl].games['shell-song'].rulesVersion = 3; }],
      ['a board row', a => { a.scores[0].level = 'endless'; }],
      ['a mid-round Shell Song session', a => { a.people[pearl].session = { version: 1, game: 'shell-song', round: 'song-mid', state: {} }; }],
    ];
    expect(previous.validArcade(v.arcade)).toBe(true);
    for (const [what, change] of variants) {
      const arcade = structuredClone(v.arcade);
      change(arcade);
      expect(previous.validArcade(arcade), what).toBe(false);
      expect(progress.validArcade(arcade), what).toBe(false);
    }
  });

  it('no world level ends with 0 stars, however many slips, and Free Play never earns any', () => {
    let n = 0;
    for (const level of song3DLevels) for (const slips of [0, 1, 2, 5]) {
      const word = level.kind === 'word', plan = word ? { lit: [0, 1, 2].slice(0, slips) } : { slips: Object.fromEntries(level.units.map((_, k) => [k, slips])) };
      const { result } = play3D(engine3D(level, 500 + n, n++ % 2 === 0), plan);
      // After two slips on a song the guide plays it with the child, so a song counts at most two.
      const counted = Math.min(slips, 2) * level.units.length;
      expect(result.cleared, `${level.id} ${slips}`).toBe(true);
      expect(result.stars, `${level.id} ${slips}`).toBe(word ? 3 : counted === 0 ? 3 : counted === 1 ? 2 : 1);
    }
    for (const songs of [0, 1, 6]) expect(play3D(engine3D('endless', 77 + songs, false), { songs }).result.stars).toBe(0);
    // Out of hearts too.
    expect(play3D(engine3D('endless', 91, false), { slips: { 0: 3 } }).result).toMatchObject({ outcome: 'game-over', stars: 0 });
  });

  it.each(STAGES)('with %s: every round the screen saves leaves each learner\'s best where it was or higher', async (stage, on) => {
    const before = BEFORE()[NOW], pearl = learnerId(validation.parseSave(fixture(NOW)), 'Pearl');
    // Pearl holds both stickers, Starlight and reading records, so a Free Play round that dropped any of them fails here.
    expect(before.view.people[pearl].stickers.length).toBeGreaterThan(0);
    await launch(on);
    // Pearl has the board's top score; a short Free Play round and a world round both score below her best.
    const { sent } = await round(pearl, 'endless', { songs: 2 });
    expect(boards.mounted.at(-1)?.board, stage).toBe(boardFor(on, 'endless'));
    expect(sent[0].score).toBeLessThan(before.view.people[pearl].song.best);
    let after = songView(written(`${stage} free`));
    expect(after.people[pearl].song.best).toBe(before.view.people[pearl].song.best);
    expectOnlyRises(before.view, after, `${stage} free`);
    await act(async () => { root!.root.findAll(n => typeof n.props.onPress === 'function' && /^Map$/.test(textOf(n)))[0]?.props.onPress(); });
    await settle();
    await round(pearl, 'w1-1', { slips: { 0: 1 } });
    after = songView(written(`${stage} w1-1`));
    expect(after.people[pearl].song.best).toBe(before.view.people[pearl].song.best);
    expect(after.people[pearl].song.stars['w1-1']).toBe(before.view.people[pearl].song.stars['w1-1']);
    expectOnlyRises(before.view, after, `${stage} rounds below best`);
  });
});

describe('the switch is the test\'s own', () => {
  it('an empty switch uses the exact 2D entry', () => {
    expect(SONG_3D.size).toBe(0);
    expect(withSong3D(PRODUCTION)).toBe(PRODUCTION);
    expect(entryFor(null)).toBe(PRODUCTION);
  });
});
