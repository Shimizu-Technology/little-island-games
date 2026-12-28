/**
 * Reef Builder's load edges, read from the syntax tree (RB1.17 review 1, #676): which imports load with a module and
 * which wait for a first draw. Every way a module can name another counts, by its syntax, never a text pattern:
 *
 * - **Eager:** `import … from`, a side-effect-only `import "…"`, `export … from`, `import x = require()` and `require()`
 *   all load the named module with the module that names it.
 * - **Waiting:** `import()`. It is `lazy` when it sits in an arrow passed straight to `React.lazy`, the one way a Reef
 *   module may load a drawn part.
 *
 * An edge TypeScript erases (`import type`, `export type`, or an import or export whose every name is a type) is left
 * out. Paths resolve the way Metro resolves them (reading-clock.ts's resolver), one edge for each file a path can name.
 */
import { readFileSync } from "node:fs";
import ts from "typescript";
import { resolveAll } from "./reading-clock";

export type ReefEdgeKind = "import" | "export" | "import-equals" | "require" | "dynamic";
export type ReefEdge = {
  readonly from: string;
  readonly spec: string;
  /** The app file it names, or undefined for a package. */
  readonly to: string | undefined;
  readonly kind: ReefEdgeKind;
  /** Loads with the module that names it. */
  readonly eager: boolean;
  /** An `import()` in an arrow passed straight to `React.lazy`. */
  readonly lazy: boolean;
};

/** True when `call` sits in an arrow function that is `React.lazy`'s (or a bare `lazy`'s) first argument. */
function insideReactLazy(call: ts.Node): boolean {
  let n: ts.Node | undefined = call.parent;
  while (n && !ts.isFunctionLike(n)) n = n.parent;
  if (!n || !ts.isArrowFunction(n)) return false;
  const host = n.parent;
  if (!host || !ts.isCallExpression(host) || host.arguments[0] !== n) return false;
  const callee = host.expression;
  return (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "React" && callee.name.text === "lazy")
    || (ts.isIdentifier(callee) && callee.text === "lazy");
}

/** Every runtime edge of `file` (a path from the repository's root). */
export function reefRuntimeEdges(file: string): ReefEdge[] {
  const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const out: ReefEdge[] = [];
  const add = (spec: string, kind: ReefEdgeKind, lazy = false) => {
    const targets = resolveAll(".", file, spec);
    for (const to of targets.length ? targets : [undefined]) out.push({ from: file, spec, to, kind, eager: kind !== "dynamic", lazy });
  };
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteralLike(n.moduleSpecifier)) {
      const clause = n.importClause, named = clause?.namedBindings;
      const types = !!clause && (clause.isTypeOnly || (!clause.name && !!named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly)));
      if (!types) add(n.moduleSpecifier.text, "import");
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteralLike(n.moduleSpecifier)) {
      const named = n.exportClause;
      const types = n.isTypeOnly || (!!named && ts.isNamedExports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly));
      if (!types) add(n.moduleSpecifier.text, "export");
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteralLike(n.moduleReference.expression)) {
      if (!n.isTypeOnly) add(n.moduleReference.expression.text, "import-equals");
    } else if (ts.isCallExpression(n) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
      if (n.expression.kind === ts.SyntaxKind.ImportKeyword) add(n.arguments[0].text, "dynamic", insideReactLazy(n));
      else if (ts.isIdentifier(n.expression) && n.expression.text === "require") add(n.arguments[0].text, "require");
    }
    ts.forEachChild(n, visit);
  };
  visit(tree);
  return out;
}

/** Every app file that loads with `from` (itself included): its eager edges, and theirs. */
export function reefEagerClosure(...from: string[]): Set<string> {
  const seen = new Set<string>(from), queue = [...from];
  for (let i = 0; i < queue.length; i++) {
    for (const e of reefRuntimeEdges(queue[i]!)) {
      if (!e.eager || !e.to || seen.has(e.to)) continue;
      seen.add(e.to);
      queue.push(e.to);
    }
  }
  return seen;
}
