/**
 * The first-touch hint ("← Drag ● →") fades away for good after the first touch: once gone, it stays
 * gone for the rest of the app's life. Nothing is saved.
 */
let gone = false;
export const tipGone = () => gone;
export const dismissTip = () => {
  gone = true;
};
/** This is for tests only: it shows the hint again. */
export const resetTip = () => {
  gone = false;
};
/** The hint takes this long to fade, in seconds. */
export const TIP_FADE = 0.4;
