import type { ModalProps } from "react-native";

/**
 * Every orientation a React Native `Modal` can take. Pass it as `supportedOrientations` on every Modal: on iOS a Modal
 * without it is portrait only, so opening one on a sideways iPhone turns the whole screen upright. The app still
 * decides first. iOS lets a Modal use only orientations the app allows, so a screen locked upright stays upright.
 */
export const ALL_ORIENTATIONS: NonNullable<ModalProps["supportedOrientations"]> = [
  "portrait",
  "portrait-upside-down",
  "landscape",
  "landscape-left",
  "landscape-right",
];
