/**
 * A test-only patched copy of one of the new Beach Ball's rule files, or of the Arcade's save path.
 * It reads the real source, changes the one passage named, and serves the changed copy to every module
 * loaded afterwards, so a test can break one rule and leave the shipped files alone. The passage must
 * appear exactly once, so a patch that no longer fits the source fails loudly instead of changing nothing.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { vi } from "vitest";

const PLAY = new URL("../../src/arcade/games/beach-ball/play/", import.meta.url);
export type PlayFile = "engine" | "constants";
const pathOf = (file: PlayFile) => fileURLToPath(new URL(`${file}.ts`, PLAY));

const SAVE_ACTION = fileURLToPath(new URL("../../src/arcade/saveAction.ts", import.meta.url));

/** Serves a copy of `file` with `from` replaced by `to`. Import what reads it after calling this. */
export const patchPlay = (file: PlayFile, from: string, to: string) => patch(pathOf(file), from, to);
/** The same for the Arcade's save path, src/arcade/saveAction.ts. */
export const patchSaveAction = (from: string, to: string) => patch(SAVE_ACTION, from, to);

function patch(path: string, from: string, to: string) {
  const source = readFileSync(path, "utf8");
  if (source.split(from).length !== 2) throw new Error(`the passage to patch is not in ${path} exactly once: ${from}`);
  const { outputText } = ts.transpileModule(source.replace(from, () => to), { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }),
    needs = [...outputText.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
  vi.resetModules();
  vi.doMock(path, async () => {
    const loaded = new Map<string, unknown>();
    for (const name of needs) loaded.set(name, await import(/* @vite-ignore */ fileURLToPath(new URL(`${name}.ts`, pathToFileURL(path)))));
    const made: Record<string, unknown> = {};
    new Function("exports", "require", outputText)(made, (name: string) => loaded.get(name));
    return { ...made };
  });
}

/** Puts the real files back. */
export function unpatchPlay() {
  vi.doUnmock(pathOf("engine"));
  vi.doUnmock(pathOf("constants"));
  vi.doUnmock(SAVE_ACTION);
  vi.resetModules();
}
