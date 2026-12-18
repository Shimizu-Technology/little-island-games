/**
 * Spoken lines whose words have changed in `scripts/arcade-speech.json` while their recorded clips
 * (`scripts/learn/arcade.json`, both voices) still speak the old words, or new lines with no clip yet. The arcade never plays these
 * clips: the words stay on screen, and "Hear how to play" says nothing rather than the old line.
 *
 * The lead records both voices once the words are final (`scripts/export-arcade-audio.py`, then
 * `scripts/generate-neural-audio.py`) and then empties this list in the same commit.
 * tests/arcade-unrecorded.test.tsx holds it to the truth: a line listed here must differ from its
 * recording, and every line not listed must match its recording word for word.
 */
export const UNRECORDED: ReadonlySet<string> = new Set<string>([
  // Fruit Bat Flight's new intros (issue #196), new keys with no clip yet: only switched-on worlds ask for them.
  "arcade-flight3d-intro",
  "arcade-flight3d-math",
]);
