// PROBE (do not merge): Hermes timing run, as bytecode.
// Usage: node bench-hermes.mjs <hermes-vm> <hermesc-for-that-vm> [checks] [plain]
// Transpiles ropeProbe.ts with the repo's TypeScript, wraps it as a script, compiles it to bytecode with -O and runs it.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

const [vm, hermesc, checks = "15", plain] = process.argv.slice(2);
const src = readFileSync(new URL("./ropeProbe.ts", import.meta.url), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2015, module: ts.ModuleKind.CommonJS } }).outputText;
const driver = `
var exports = {}; var module = { exports: exports };
(function (exports) { ${js} })(exports);
var P = exports;
var out = typeof print === "function" ? print : function (s) { console.log(s); };
var clock = (typeof performance !== "undefined" && performance.now) ? function () { return performance.now(); } : function () { return Date.now(); };
out(JSON.stringify({ engine: "hermes", clock: (typeof performance !== "undefined" && performance.now) ? "performance.now" : "Date.now", plainSqrt: ${plain === "plain"} }));
for (var i = 0; i < P.LAYOUTS.length; i++) out(JSON.stringify(P.bench(P.LAYOUTS[i], clock, { stepBlocks: 10, checks: ${Number(checks)}, warm: 2, plainSqrt: ${plain === "plain"} })));
`;
const dir = mkdtempSync(join(tmpdir(), "rope-probe-"));
writeFileSync(join(dir, "probe.js"), driver);
execFileSync(hermesc, ["-O", "-emit-binary", "-out", join(dir, "probe.hbc"), join(dir, "probe.js")], { stdio: "inherit" });
process.stdout.write(execFileSync(vm, [join(dir, "probe.hbc")], { encoding: "utf8", maxBuffer: 1 << 26 }));
