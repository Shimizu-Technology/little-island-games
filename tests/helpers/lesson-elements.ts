/**
 * Reads a game's "Show me" lesson element as plain data, so two loads of the app's modules can be compared.
 *
 * A lazily loaded drawing (`React.lazy`) is a new object each time the modules load after `vi.resetModules()`,
 * and it has no name of its own. Each one a lesson can hand the sheet is named here by the module that exports
 * it and its export name, read from the modules as they are loaded now. Two different lazy drawings therefore
 * never compare equal, and an element whose type has no name and is not listed here fails loudly.
 */
import { isValidElement } from 'react';

/** The modules that export lazily loaded drawings, by a short name for each. */
const LAZY_MODULES: Record<string, () => Promise<Record<string, unknown>>> = {
  'palm-patrol/play/entry': () => import('../../src/arcade/games/palm-patrol/play/entry'),
  'canoe-cargo/play/entry': () => import('../../src/arcade/games/canoe-cargo/play/entry'),
  'beach-ball/play/entry': () => import('../../src/arcade/games/beach-ball/play/entry'),
};

export type LazyNames = ReadonlyMap<unknown, string>;

/**
 * Every object-valued export of those modules, by module and export name. Call it after the app's modules
 * have loaded, in the same load, so the objects are the ones the lessons use.
 */
export async function lazyNames(): Promise<LazyNames> {
  const names = new Map<unknown, string>();
  for (const [module, load] of Object.entries(LAZY_MODULES)) {
    for (const [key, value] of Object.entries(await load())) if (value && typeof value === 'object') names.set(value, `${module}#${key}`);
  }
  return names;
}

/** The name of an element's type: a host element's own, a symbol's text, a component's name, or a listed lazy export's. */
function typeName(type: unknown, names: LazyNames): string {
  if (typeof type === 'string') return type;
  if (typeof type === 'symbol') return String(type);
  const listed = names.get(type);
  if (listed) return listed;
  const own = (type as { displayName?: string; name?: string } | null)?.displayName ?? (type as { name?: string } | null)?.name;
  if (own) return own;
  throw new Error('A lesson element has a type with no name that tests/helpers/lesson-elements.ts does not list; add its module there.');
}

/**
 * A lesson prop as the comparison reads it: a function as "fn", an array item by item, and a drawn element as its
 * type's name with its own props read the same way. Anything else is kept as it is.
 */
export function lessonValue(value: unknown, names: LazyNames): unknown {
  if (typeof value === 'function') return 'fn';
  if (Array.isArray(value)) return value.map(item => lessonValue(item, names));
  if (!isValidElement(value)) return value;
  const props = value.props as Record<string, unknown>;
  return [typeName(value.type, names), Object.fromEntries(Object.entries(props).map(([k, v]) => [k, lessonValue(v, names)]))];
}
