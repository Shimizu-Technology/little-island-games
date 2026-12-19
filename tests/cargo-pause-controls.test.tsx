/**
 * CC1.19 (#257): the Pause sheet's "Show buttons" switch and "Drag feel" choice in a 3D Canoe Cargo
 * round, saved through the real Store's existing settings path (CC1.01's `showCargoButtons` and
 * `cargoDragFeel`), and the board reading them back. World 1 and Free Play are switched on with a set
 * of this test's own; this file empties the exported CARGO_3D as it loads, and with it empty no Pause sheet changes.
 */
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cargoLevel, cargoLevels } from '../src/arcade/games/canoe-cargo/engine';
import { CARGO_3D, cargo3DLevel } from '../src/arcade/games/canoe-cargo/play/choose';
import { withCargo3D } from '../src/arcade/games/canoe-cargo/play/entry';
import { CargoPauseExtra } from '../src/arcade/games/canoe-cargo/play/lazy';
import { CargoPauseControls } from '../src/arcade/games/canoe-cargo/play/pauseControls';
import { CargoSavedBoard } from '../src/arcade/games/canoe-cargo/play/SavedBoard';
import type { ArcadePlay } from '../src/arcade/plays';
import type { ArcadeLevel } from '../src/arcade/types';
import { encodeSave, migrateProfiles } from '../src/state/profiles';
import { StoreProvider, useStore } from '../src/state/Store';
import { emptySave } from '../src/state/validation';
import { restoreCargoSwitch } from './helpers/cargo-switch';

const db = vi.hoisted(() => ({ raw: null as string | null, writes: 0 }));
const boards = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; db.writes++; },
    preserve: async () => {},
    readDrafts: async () => [],
    writeDraft: async () => { db.writes++; },
    discardSession: async () => { db.writes++; },
  },
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'web' }, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
afterAll(restoreCargoSwitch);
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ C: { paper: '#FFF', line: '#EEE', ink: '#111' }, PressableScale: 'PressableScale', Copy: 'Copy', ToggleRow: 'ToggleRow' }));
vi.mock('../src/arcade/games/canoe-cargo/play/PauseMeter', () => ({ CargoPauseMeter: 'CargoPauseMeter' }));
vi.mock('../src/arcade/games/canoe-cargo/play/Board', () => ({
  CargoBoard3D: (p: Record<string, unknown>) => {
    boards.push(p);
    return null;
  },
}));

const ON = new Set(['w1', 'endless'] as const);
const W1 = cargo3DLevel(cargoLevel('w1-3'), ON)!;

let store: ReturnType<typeof useStore>, root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe({ children }: { children?: React.ReactNode }) {
  const s = useStore();
  useLayoutEffect(() => { store = s; }, [s]);
  return <>{s.ready ? children : null}</>;
}
async function open(children: React.ReactNode, raw = db.raw ?? encodeSave(migrateProfiles(emptySave()))) {
  db.raw = raw;
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe>{children}</Probe></StoreProvider>); });
  expect(store.ready).toBe(true);
}
async function close() { await act(async () => { root?.unmount(); root = undefined; }); }
const settings = () => JSON.parse(db.raw!).settings as Record<string, unknown>;
const byType = (type: string): ReactTestInstance[] => root!.root.findAll((n) => n.type === type);
const chips = () => byType('PressableScale');
/** The stops a screen reader hears as chosen, on a phone (the accessibility state) and in a browser (aria-checked, which alone reaches the page). */
const chosen = () => chips().filter((c) => {
  expect(c.props.accessibilityRole).toBe('radio');
  expect(c.props['aria-checked']).toBe(c.props.accessibilityState.checked);
  return c.props['aria-checked'] === true;
}).map((c) => c.props.accessibilityLabel);

beforeEach(() => {
  Object.assign(db, { raw: null, writes: 0 });
  boards.length = 0;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

describe('the default switch, emptied for this file', () => {
  it('shows the 3D controls on no level\'s Pause sheet while it is empty', async () => {
    expect(CARGO_3D.size).toBe(0);
    await open(<>{[...cargoLevels, 'endless' as const].map((l, i) => <CargoPauseControls key={i} level={l as ArcadeLevel | 'endless'}/>)}</>);
    expect(byType('ToggleRow')).toEqual([]);
    expect(chips()).toEqual([]);
  });
});

describe('the Pause sheet of a 3D round', () => {
  it('shows "Show buttons" off and "Drag feel" on Standard for a save without them, then the frame meter', async () => {
    // A save the store has already settled, so any write below would be the sheet's own.
    await open(null);
    await close();
    db.writes = 0;
    expect(settings()).not.toHaveProperty('showCargoButtons');
    expect(settings()).not.toHaveProperty('cargoDragFeel');
    await open(<CargoPauseControls level={W1} on={ON}/>);
    const [toggle] = byType('ToggleRow');
    expect(toggle.props.label).toBe('Show buttons');
    expect(toggle.props.value).toBe(false);
    expect(chips().map((c) => c.props.accessibilityLabel)).toEqual(['Gentle 0.80×', 'Standard 1.00×', 'Snappy 1.25×']);
    expect(chosen()).toEqual(['Standard 1.00×']);
    const group = root!.root.findAll((n) => n.props.accessibilityRole === 'radiogroup' && n.props.accessibilityLabel === 'Drag feel');
    expect(group).toHaveLength(1);
    // The three chips wrap onto a second line at large text sizes rather than running off the sheet.
    expect(group[0].props.style).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(byType('CargoPauseMeter')).toHaveLength(1);
    // Opening the sheet writes nothing.
    expect(db.writes).toBe(0);
  });

  it('saves "Show buttons" through the store, and it stays on for the next visit', async () => {
    await open(<CargoPauseControls level="endless" on={ON}/>);
    await act(async () => byType('ToggleRow')[0].props.onChange(true));
    expect(settings().showCargoButtons).toBe(true);
    expect(byType('ToggleRow')[0].props.value).toBe(true);
    await close();
    await open(<CargoPauseControls level="endless" on={ON}/>);
    expect(byType('ToggleRow')[0].props.value).toBe(true);
    await act(async () => byType('ToggleRow')[0].props.onChange(false));
    expect(settings().showCargoButtons).toBe(false);
  });

  it('saves each Drag feel stop, keeps it for the next visit, and writes nothing for the stop already chosen', async () => {
    await open(<CargoPauseControls level={W1} on={ON}/>);
    const writes = db.writes;
    await act(async () => chips()[1].props.onPress());
    expect(db.writes).toBe(writes);
    for (const [i, feel] of [[0, 'gentle'], [2, 'snappy'], [1, 'standard']] as const) {
      await act(async () => chips()[i].props.onPress());
      expect(settings().cargoDragFeel).toBe(feel);
      expect(chosen()).toEqual([chips()[i].props.accessibilityLabel]);
    }
    await act(async () => chips()[2].props.onPress());
    await close();
    await open(<CargoPauseControls level={W1} on={ON}/>);
    expect(chosen()).toEqual(['Snappy 1.25×']);
  });

  it('chooses a Drag feel stop with Space, which a browser leaves a radio without', async () => {
    await open(<CargoPauseControls level={W1} on={ON}/>);
    const preventDefault = vi.fn();
    await act(async () => chips()[0].props.onKeyDown({ key: 'a', preventDefault }));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(chosen()).toEqual(['Standard 1.00×']);
    await act(async () => chips()[0].props.onKeyDown({ key: ' ', preventDefault }));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(chosen()).toEqual(['Gentle 0.80×']);
  });

  it('shows nothing for a level that still plays in 2D', async () => {
    await open(<><CargoPauseControls level={cargoLevel('w2-1')} on={ON}/><CargoPauseControls level={cargoLevel('learn-1')} on={ON}/></>);
    expect(byType('ToggleRow')).toEqual([]);
    expect(byType('CargoPauseMeter')).toEqual([]);
  });

  it('reaches the sheet through the wrapper\'s PauseExtra, loaded only when a 3D round pauses', async () => {
    const today = { levels: [], level: () => { throw new Error('unused'); }, speech: () => 'x', clearedTitle: 'x', learningSkill: () => null, Board: () => null as never } as unknown as ArcadePlay;
    const play = withCargo3D(today, ON);
    const Extra = play.PauseExtra!;
    await open(<Extra level={W1}/>);
    // The lazy chunk resolves.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(root!.root.findAllByType(CargoPauseExtra)).toHaveLength(1);
    expect(byType('ToggleRow')).toHaveLength(1);
    expect(chips()).toHaveLength(3);
  });
});

describe('the board reads the saved settings', () => {
  it('passes "Show buttons" and "Drag feel" to the 3D board, and follows a change made on the Pause sheet', async () => {
    const props = { level: W1, seed: 1, helper: false, active: true, outfit: 'sunhat', best: null, onResult: () => {}, onTone: () => {}, width: 390, height: 797 } as const;
    await open(<><CargoSavedBoard {...props}/><CargoPauseControls level={W1} on={ON}/></>);
    expect(boards.at(-1)).toMatchObject({ showButtons: false, dragFeel: 'standard', width: 390 });
    await act(async () => byType('ToggleRow')[0].props.onChange(true));
    await act(async () => chips()[0].props.onPress());
    expect(boards.at(-1)).toMatchObject({ showButtons: true, dragFeel: 'gentle' });
  });
});
