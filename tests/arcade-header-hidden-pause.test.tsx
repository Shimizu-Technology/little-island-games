/**
 * Issue #308: a game may hide the shared header ("hidden") only when its own board offers Pause. This walks
 * every real play entry over every level, Free Play, common phone and iPad windows and both player counts,
 * and checks each board that would play with no header.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { arcadePlays, type ArcadeBoardProps, type ArcadePlay } from '../src/arcade/plays';
import { arcadeIds, playableArcadeIds, type ArcadeLevel } from '../src/arcade/types';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({
  View: 'View', Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 844, height: 390, fontScale: 1 }),
  AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }), announceForAccessibility: () => {} },
}));
// Beach Ball's 3D board hides the header for two players and on short landscape phones in every level since the gate build (BB1.24), so
// its real board is drawn here. Only what Node cannot run stands in: the GL surface, the 3D beach and the touch area.
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => true }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ own: 'seat0' }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: () => null }));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({ BeachWorld: class { setAtmosphere() {} update() {} render() {} dispose() {} } }));
vi.mock('../src/arcade/games/fruit-splash/three/LagoonWorld', () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({ BeachSurface: () => null }));
// Fruit Splash hides the header sideways (splash p1.13), so its real stand-in board is drawn here too; only its status bar stands in.
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
// Every board below is a stub that draws nothing. A game that starts returning "hidden" therefore fails this
// file until it renders that game's real board here: replace its stub with the real module and what it needs.
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

// Beach Ball's 3D board loads lazily, so its module is loaded once here and every round below then draws it.
await import('../src/arcade/games/beach-ball/play/Board');
await import('../src/arcade/games/fruit-splash/play/Board');

/** The host view, typed for the test boards below. */
const View = 'View' as unknown as React.ComponentType<Record<string, unknown> & { children?: React.ReactNode }>;
/** Phone and iPad windows in points, each in portrait and landscape. */
const windows = [[375, 667], [390, 844], [430, 932], [744, 1133], [820, 1180]].flatMap(([w, h]) => [[w, h], [h, w]]);

/** Every level, window and player count where the entry hides the header. */
function hiddenRounds(play: ArcadePlay) {
  const rounds: { level: ArcadeLevel | 'endless'; width: number; height: number; players: 1 | 2 }[] = [];
  for (const level of [...play.levels, 'endless' as const]) for (const [width, height] of windows) for (const players of [1, 2] as const) {
    if (play.headerMode?.(level, { width, height, players }) === 'hidden') rounds.push({ level, width, height, players });
  }
  return rounds;
}

/**
 * A node a screen reader can reach: neither it nor anything above it is hidden from VoiceOver or TalkBack, and it
 * is not itself left out (`accessible={false}`) or marked disabled.
 */
function readerReaches(node: ReactTestInstance) {
  for (let n: ReactTestInstance | null = node; n; n = n.parent) {
    if (n.props.accessibilityElementsHidden || n.props.importantForAccessibility === 'no-hide-descendants' || n.props['aria-hidden']) return false;
  }
  return !node.props.disabled && !node.props.accessibilityState?.disabled && node.props.accessible !== false && node.props.importantForAccessibility !== 'no';
}

/** What is missing, for each round in which the entry hides the header: a labelled board Pause that pauses. */
async function boardPauseGaps(id: string, play: ArcadePlay) {
  const gaps: string[] = [];
  const rounds = hiddenRounds(play);
  for (const round of rounds) {
    const where = `${id} ${round.level === 'endless' ? 'endless' : round.level.id} ${round.width}x${round.height} ${round.players}P`;
    const onPause = vi.fn();
    const props: ArcadeBoardProps = {
      level: round.level, seed: 1, helper: false, active: true, outfit: 'classic' as ArcadeBoardProps['outfit'], debug: false,
      onResult() {}, onEnd() {}, onTone() {}, onSay: () => false, width: round.width, height: round.height, overlayTop: 0, scores: [],
      family: { mode: round.players === 2 ? 'together' : 'solo', strength: 'gentle', names: ['Player One', 'Player Two'] }, onPause,
    };
    let root: TestRenderer.ReactTestRenderer | undefined;
    await act(async () => { root = TestRenderer.create(React.createElement(play.Board, props)); });
    // A board that loads lazily, as Beach Ball's 3D board does, is drawn once its module has loaded.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    const pauses = root!.root.findAll(n => typeof n.type === 'string' && n.props.accessibilityRole === 'button' && /pause/i.test(String(n.props.accessibilityLabel ?? '')) && readerReaches(n));
    if (!pauses.length) gaps.push(`${where}: no Pause button a screen reader can reach`);
    else {
      await act(async () => { (pauses[0].props.onPress ?? pauses[0].props.onClick)?.(); });
      if (!onPause.mock.calls.length) gaps.push(`${where}: its Pause does not call onPause`);
    }
    await act(async () => { root!.unmount(); });
  }
  return { rounds: rounds.length, gaps };
}

const testEntry = (Board: ArcadePlay['Board']): ArcadePlay => ({ ...arcadePlays['reef-builder'], headerMode: () => 'hidden', Board });

describe('a hidden header always leaves a Pause on the board', () => {
  it('every real game whose header can be hidden offers a reachable, labelled Pause on its board', async () => {
    // Every playable game has an entry; a switched-off game's early entry is checked here too.
    for (const id of playableArcadeIds) expect(arcadePlays[id], id).toBeDefined();
    for (const key of Object.keys(arcadePlays)) expect(arcadeIds as readonly string[]).toContain(key);
    const gaps: string[] = [];
    for (const [id, play] of Object.entries(arcadePlays)) gaps.push(...(await boardPauseGaps(id, play)).gaps);
    expect(gaps).toEqual([]);
  });

  it('fails a test entry that hides the header with no Pause on its board', async () => {
    const result = await boardPauseGaps('test', testEntry(() => <View/>));
    expect(result.rounds).toBeGreaterThan(0);
    expect(result.gaps).toHaveLength(result.rounds);
    expect(result.gaps[0]).toMatch(/no Pause button a screen reader can reach/);
  });

  it('fails a board Pause that has no label, is hidden from or left out for the screen reader, is disabled, or does not pause', async () => {
    const unlabelled = await boardPauseGaps('test', testEntry(p => <View><View accessibilityRole="button" onPress={p.onPause}/></View>));
    const hidden = await boardPauseGaps('test', testEntry(p => <View accessibilityElementsHidden><View accessibilityRole="button" accessibilityLabel="Pause" onPress={p.onPause}/></View>));
    const inert = await boardPauseGaps('test', testEntry(() => <View accessibilityRole="button" accessibilityLabel="Pause" onPress={() => {}}/>));
    const leftOut = await boardPauseGaps('test', testEntry(p => <View accessible={false} accessibilityRole="button" accessibilityLabel="Pause" onPress={p.onPause}/>));
    const disabled = await boardPauseGaps('test', testEntry(p => <View accessibilityState={{ disabled: true }} accessibilityRole="button" accessibilityLabel="Pause" onPress={p.onPause}/>));
    for (const result of [unlabelled, hidden, inert, leftOut, disabled]) expect(result.gaps).toHaveLength(result.rounds);
    for (const result of [leftOut, disabled]) expect(result.gaps[0]).toMatch(/no Pause button a screen reader can reach/);
    expect(inert.gaps[0]).toMatch(/does not call onPause/);
  });

  it('passes a test entry whose board draws a labelled Pause that calls onPause', async () => {
    const result = await boardPauseGaps('test', testEntry(p => <View><View accessibilityRole="button" accessibilityLabel="Pause" onPress={p.onPause}/></View>));
    expect(result.rounds).toBeGreaterThan(0);
    expect(result.gaps).toEqual([]);
  });
});
