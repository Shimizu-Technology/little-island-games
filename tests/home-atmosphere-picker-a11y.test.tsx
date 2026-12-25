// Sky & Weather choices tell a screen reader which sky and which weather are chosen: each choice is a radio with its
// checked state, inside a group labelled "Sky" or "Weather". A browser ignores aria-selected on a button, so the old
// button with only `selected` said nothing about the choice on the web.
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AtmospherePicker } from '../src/home/AtmospherePicker';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';

const platform = vi.hoisted(() => ({ OS: 'ios' as 'ios' | 'web' }));
vi.mock('react-native', () => ({
  View: 'View', Image: 'Image', Pressable: 'Pressable', Text: 'Text',
  Platform: { get OS() { return platform.OS; }, select: (o: Record<string, unknown>) => o[platform.OS] ?? o.default },
  StyleSheet: { create: (s: object) => s, flatten: (s: unknown) => s },
}));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', G: 'G', Path: 'Path' }));
vi.mock('../src/ui/Sheet', () => ({ Sheet: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../src/ui/Text', () => ({ Text: 'Text' }));

let root: ReturnType<typeof TestRenderer.create> | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); platform.OS = 'ios'; });
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

const mount = async (atmosphere: Atmosphere, onChange = vi.fn()) => {
  await act(async () => {
    root = TestRenderer.create(<AtmospherePicker atmosphere={atmosphere} rounds={0} grownUp={false} onChange={onChange} onApply={() => {}} onDecorate={() => {}} onClose={() => {}} />);
  });
  return onChange;
};
const group = (label: string) => root!.root.find(n => String(n.type) === 'View' && n.props.accessibilityRole === 'radiogroup' && n.props.accessibilityLabel === label);
const radios = (g: ReactTestInstance) => g.findAll(n => String(n.type) === 'Pressable');

it('each sky and weather choice is a radio in its labelled group, and only the chosen ones are checked', async () => {
  await mount({ timeOfDay: 'night', weather: 'rain' });
  const sky = radios(group('Sky')), weather = radios(group('Weather'));
  expect(sky).toHaveLength(timesOfDay.length);
  expect(weather).toHaveLength(weatherKinds.length);
  for (const r of [...sky, ...weather]) expect(r.props.accessibilityRole).toBe('radio');
  const checked = (rs: ReactTestInstance[]) => rs.filter(r => r.props.accessibilityState.checked).map(r => r.props.accessibilityLabel);
  expect(checked(sky)).toEqual(['Night']);
  expect(checked(weather)).toEqual(['Rain']);
  // selected (iOS, Android) and aria-checked (web) say the same thing.
  for (const r of [...sky, ...weather]) {
    expect(r.props.accessibilityState.selected).toBe(r.props.accessibilityState.checked);
    expect(r.props['aria-checked']).toBe(r.props.accessibilityState.checked);
  }
});

it('choosing a sky changes only the sky, and Space chooses on the web', async () => {
  const onChange = await mount({ timeOfDay: 'day', weather: 'clear' });
  const sunset = radios(group('Sky')).find(r => r.props.accessibilityLabel === 'Sunset')!;
  await act(async () => { sunset.props.onPress(); });
  expect(onChange).toHaveBeenLastCalledWith({ timeOfDay: 'sunset', weather: 'clear' });
  expect(sunset.props.onKeyDown).toBeUndefined();
  await act(async () => { root!.unmount(); });
  platform.OS = 'web';
  const onWeb = await mount({ timeOfDay: 'day', weather: 'clear' });
  const snow = radios(group('Weather')).find(r => r.props.accessibilityLabel === 'Snow')!;
  const preventDefault = vi.fn();
  await act(async () => { snow.props.onKeyDown({ key: ' ', preventDefault }); });
  expect(preventDefault).toHaveBeenCalled();
  expect(onWeb).toHaveBeenLastCalledWith({ timeOfDay: 'day', weather: 'snow' });
  await act(async () => { snow.props.onKeyDown({ key: 'a', preventDefault }); });
  expect(onWeb).toHaveBeenCalledTimes(1);
});
