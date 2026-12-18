/**
 * The first-toss tip ("← Slide · hold to toss ↑") fades away for good after the child's first toss: once
 * gone, it stays gone for the rest of the app's life. Nothing is saved.
 */
let gone = false;
export const tipGone = () => gone;
export const dismissTip = () => {
  gone = true;
};
/** Tests only: show the tip again. */
export const resetTip = () => {
  gone = false;
};
/** How long the tip takes to fade (s). */
export const TIP_FADE = 0.4;
