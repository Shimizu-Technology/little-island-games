/** Sounds from the bank the game already has (spec: Sound). p1.08 brings the new tram and car sounds. */
import type { CrabCue } from '../presentation';
import type { CrossingSound } from './controller';

export function crossingCues({ cue, streak }: CrossingSound): CrabCue[] {
  switch (cue) {
    case 'hop':
      return [{ key: 'crab-hop' }];
    case 'blocked':
    case 'safe':
      return [{ key: 'wall' }];
    case 'shell':
      return [{ key: 'shell', combo: Math.min(7, streak) }];
    case 'stretch':
      return [{ key: 'crab-goal' }];
    case 'car':
    case 'tram':
      return [{ key: 'bonk' }];
    case 'splash':
      return [{ key: 'crab-splash' }];
    default:
      return [];
  }
}
