/**
 * What the arcade's table of games (plays.tsx) holds for the new flight. The board and the Pause
 * meter load on first use: the table is read by every game's screen and tests, and the flight's GL
 * and native modules stay out of it until a switched-on world is actually played or paused.
 */
import React from 'react';
import type { ArcadeLevel } from '../../../types';
import type { FlightBoardProps } from './Board';
import type { CanopyBoardProps } from './CanopyBoard';
import { playsFlight3D } from './choose';

type Board = typeof import('./Board');
type Canopy = typeof import('./CanopyBoard');
type Meter = typeof import('./PauseMeter');
let board: Board | null = null;
let canopy: Canopy | null = null;
let meter: Meter | null = null;
/* eslint-disable @typescript-eslint/no-require-imports -- loaded on first use, synchronously, so the first frame and tap are never late */
const loadBoard = () => (board ??= require('./Board') as Board);
const loadCanopy = () => (canopy ??= require('./CanopyBoard') as Canopy);
const loadMeter = () => (meter ??= require('./PauseMeter') as Meter);
/* eslint-enable @typescript-eslint/no-require-imports */

export function FlightBoard3D(props: FlightBoardProps) {
  const { FlightBoard3D: Live } = loadBoard();
  return <Live {...props}/>;
}
/** Number Canopy's rings (p2.10), loaded the same way once its world is switched on. */
export function CanopyBoard3D(props: CanopyBoardProps) {
  const { CanopyBoard3D: Live } = loadCanopy();
  return <Live {...props}/>;
}
/** Only a switched-on world's Pause sheet loads the meter (play/choose.ts); every other draws nothing, as today. */
export function FlightPauseMeter({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!playsFlight3D(level)) return null;
  const { FlightPauseMeter: Live } = loadMeter();
  return <Live level={level}/>;
}
export { resetFlightTally } from './meter';
