/**
 * SS1.12's 3D Shell Song board (issue #611) and SS1.13's access modules (issue #612): their own files in `play/`.
 * They read the engine, the layout, the gesture math and the stage, and no app file imports any of them yet: the 3D
 * switch (`choose.ts`) stays empty until SS1.16 wires the board in (`tests/song-3d-play-imports.test.ts`).
 */
const DIR = 'src/arcade/games/shell-song/play';
export const SONG3D_BOARD_FILES: readonly string[] = [
  'Board3D.tsx', 'Buttons.tsx', 'Surface.tsx', 'Surface.native.tsx', 'Surface.web.tsx', 'WordPictureCards.tsx', 'a11y.ts', 'band.ts', 'keys.ts', 'run.ts', 'touch.ts', 'wordPictures.ts',
].map(f => `${DIR}/${f}`);
