import { existsSync, readFileSync } from 'node:fs';

// The public source export leaves out Library records whose approved text still names a family
// member (content/library/export-held.json; scripts/export-public.mjs). The family app keeps them
// all. These helpers let corpus tests run unchanged here and skip only the held records there.
const held = new Set<string>(existsSync('content/library/export-held.json')
  ? (JSON.parse(readFileSync('content/library/export-held.json', 'utf8')) as { items: string[] }).items : []);
const present = new Set((JSON.parse(readFileSync('content/library/items.json', 'utf8')) as { id: string }[]).map(item => item.id));

/** True only in the public source export, where the held records are absent. */
export const libraryHeldOut = [...held].some(id => !present.has(id));
/** Whether this tree carries a Library record: always, except a held record in the public export. */
export const libraryKeeps = (id: string) => !libraryHeldOut || !held.has(id);
