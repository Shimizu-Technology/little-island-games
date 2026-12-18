/**
 * The Islander rig (src/islander/rig/, with its look files) draws the player's character in Art.tsx,
 * Island Home and every game that shows the Islander. It is drawing code only, so it must not load a
 * game engine, a save store, sound, speech or the 3D pieces. The runner poses it borrows from Lagoon
 * Run live in src/arcade/games/scrolling/runnerDrawings.ts, a numbers-only file, for that reason.
 *
 * - An allowlist over the static import graph, the same walk as tests/arcade-art-imports.test.ts.
 *   Starting from every rig file (less the dev-only gallery) each runtime import and re-export is
 *   followed. A package may be React, react-native or react-native-svg; a local file must be the rig,
 *   the look, or the runner drawings. Anything else fails and is named. Type-only imports draw
 *   nothing and are skipped.
 * - Loading the rig with Lagoon Run's engine, the scrolling character module, the 3D library, expo-gl,
 *   Reanimated, sound, speech and the database each replaced by a module that throws when loaded.
 * - The runner drawings, compared with tests/fixtures/islander/runner-drawings.json, captured from
 *   the drawings as they were before they moved out of scrolling/character.ts.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

const root = path.resolve(__dirname, "..");
const RIG = path.join(root, "src/islander/rig");
const DRAWINGS = "src/arcade/games/scrolling/runnerDrawings.ts";

/** Packages the rig may load. */
const allowedPackages = new Set(["react", "react-native", "react-native-svg"]);
/** Local files the rig may load: its own files, the look, the runner drawings, and the reward list. */
const rigFiles = (file: string) =>
  (file.startsWith("src/islander/rig/") && file !== "src/islander/rig/RigGallery.tsx")
  || file === "src/islander/look.ts" || file === "src/islander/lookContext.ts"
  || file === "src/islander/rewards.ts" || file === DRAWINGS;

const relative = (file: string) => path.relative(root, file).split(path.sep).join("/");
const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);

function resolveLocal(from: string, specifier: string): string {
  const base = path.resolve(path.dirname(from), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch { /* try the next one */ }
  }
  throw new Error(`${relative(from)} imports ${specifier}, which does not resolve`);
}

/** Every specifier a file loads at run time: imports, re-exports, import() and require(), less type-only ones. */
function runtimeImports(file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : undefined;
      const typeOnly = !!clause && (clause.isTypeOnly
        || (!clause.name && !!named && named.length > 0 && named.every(element => element.isTypeOnly)));
      if (!typeOnly) found.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const named = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : undefined;
      const typeOnly = node.isTypeOnly || (!!named && named.length > 0 && named.every(element => element.isTypeOnly));
      if (!typeOnly) found.push(node.moduleSpecifier.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)
      && ts.isStringLiteral(node.moduleReference.expression) && !node.isTypeOnly) {
      found.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const loads = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === "require");
      const [first] = node.arguments;
      if (loads && first) {
        if (!ts.isStringLiteralLike(first)) throw new Error(`${relative(file)} loads a module by a computed name`);
        found.push(first.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return found;
}

/** The rig's own source files, in every folder under it, the walk's starting points. */
const rigModules = () => readdirSync(RIG, { recursive: true, encoding: "utf8" })
  .filter(name => /\.tsx?$/.test(name))
  .map(name => path.join(RIG, name))
  .filter(file => rigFiles(relative(file)));

/** Walks the graph from the rig and returns every file it reaches and every import the allowlist refuses. */
function walk(): { reached: string[]; refused: string[] } {
  const refused: string[] = [];
  const seen = new Set<string>();
  const queue = rigModules();
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of runtimeImports(file)) {
      if (!specifier.startsWith(".")) {
        if (!allowedPackages.has(specifier)) refused.push(`${relative(file)} -> ${specifier}`);
        continue;
      }
      const target = resolveLocal(file, specifier);
      if (rigFiles(relative(target))) queue.push(target);
      else refused.push(`${relative(file)} -> ${relative(target)}`);
    }
  }
  return { reached: [...seen].map(relative).sort(), refused };
}

const blocked = vi.hoisted(() => (name: string) => () => {
  throw new Error(`the Islander rig must not load ${name}: it is drawing code only`);
});

vi.mock("../src/arcade/games/lagoon-run/engine", blocked("Lagoon Run's engine"));
vi.mock("../src/arcade/games/scrolling/character", blocked("src/arcade/games/scrolling/character"));
vi.mock("three", blocked("three"));
vi.mock("expo-gl", blocked("expo-gl"));
vi.mock("expo-audio", blocked("expo-audio"));
vi.mock("expo-speech", blocked("expo-speech"));
vi.mock("expo-sqlite", blocked("expo-sqlite"));
vi.mock("react-native-reanimated", blocked("react-native-reanimated"));
vi.mock("react-native-worklets", blocked("react-native-worklets"));
// Stand-ins for the native view libraries, which cannot load under Node.
vi.mock("react-native", () => ({
  View: "View",
  Image: "Image",
  Text: "Text",
  StyleSheet: { create: (s: object) => s, flatten: (s: unknown) => s },
  Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  ClipPath: "ClipPath",
  Defs: "Defs",
  Ellipse: "Ellipse",
  G: "G",
  Line: "Line",
  LinearGradient: "LinearGradient",
  Path: "Path",
  Polygon: "Polygon",
  RadialGradient: "RadialGradient",
  Rect: "Rect",
  Stop: "Stop",
  Text: "SvgText",
}));

describe("the Islander rig's imports", () => {
  it("walks from the rig's poses into the runner drawings", () => {
    const { reached } = walk();
    expect(reached).toContain("src/islander/rig/poses.ts");
    expect(reached).toContain("src/islander/rig/Islander.tsx");
    expect(reached).toContain(DRAWINGS);
  });

  it("let the rig import only React, react-native, react-native-svg, the rig, the look and the runner drawings", () => {
    const { reached, refused } = walk();
    expect(refused).toEqual([]);
    expect(reached.filter(file => file.startsWith("src/arcade/games/lagoon-run/") || file === "src/arcade/games/scrolling/character.ts")).toEqual([]);
  });

  it("keep the runner drawings free of any import", () => {
    expect(runtimeImports(path.join(root, DRAWINGS))).toEqual([]);
  });

  it("load without Lagoon Run's engine, the 3D library, Reanimated, sound, speech or the database", async () => {
    vi.resetModules();
    const rig = await import("../src/islander/rig/Islander");
    const poses = await import("../src/islander/rig/poses");
    expect(rig.IslanderShape).toBeTypeOf("function");
    expect(poses.resolvePose).toBeTypeOf("function");
  });
});

describe("the runner drawings", () => {
  it("are the same numbers they were before the move", async () => {
    const { runnerDrawings } = await import("../src/arcade/games/scrolling/runnerDrawings");
    const before = readFileSync(path.join(root, "tests/fixtures/islander/runner-drawings.json"), "utf8");
    expect(`${JSON.stringify(runnerDrawings, null, 2)}\n`).toBe(before);
  });

  it("are what Lagoon Run's character module still hands out", async () => {
    vi.resetModules();
    vi.doUnmock("../src/arcade/games/scrolling/character");
    vi.doUnmock("../src/arcade/games/lagoon-run/engine");
    const character = await import("../src/arcade/games/scrolling/character");
    const drawings = await import("../src/arcade/games/scrolling/runnerDrawings");
    expect(character.runnerDrawings).toBe(drawings.runnerDrawings);
  });
});
