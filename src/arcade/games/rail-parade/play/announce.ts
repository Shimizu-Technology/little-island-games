/**
 * Speaking to a screen reader: the parade's words are announced, and only while one is on. On the web none is taken to be
 * running, so the pad follows the "Show arrows" switch alone. A web screen reader still reads the board's labels and its
 * "Tap to go" and count live regions, and can switch the pad on from the Pause sheet.
 */
export { announce, useScreenReader } from '../../../../components/screenReader';
