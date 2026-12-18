import { Platform, type ModalProps } from "react-native";

type Orientations = NonNullable<ModalProps["supportedOrientations"]>;

/**
 * The orientations a Modal may take on `device`: the ones the screen under it can already be in. Screens on an iPhone
 * never turn upside down, but a Modal that lists `portrait-upside-down` would, on an iPhone with a Home button.
 */
export function sheetOrientations(device: { OS: string; isPad?: boolean }): Orientations {
  const iPhone = device.OS === "ios" && !device.isPad;
  return ["portrait", ...(iPhone ? [] : ["portrait-upside-down"] as const), "landscape", "landscape-left", "landscape-right"];
}

/**
 * Pass this as `supportedOrientations` on every React Native `Modal`: on an iPhone a Modal without it is portrait only,
 * so opening one sideways turns the whole screen upright. The app still decides first. iOS lets a Modal use only
 * orientations the app allows, so a screen locked upright stays upright.
 */
export const SHEET_ORIENTATIONS = sheetOrientations(Platform);
