/**
 * Loads the skilled sweep as one compiled module. The test runner looks an imported name up again each
 * time it is used, and the sweep uses the court's constants billions of times, so run that way it takes
 * nearly three times as long. This compiles the very same source files together first and runs those.
 */
import { fileURLToPath } from "node:url";
// package.json pins rolldown to the same range Vite asks for, so whoever moves Vite moves this too and only one copy is installed.
import { rolldown } from "rolldown";

type Sweep = typeof import("./beach-skilled-sweep");

export async function fastSweep(): Promise<Sweep> {
  const bundle = await rolldown({ input: fileURLToPath(new URL("./beach-skilled-sweep.ts", import.meta.url)), platform: "node" });
  try {
    // The inline map sends any error thrown inside the bundle back to its own .ts file and line.
    const { output } = await bundle.generate({ format: "esm", sourcemap: "inline" });
    // The name at the end stands in for the whole data address when an error is reported.
    const code = `${output[0].code}\n//# sourceURL=beach-skilled-sweep.compiled.js`;
    return (await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)) as Sweep;
  } finally {
    await bundle.close();
  }
}
