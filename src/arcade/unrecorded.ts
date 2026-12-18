/**
 * Spoken lines whose words have changed in `scripts/arcade-speech.json` while their recorded clips
 * (`scripts/learn/arcade.json`, both voices) still speak the old words. The arcade never plays these
 * clips: the words stay on screen, and "Hear how to play" says nothing rather than the old line.
 *
 * The lead records both voices once the words are final (`scripts/export-arcade-audio.py`, then
 * `scripts/generate-neural-audio.py`) and then empties this list in the same commit.
 * tests/arcade-unrecorded.test.tsx holds it to the truth: a line listed here must differ from its
 * recording, and every line not listed must match its recording word for word.
 */
export const UNRECORDED: ReadonlySet<string> = new Set<string>([
  "arcade-palm-intro-3d",
  "arcade-palm-math-3d",
  "arcade-cargo-intro-3d",
  "arcade-cargo-goal-3d",
  "arcade-cargo-sum-3d",
  "arcade-cargo-sum-goal-3d",
]);
