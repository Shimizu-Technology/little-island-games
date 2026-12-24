/**
 * The arcade medallion (src/arcade/Art.tsx) draws on the map, level card, Pause sheet and result of
 * every game, and a game may hand it its own companion picture (`companionArt`). Such a picture is
 * drawing code only. Two checks guard that:
 *
 * - An allowlist over the static import graph. Starting from every module `companionArt` lists, each
 *   runtime import and re-export is followed. A package may be React, react-native or
 *   react-native-svg; a local file may be the Islander rig or look (taken whole, not walked into) or a
 *   plain constant file named below. Anything else, such as a game engine, a save store, sound or
 *   speech, or the 3D pieces, fails and is named. Type-only imports draw nothing and are skipped.
 * - Loading Art.tsx with the 3D library, expo-gl and Reanimated's worklets each replaced by a module
 *   that throws the moment it is loaded, so any of them in the graph fails the import and names it.
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

const root = path.resolve(__dirname, "..");
const ART = path.join(root, "src/arcade/Art.tsx");

/** Packages a companion picture may load. */
const allowedPackages = new Set(["react", "react-native", "react-native-svg"]);
/**
 * The Islander rig and look: allowed whole, and not walked here. The rig's own graph has its own
 * guard, tests/islander-rig-imports.test.ts, which keeps it off Lagoon Run's engine and every other
 * non-drawing module. The rule here covers only what a game's picture module adds. The dev-only rig
 * gallery is not a leaf.
 */
const islanderFiles = (file: string) =>
  (file.startsWith("src/islander/rig/") && file !== "src/islander/rig/RigGallery.tsx") ||
  file === "src/islander/look.ts" || file === "src/islander/lookContext.ts";
/** Plain constant files (colours and numbers only). These are walked, so their own imports are checked too. */
const constantFiles = new Set([
  "src/arcade/games/rail-parade/three/look.ts",
  "src/arcade/games/palm-patrol/three/launcherLook.ts",
  // Fruit Bat Flight's glider designs, Tavi's colours and the flat drawings its pictures share (#193).
  "src/arcade/games/fruit-bat-flight/three/gliders.ts",
  "src/arcade/games/fruit-bat-flight/three/taviLook.ts",
  "src/arcade/games/fruit-bat-flight/play/drawing.ts",
  // Which modes ride Tavi (#463): it reads only Fruit Bat's switch, which imports nothing and holds only Sets.
  "src/arcade/games/fruit-bat-flight/play/rideLook.ts",
  "src/arcade/games/fruit-bat-flight/play/switch.ts",
  // Beach Ball's paddle designs (#284).
  "src/arcade/games/beach-ball/three/paddleLook.ts",
]);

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

/** The files Art.tsx's `companionArt` table lists, found through Art.tsx's own imports. */
function companionModules(): string[] {
  const source = parse(ART);
  const importedFrom = new Map<string, string>();
  let listed: string[] | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      if (clause?.name) importedFrom.set(clause.name.text, node.moduleSpecifier.text);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) importedFrom.set(element.name.text, node.moduleSpecifier.text);
      }
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "companionArt") {
      if (!node.initializer || !ts.isObjectLiteralExpression(node.initializer)) throw new Error("companionArt is no longer an object literal");
      listed = node.initializer.properties.map(property => {
        if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.initializer)) {
          throw new Error("each companionArt entry must name an imported component");
        }
        return property.initializer.text;
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (!listed) throw new Error("companionArt not found in src/arcade/Art.tsx");
  return listed.map(name => {
    const specifier = importedFrom.get(name);
    if (!specifier?.startsWith(".")) throw new Error(`companionArt's ${name} must be imported from a local file`);
    return resolveLocal(ART, specifier);
  });
}

/** Walks the graph from the companion pictures and returns every import the allowlist refuses. */
function refusedImports(): string[] {
  const refused: string[] = [];
  const seen = new Set<string>();
  const queue = companionModules();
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
      const name = relative(target);
      if (islanderFiles(name)) continue;
      if (constantFiles.has(name)) queue.push(target);
      else refused.push(`${relative(file)} -> ${name}`);
    }
  }
  return refused;
}

/** The shelf and Home icon's picture table, which GameIcon loads. */
const SHELF = "src/arcade/shelfArt.tsx";

/** Every module specifier a file names at all, type-only imports included. */
function importsAtAll(file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) found.push(node.moduleSpecifier.text);
    else if (ts.isImportEqualsDeclaration(node)) found.push(node.getText());
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) found.push(node.getText());
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return found;
}

/** The switch files a module loads. */
const switchFiles = (file: string) => runtimeImports(file).filter(specifier => specifier.startsWith("."))
  .map(specifier => resolveLocal(file, specifier)).filter(target => /\/play\/switch\.ts$/.test(target));

/**
 * What a module does as it loads, beyond declaring things: each top-level statement other than an import,
 * an export list, a type, or a constant whose value is a function, an object of functions, a `new Set()`
 * that is empty or holds only written-out strings (a switch's worlds), or one of those under `as`. An empty
 * list means loading it starts nothing.
 */
function sideEffects(file: string): string[] {
  const unwrap = (e: ts.Expression): ts.Expression => (ts.isAsExpression(e) || ts.isParenthesizedExpression(e) || ts.isSatisfiesExpression(e) ? unwrap(e.expression) : e);
  const inert = (e: ts.Expression): boolean => {
    const v = unwrap(e);
    if (ts.isArrowFunction(v) || ts.isFunctionExpression(v)) return true;
    if (ts.isNewExpression(v)) {
      if (!ts.isIdentifier(v.expression) || v.expression.text !== "Set") return false;
      const args = v.arguments ?? [];
      // A switch that ships with worlds on lists them as plain strings, which still runs nothing as it loads.
      return !args.length || (args.length === 1 && ts.isArrayLiteralExpression(args[0]) && args[0].elements.every(ts.isStringLiteral));
    }
    if (ts.isObjectLiteralExpression(v)) return v.properties.every(p => ts.isPropertyAssignment(p) && inert(p.initializer));
    return false;
  };
  return parse(file).statements.filter(st => {
    if (ts.isImportDeclaration(st) || ts.isExportDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isFunctionDeclaration(st)) return false;
    if (ts.isVariableStatement(st)) return !st.declarationList.declarations.every(d => !!d.initializer && inert(d.initializer));
    return true;
  }).map(st => st.getText().slice(0, 80));
}

const blocked = vi.hoisted(() => (name: string) => () => {
  throw new Error(`src/arcade/Art.tsx must not load ${name}: a companion picture is drawing code only`);
});

vi.mock("three", blocked("three"));
vi.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", blocked("three"));
vi.mock("three/examples/jsm/utils/BufferGeometryUtils.js", blocked("three"));
vi.mock("expo-gl", blocked("expo-gl"));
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

describe("the arcade medallion's imports", () => {
  it("finds Rail Parade's pictures in companionArt", () => {
    expect(companionModules().map(relative)).toContain("src/arcade/games/rail-parade/play/pictures.tsx");
  });

  it("finds Palm Patrol's pictures in companionArt", () => {
    expect(companionModules().map(relative)).toContain("src/arcade/games/palm-patrol/play/pictures.tsx");
  });

  it("finds Fruit Bat Flight's pictures in companionArt", () => {
    expect(companionModules().map(relative)).toContain("src/arcade/games/fruit-bat-flight/play/pictures.tsx");
  });

  it("finds Canoe Cargo's pictures in companionArt", () => {
    expect(companionModules().map(relative)).toContain("src/arcade/games/canoe-cargo/play/pictures.tsx");
  });

  it("finds Beach Ball's pictures in companionArt", () => {
    expect(companionModules().map(relative)).toContain("src/arcade/games/beach-ball/play/pictures.tsx");
  });

  it("let a companion picture import only React, react-native, react-native-svg, the Islander and constants", () => {
    expect(refusedImports()).toEqual([]);
  });

  it("let the shelf picture table load only React, drawing-only pictures and import-free switch files", () => {
    // GameIcon draws on Home and every learning island, so src/arcade/shelfArt.tsx must stay as light as a picture.
    const shelf = path.join(root, SHELF);
    const pictures = new Set(companionModules());
    for (const specifier of runtimeImports(shelf)) {
      if (!specifier.startsWith(".")) {
        expect(specifier, "a package shelfArt.tsx loads").toBe("react");
        continue;
      }
      const target = resolveLocal(shelf, specifier);
      if (pictures.has(target)) continue;
      // Any other local file must be a game's own switch, which imports nothing at all.
      expect(relative(target), "a local file shelfArt.tsx loads").toMatch(/^src\/arcade\/games\/[a-z-]+\/play\/switch\.ts$/);
      expect(importsAtAll(target), relative(target)).toEqual([]);
    }
    // Since Fruit Bat's 2D game went (p1.13), no shelf picture reads a switch; the rule above still holds for any that does.
    expect(switchFiles(shelf)).toEqual([]);
  });

  it("let neither the shelf picture table nor the switch files it reads do anything as they load", () => {
    const shelf = path.join(root, SHELF);
    for (const file of [shelf, ...switchFiles(shelf)]) expect(sideEffects(file), relative(file)).toEqual([]);
  });

  it("load without the 3D library or Reanimated", async () => {
    vi.resetModules();
    const art = await import("../src/arcade/Art");
    expect(art.ArcadeArt).toBeTypeOf("function");
    const shelf = await import("../src/arcade/shelfArt");
    expect(shelf.arcadeShelfArt).toBeTypeOf("function");
  });
});
