import { readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

/**
 * Every TypeScript and JavaScript file in a folder and its subfolders, as full
 * paths.
 */
export function sourceFilesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.[cm]?[jt]sx?$/.test(name))
    .map((name) => join(folder, name));
}

/**
 * The imports of one file that leave the folder, as "<file> imports
 * <specifier>". Only a relative path that stays in the folder is allowed: no
 * package, no Node built-in, and no path worked out at run time.
 */
export function importsLeaving(
  folder: string,
  file: string,
  text = readFileSync(file, 'utf8'),
): string[] {
  return specifiersOf(file, text)
    .filter(({ literal, value }) => !literal || !stays(folder, file, value))
    .map(({ value }) => `${relative(folder, file)} imports ${value}`);
}

/**
 * The imports of one file under a folder that load from a testing/ folder, as
 * "<file> imports <specifier>". Specs and files inside testing/ may do so; the
 * rest is what runs in production.
 */
export function importsOfTesting(
  folder: string,
  file: string,
  text = readFileSync(file, 'utf8'),
): string[] {
  const name = relative(folder, file);
  if (/\.spec\.[cm]?[jt]sx?$/.test(name) || inTesting(name)) return [];
  return specifiersOf(file, text)
    .filter(
      ({ literal, value }) =>
        literal &&
        value.startsWith('.') &&
        inTesting(relative(folder, resolve(dirname(file), value))),
    )
    .map(({ value }) => `${name} imports ${value}`);
}

function inTesting(path: string): boolean {
  return path.split(sep).includes('testing');
}

function stays(folder: string, file: string, specifier: string): boolean {
  if (!/^\.\.?(\/|$)/.test(specifier)) return false;
  const path = relative(folder, resolve(dirname(file), specifier));
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

interface Specifier {
  value: string;
  // False for a path worked out at run time; value is then its source text
  literal: boolean;
}

function specifiersOf(file: string, text: string): Specifier[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: Specifier[] = [];
  const visit = (node: ts.Node): void => {
    const specifier = specifierNode(node);
    if (specifier) {
      const literal = ts.isStringLiteralLike(specifier);
      found.push({
        value: literal ? specifier.text : specifier.getText(source),
        literal,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

// What a node imports from: import and export declarations, import x =
// require(), import('x') types, and require() and import() calls.
function specifierNode(node: ts.Node): ts.Node | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier;
  }
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node)) {
    return ts.isLiteralTypeNode(node.argument)
      ? node.argument.literal
      : node.argument;
  }
  if (ts.isCallExpression(node)) {
    const { expression } = node;
    const loads =
      expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(expression) && expression.text === 'require');
    return loads ? node.arguments[0] : undefined;
  }
  return undefined;
}
