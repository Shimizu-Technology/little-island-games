/**
 * Which world draws Fruit Splash: the 3D lagoon (splash p1.14), or the simple stand-in board the rules were first built
 * on. This constant is the only switch between them (choose.ts builds the world it names). It lives alone, with no
 * three or React, so the play entry can read it at load (`ownWeather`) without loading a world.
 */
export type SplashStage = 'lagoon' | 'stand-in';
export const SPLASH_WORLD: SplashStage = 'lagoon';
