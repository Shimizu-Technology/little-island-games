/** Small shape checks shared by Tall Order's validators (engine.ts, tower.ts, camera.ts). */
export const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** The record has exactly these keys. */
export const keys = (v: Record<string, unknown>, names: readonly string[]) => Object.keys(v).length === names.length && names.every(k => k in v);
