// PROBE (do not merge): Node (V8) timing run. Usage: node bench.mjs [checks] [plain]
// Prints one JSON line per layout. Node >= 22.18 strips the types from ropeProbe.ts itself.
import { loadavg } from "node:os";
import { LAYOUTS, bench } from "./ropeProbe.ts";

const checks = Number(process.argv[2] ?? 30), plainSqrt = process.argv[3] === "plain";
const clock = () => performance.now();
console.log(JSON.stringify({ engine: `node ${process.version}`, load: loadavg().map((v) => v.toFixed(1)).join(" "), plainSqrt }));
for (const spec of LAYOUTS) console.log(JSON.stringify(bench(spec, clock, { stepBlocks: 10, checks, warm: 5, plainSqrt })));
