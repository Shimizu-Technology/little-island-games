/**
 * Loads the skilled sweep as one compiled module. The test runner looks an imported name up again each
 * time it is used, and the sweep uses the court's constants billions of times, so run that way it takes
 * nearly three times as long. This compiles the very same source files together first and runs those.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// package.json pins rolldown to the same range Vite asks for, so whoever moves Vite moves this too and only one copy is installed.
import { rolldown } from "rolldown";

type Sweep = typeof import("./beach-skilled-sweep");

/** The compiled sweeps live in the installed packages' own cache folder, which git ignores and a clean install empties. */
const CACHE = fileURLToPath(new URL("../../node_modules/.cache/beach-skilled/", import.meta.url));

export async function fastSweep(): Promise<Sweep> {
  const bundle = await rolldown({ input: fileURLToPath(new URL("./beach-skilled-sweep.ts", import.meta.url)), platform: "node" });
  try {
    // The map inside the file lets an error thrown in the compiled module be reported at its own .ts file and line.
    const { output } = await bundle.generate({ format: "esm", sourcemap: true, sourcemapPathTransform: (source, map) => join(map, "..", source) });
    const [chunk] = output,
      code = chunk.map === null ? chunk.code : `${chunk.code}\n//# sourceMappingURL=${chunk.map.toUrl()}\n`,
      file = join(CACHE, `sweep-${createHash("sha256").update(code).digest("hex").slice(0, 16)}.mjs`);
    // The same source always compiles to the same name, so files only add up when the source changes. Each writer, in
    // any process or thread, writes its own uniquely named copy and renames it into place, so no one reads a file half written.
    if (!existsSync(file)) {
      mkdirSync(CACHE, { recursive: true });
      const part = `${file}.${randomUUID()}.part`;
      writeFileSync(part, code);
      renameSync(part, file);
    }
    return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Sweep;
  } finally {
    await bundle.close();
  }
}
