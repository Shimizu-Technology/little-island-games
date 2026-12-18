/**
 * On an iPhone a React Native `Modal` with no `supportedOrientations` is portrait only: opening one sideways turns the
 * whole screen upright. Every Modal in src/ has to state its orientations (see src/ui/orientations.ts).
 */
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { sheetOrientations } from "../src/ui/orientations";

vi.mock("react-native", () => ({ Platform: { OS: "ios", isPad: false } }));

const isReactNative = (n: ts.Node | undefined) => !!n && ts.isStringLiteralLike(n) && n.text === "react-native";

/** `n` without the casts, parentheses, `!` and `await` around it. */
function bare(n: ts.Expression): ts.Expression {
  return ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAwaitExpression(n) ? bare(n.expression) : n;
}

/** Whether a JSX tag gives `supportedOrientations` a value. An empty or undefined one falls back to portrait. */
function statesOrientations(tag: ts.JsxOpeningLikeElement) {
  return tag.attributes.properties.some(a => {
    if (!ts.isJsxAttribute(a) || a.name.getText() !== "supportedOrientations") return false;
    if (!a.initializer || !ts.isJsxExpression(a.initializer) || !a.initializer.expression) return false;
    const value = bare(a.initializer.expression);
    return !(ts.isArrayLiteralExpression(value) && !value.elements.length) && !(ts.isIdentifier(value) && value.text === "undefined") && value.kind !== ts.SyntaxKind.NullKeyword;
  });
}

/** Each `Modal` from react-native that `source` uses or re-exports, and each of those that lacks `supportedOrientations`. */
function modalsIn(file: string, source: string) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set<string>(), namespaces = new Set<string>();

  /** All of react-native: a namespace import or an alias of one, `require("react-native")` or `import("react-native")`. */
  const isNamespace = (e: ts.Expression): boolean => {
    const n = bare(e);
    if (ts.isIdentifier(n)) return namespaces.has(n.text);
    return ts.isCallExpression(n) && isReactNative(n.arguments[0]) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === "require"));
  };
  const collect = (n: ts.Node) => {
    if (ts.isImportDeclaration(n)) {
      const clause = n.importClause, bindings = clause?.namedBindings;
      if (!clause || !isReactNative(n.moduleSpecifier) || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return;
      if (clause.name) namespaces.add(clause.name.text);
      if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
      if (bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) if (!e.isTypeOnly && (e.propertyName ?? e.name).text === "Modal") names.add(e.name.text);
      return;
    }
    if (ts.isVariableDeclaration(n) && n.initializer && isNamespace(n.initializer)) {
      if (ts.isIdentifier(n.name)) namespaces.add(n.name.text);
      if (ts.isObjectBindingPattern(n.name)) for (const e of n.name.elements) {
        const key = e.propertyName ?? e.name;
        if (ts.isIdentifier(e.name) && (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) && key.text === "Modal") names.add(e.name.text);
      }
    }
    ts.forEachChild(n, collect);
  };
  collect(tree);

  /** An identifier that only names something (an object key, a property, a declaration) instead of using the Modal. */
  const isLabel = (n: ts.Identifier) => {
    const p = n.parent as ts.Node & { name?: ts.Node; propertyName?: ts.Node };
    if (ts.isShorthandPropertyAssignment(p)) return false;
    if (ts.isExportSpecifier(p)) return !!p.propertyName && p.name === n;
    return p.name === n || (ts.isBindingElement(p) && p.propertyName === n);
  };
  const isModal = (n: ts.Node) => {
    if (ts.isIdentifier(n)) return names.has(n.text) && !isLabel(n);
    if (ts.isPropertyAccessExpression(n)) return n.name.text === "Modal" && isNamespace(n.expression);
    return ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression) && n.argumentExpression.text === "Modal" && isNamespace(n.expression);
  };
  /** A re-export hands the Modal to files that this guard can't connect to react-native. */
  const reexportsModal = (n: ts.ExportDeclaration) => {
    if (n.isTypeOnly || !isReactNative(n.moduleSpecifier)) return false;
    return !n.exportClause || !ts.isNamedExports(n.exportClause) || n.exportClause.elements.some(e => !e.isTypeOnly && (e.propertyName ?? e.name).text === "Modal");
  };

  let found = 0;
  const missing: string[] = [];
  const add = (n: ts.Node, stated: boolean) => {
    found++;
    if (!stated) missing.push(`${file}:${tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1}`);
  };
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isJsxClosingElement(n) || ts.isTypeNode(n)) return;
    if (ts.isExportDeclaration(n) && (n.moduleSpecifier || n.isTypeOnly)) {
      if (reexportsModal(n)) add(n, false);
      return;
    }
    if (isModal(n)) {
      // Anything but a JSX tag (createElement, an alias) can't be read here, so it counts as missing too.
      const tag = ts.isJsxOpeningLikeElement(n.parent) && n.parent.tagName === n ? n.parent : undefined;
      add(n, !!tag && statesOrientations(tag));
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(tree);
  return { found, missing };
}

describe("React Native Modals keep the screen's orientation", () => {
  it.each([
    ["an iPhone, whose screens never turn upside down", { OS: "ios", isPad: false }, ["portrait", "landscape", "landscape-left", "landscape-right"]],
    ["an iPad", { OS: "ios", isPad: true }, ["portrait", "portrait-upside-down", "landscape", "landscape-left", "landscape-right"]],
    ["Android", { OS: "android" }, ["portrait", "portrait-upside-down", "landscape", "landscape-left", "landscape-right"]],
    ["Web", { OS: "web" }, ["portrait", "portrait-upside-down", "landscape", "landscape-left", "landscape-right"]],
  ])("lists the orientations for %s", (_, device, expected) => {
    expect(sheetOrientations(device)).toEqual(expected);
  });

  it.each([[false, false], [true, true]])("reads this device into SHEET_ORIENTATIONS (isPad %s)", async (isPad, upsideDown) => {
    vi.resetModules();
    vi.doMock("react-native", () => ({ Platform: { OS: "ios", isPad } }));
    const { SHEET_ORIENTATIONS } = await import("../src/ui/orientations");
    expect(SHEET_ORIENTATIONS.includes("portrait-upside-down")).toBe(upsideDown);
  });

  it("states supportedOrientations on every Modal in src/", () => {
    const files = (readdirSync("src", { recursive: true }) as string[]).filter(f => /\.[jt]sx?$/.test(f)).map(f => `src/${f}`);
    const results = files.map(f => [f, readFileSync(f, "utf8")] as const).filter(([, text]) => text.includes("react-native")).map(([f, text]) => modalsIn(f, text));
    expect(results.reduce((n, r) => n + r.found, 0)).toBeGreaterThan(0);
    expect(results.flatMap(r => r.missing), "add supportedOrientations={SHEET_ORIENTATIONS} (src/ui/orientations.ts)").toEqual([]);
  });

  it.each([
    ["a plain Modal", `import { Modal } from "react-native"; const a = <Modal visible />;`],
    ["a Modal with children", `import { Modal } from "react-native"; const a = <Modal visible><b /></Modal>;`],
    ["a renamed Modal", `import { Modal as Popup } from "react-native"; const a = <Popup visible />;`],
    ["a namespace Modal", `import * as RN from "react-native"; const a = <RN.Modal visible />;`],
    ["createElement", `import { Modal } from "react-native"; const a = React.createElement(Modal, {});`],
    ["an alias", `import { Modal } from "react-native"; const Popup = Modal;`],
    ["a required Modal", `const { Modal } = require("react-native"); const a = <Modal visible />;`],
    ["a required Modal, renamed, cast and inside a function", `function F() { const { Modal: Popup } = require('react-native') as Controls; return <Popup visible />; }`],
    ["a Modal on a required namespace", `const RN = require("react-native"); const a = <RN.Modal visible />;`],
    ["a Modal read straight off require", `const Popup = require("react-native").Modal;`],
    ["a Modal from a dynamic import", `async function f() { const { Modal } = await import("react-native"); return <Modal visible />; }`],
    ["a Modal destructured from a namespace", `import * as ReactNative from "react-native"; const { Modal } = ReactNative; const a = <Modal visible />;`],
    ["a Modal in brackets", `import * as ReactNative from "react-native"; const Popup = ReactNative["Modal"];`],
    ["a Modal on a cast alias of a namespace", `import * as ReactNative from "react-native"; const rn = ReactNative as Any; const Popup = rn.Modal;`],
    ["a re-export", `export { Modal } from "react-native";`],
    ["a renamed re-export", `export { Modal as Popup } from "react-native";`],
    ["a re-export of everything", `export * from "react-native";`],
    ["an export of an imported Modal", `import { Modal } from "react-native"; export { Modal };`],
    ["a Modal returned in an object", `const { Modal } = require("react-native"); const controls = { Modal };`],
    ["a Modal as an object value", `import { Modal } from "react-native"; const controls = { Modal: Modal };`],
    ["an empty list", `import { Modal } from "react-native"; const a = <Modal supportedOrientations={[]} />;`],
    ["an empty list with a cast", `import { Modal } from "react-native"; const a = <Modal supportedOrientations={[] as Any} />;`],
    ["an undefined list", `import { Modal } from "react-native"; const a = <Modal supportedOrientations={undefined} />;`],
    ["a null list", `import { Modal } from "react-native"; const a = <Modal supportedOrientations={null} />;`],
    ["a prop with no value", `import { Modal } from "react-native"; const a = <Modal supportedOrientations />;`],
  ])("catches %s without it", (_, source) => {
    expect(modalsIn("x.tsx", source)).toEqual({ found: 1, missing: ["x.tsx:1"] });
  });

  it.each([
    ["an imported Modal", `import { Modal } from "react-native"; const a = <Modal supportedOrientations={ALL}><b /></Modal>;`],
    ["a required Modal", `const { Modal } = require("react-native"); const a = <Modal supportedOrientations={ALL} />;`],
    ["a Modal destructured from a namespace", `import * as RN from "react-native"; const { Modal } = RN; const a = <Modal supportedOrientations={ALL} />;`],
  ])("passes %s that states it", (_, source) => {
    expect(modalsIn("x.tsx", source)).toEqual({ found: 1, missing: [] });
  });

  it.each([
    ["another component called Modal", `import { Modal } from "./mine"; const a = <Modal />;`],
    ["another module's re-export", `export { Modal } from "./mine";`],
    ["import type", `import type { Modal } from "react-native"; let a: Modal;`],
    ["an inline type import", `import { type Modal, View } from "react-native"; let a: Modal;`],
    ["export type", `export type { Modal } from "react-native";`],
    ["an object key", `import { Modal } from "react-native"; const a = { Modal: 1 };`],
    ["other names taken from react-native", `const { View } = require("react-native"); export { Text } from "react-native";`],
  ])("ignores %s", (_, source) => {
    expect(modalsIn("x.tsx", source)).toEqual({ found: 0, missing: [] });
  });
});
