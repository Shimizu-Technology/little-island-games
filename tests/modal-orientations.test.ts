/**
 * On iOS a React Native `Modal` with no `supportedOrientations` is portrait only: opening one on a sideways iPhone
 * turns the whole screen upright. Every Modal in src/ has to state its orientations (see src/ui/orientations.ts).
 */
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ALL_ORIENTATIONS } from "../src/ui/orientations";

/** Each `Modal` from react-native that `source` renders, and each use of it that lacks `supportedOrientations`. */
function modalsIn(file: string, source: string) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set<string>(), namespaces = new Set<string>();
  for (const s of tree.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || s.moduleSpecifier.text !== "react-native") continue;
    const bindings = s.importClause?.namedBindings;
    if (s.importClause?.name) namespaces.add(s.importClause.name.text);
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) if ((e.propertyName ?? e.name).text === "Modal") names.add(e.name.text);
  }
  let found = 0;
  const missing: string[] = [];
  const isModal = (n: ts.Node) => ts.isIdentifier(n)
    ? names.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)
    : ts.isPropertyAccessExpression(n) && n.name.text === "Modal" && ts.isIdentifier(n.expression) && namespaces.has(n.expression.text);
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isJsxClosingElement(n) || ts.isTypeNode(n)) return;
    if (isModal(n)) {
      found++;
      // Anything but a JSX tag (createElement, an alias) can't be read here, so it counts as missing too.
      const tag = (ts.isJsxOpeningElement(n.parent) || ts.isJsxSelfClosingElement(n.parent)) && n.parent.tagName === n ? n.parent : undefined;
      const stated = tag?.attributes.properties.some(a => ts.isJsxAttribute(a) && a.name.getText(tree) === "supportedOrientations");
      if (!stated) missing.push(`${file}:${tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1}`);
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(tree);
  return { found, missing };
}

describe("React Native Modals keep the screen's orientation", () => {
  it("lists all five orientations", () => {
    expect([...ALL_ORIENTATIONS].sort()).toEqual(["landscape", "landscape-left", "landscape-right", "portrait", "portrait-upside-down"]);
  });

  it("states supportedOrientations on every Modal in src/", () => {
    const files = (readdirSync("src", { recursive: true }) as string[]).filter(f => /\.[jt]sx?$/.test(f)).map(f => `src/${f}`);
    const results = files.map(f => [f, readFileSync(f, "utf8")] as const).filter(([, text]) => text.includes("Modal")).map(([f, text]) => modalsIn(f, text));
    expect(results.reduce((n, r) => n + r.found, 0)).toBeGreaterThan(0);
    expect(results.flatMap(r => r.missing), "add supportedOrientations={ALL_ORIENTATIONS} (src/ui/orientations.ts)").toEqual([]);
  });

  it.each([
    ["a plain Modal", `import { Modal } from "react-native"; const a = <Modal visible />;`],
    ["a Modal with children", `import { Modal } from "react-native"; const a = <Modal visible><b /></Modal>;`],
    ["a renamed Modal", `import { Modal as Popup } from "react-native"; const a = <Popup visible />;`],
    ["a namespace Modal", `import * as RN from "react-native"; const a = <RN.Modal visible />;`],
    ["createElement", `import { Modal } from "react-native"; const a = React.createElement(Modal, {});`],
    ["an alias", `import { Modal } from "react-native"; const Popup = Modal;`],
  ])("catches %s without it", (_, source) => {
    expect(modalsIn("x.tsx", source)).toEqual({ found: 1, missing: ["x.tsx:1"] });
  });

  it("passes a Modal that states it, and ignores other components called Modal", () => {
    expect(modalsIn("x.tsx", `import { Modal } from "react-native"; const a = <Modal supportedOrientations={ALL}><b /></Modal>;`)).toEqual({ found: 1, missing: [] });
    expect(modalsIn("x.tsx", `import { Modal } from "./mine"; const a = <Modal />;`)).toEqual({ found: 0, missing: [] });
  });
});
