import { runLearning, type RunState } from './engine';

export function runBumped(a: RunState, b: RunState) {
  'worklet';
  // A spent shield absorbs the hit without changing the heart counter.
  return b.lives.hit > a.lives.hit || (a.shield && !b.shield && b.protection > a.protection);
}

export function runSounds(a: RunState, b: RunState): string[] {
  'worklet';
  const sounds: string[] = [];
  const learning = runLearning(b), bumped = runBumped(a, b);
  if (learning && b.bumps > a.bumps) sounds.push('shell-0');
  if (learning && b.passed > a.passed) sounds.push('clear');
  if (b.jump > a.jump || b.duck > a.duck || b.lane !== a.lane) sounds.push('lagoon-snap');
  else if (b.edgeTime > a.edgeTime) sounds.push('run-edge');
  if (b.shells > a.shells && !learning) sounds.push('lagoon-shell');
  if (b.powerEvent !== a.powerEvent && (b.lastPower !== 'shield' || b.shield)) sounds.push('lagoon-power');
  if (bumped) sounds.push('lagoon-thump');
  if (b.nearMissEvent > a.nearMissEvent) sounds.push('run-near');
  return sounds;
}

export type RunAudioCue = { key: string; combo?: number };
/** Detailed sound events, separate from the stable legacy callback protocol. */
export function runAudioCues(a: RunState, b: RunState, legacy: readonly string[] = runSounds(a, b)): RunAudioCue[] {
  'worklet';
  const cues: RunAudioCue[] = [];
  for (const key of legacy) {
    if (key === 'lagoon-snap') {
      if (b.jump > a.jump) cues.push({ key: 'lagoon-jump' });
      if (b.duck > a.duck) cues.push({ key: 'lagoon-roll' });
      if (b.lane !== a.lane) cues.push({ key: 'lagoon-lane' });
    } else if (key === 'lagoon-shell') {
      for (let n = a.shells; n < b.shells && n < a.shells + 3; n++) cues.push({ key, combo: n % 8 });
    } else cues.push({ key });
  }
  if (b.landing > a.landing || a.fastDrop && !b.fastDrop && !runBumped(a, b)) cues.push({ key: 'lagoon-land' });
  return cues;
}
