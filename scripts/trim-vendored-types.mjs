import ts from 'typescript';
import { dirname, resolve } from 'path';

/**
 * Drops from a vendored package's declarations everything the SDK's own declarations cannot reach.
 *
 * `@solvimon/solvimon-types` is emitted whole because its barrel exports every module, and the
 * modules import one another freely: the SDK's declarations name 58 of its types, declared in 35
 * modules, whose import closure is all but one of its files. So the trim cannot work on modules. It
 * works on declarations — keep the names the SDK reaches and the declarations those reach in turn —
 * and a file is kept only for what survives in it.
 *
 * Over-keeping is the safe direction, so a reference is any identifier a kept declaration mentions
 * other than a property's own name. What is kept is still type-checked: `types:check-consumer`
 * compiles the published declarations the way a consumer without `skipLibCheck` does, so a
 * declaration this drops while something still names it fails the build.
 */

/**
 * The name a statement declares, or `undefined` for one that declares nothing (an import, a
 * re-export). A `declare const` is read for its first declarator, which is all `tsc` emits; one
 * declaring several would keep or drop them together, and `types:check-consumer` would say so.
 */
function declaredName(statement) {
    if (ts.isVariableStatement(statement)) {
        const [declaration] = statement.declarationList.declarations;
        return declaration && ts.isIdentifier(declaration.name) ? declaration.name.text : undefined;
    }
    return statement.name && ts.isIdentifier(statement.name) ? statement.name.text : undefined;
}

const isExported = (statement) =>
    Boolean(statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword));

/** The file `specifier` points at from `file`, or `undefined` when it is outside `sources`. */
function resolveSpecifier(file, specifier, sources) {
    if (!specifier.startsWith('.')) return undefined;
    const path = resolve(dirname(file), specifier);
    return [`${path}.d.ts`, resolve(path, 'index.d.ts')].find((candidate) =>
        sources.has(candidate),
    );
}

/** One declaration file, read for the three things the trim needs: what it declares, exports and imports. */
function parseModule(file, text, sources) {
    const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    /** @type {Map<string, import('typescript').Statement[]>} declared name -> its statements, which may merge */
    const declarations = new Map();
    /** @type {Map<string, { file: string, name: string }>} local name -> the declaration it stands for */
    const imports = new Map();
    const exported = new Set();

    for (const statement of sourceFile.statements) {
        if (ts.isImportDeclaration(statement)) {
            const target = resolveSpecifier(file, statement.moduleSpecifier.text, sources);
            const bindings = statement.importClause?.namedBindings;
            if (target && bindings && ts.isNamedImports(bindings)) {
                for (const element of bindings.elements) {
                    imports.set(element.name.text, {
                        file: target,
                        name: (element.propertyName ?? element.name).text,
                    });
                }
            }
            continue;
        }

        const name = declaredName(statement);
        if (!name) continue;
        if (!declarations.has(name)) declarations.set(name, []);
        declarations.get(name).push(statement);
        if (isExported(statement)) exported.add(name);
    }

    return { sourceFile, declarations, imports, exported };
}

/** Every identifier a statement mentions, less the names of the properties it declares. */
function referencedNames(statement) {
    const names = new Set();

    const visit = (node) => {
        if (ts.isPropertySignature(node) || ts.isPropertyDeclaration(node)) {
            if (node.type) visit(node.type);
            return;
        }
        if (ts.isPropertyAssignment(node)) {
            visit(node.initializer);
            return;
        }
        if (ts.isIdentifier(node)) {
            names.add(node.text);
            return;
        }
        node.forEachChild(visit);
    };

    statement.forEachChild(visit);
    return names;
}

/**
 * The declarations `rootNames` reach in `sources`, as `file` -> set of declared names.
 *
 * @param {Map<string, string>} sources declaration file path -> its text
 * @param {Iterable<string>} rootNames the names the SDK's declarations import from the package
 */
function reachableDeclarations(sources, rootNames) {
    const modules = new Map(
        [...sources].map(([file, text]) => [file, parseModule(file, text, sources)]),
    );

    // The package's barrel exports every module, so an exported name belongs to one file.
    const owners = new Map();
    for (const [file, module] of modules) {
        for (const name of module.exported) if (!owners.has(name)) owners.set(name, file);
    }

    const unresolved = [];
    const queue = [];
    for (const name of rootNames) {
        const file = owners.get(name);
        if (file) queue.push({ file, name });
        else unresolved.push(name);
    }

    /** @type {Map<string, Set<string>>} */
    const kept = new Map();

    while (queue.length) {
        const { file, name } = queue.pop();
        if (kept.get(file)?.has(name)) continue;
        if (!kept.has(file)) kept.set(file, new Set());
        kept.get(file).add(name);

        const module = modules.get(file);
        const statements = module.declarations.get(name);

        // Two of the package's own modules import from its barrel rather than from a sibling. The
        // barrel declares nothing, so follow the name to the module that exports it.
        if (!statements) {
            const declaring = owners.get(name);
            if (declaring && declaring !== file) queue.push({ file: declaring, name });
            continue;
        }

        for (const statement of statements) {
            for (const referenced of referencedNames(statement)) {
                const imported = module.imports.get(referenced);
                if (imported) queue.push(imported);
                else if (module.declarations.has(referenced))
                    queue.push({ file, name: referenced });
            }
        }
    }

    return { kept, unresolved, modules };
}

/** The elements of a named import or export that still stand for a kept declaration. */
const survivingElements = (elements, target, kept) =>
    elements.filter((element) =>
        kept.get(target)?.has((element.propertyName ?? element.name).text),
    );

/** The import statement `statement` becomes once only its kept bindings are left, or `undefined`. */
function trimImport(statement, file, kept, sources) {
    const bindings = statement.importClause?.namedBindings;
    const target = resolveSpecifier(file, statement.moduleSpecifier.text, sources);
    // Anything but a named import of a file being trimmed — a package import, a namespace — stands.
    if (!target || !bindings || !ts.isNamedImports(bindings)) return statement.getText();

    const elements = survivingElements(bindings.elements, target, kept);
    if (elements.length === 0) return undefined;

    const type = statement.importClause.isTypeOnly ? 'type ' : '';
    return `import ${type}{ ${elements.map((element) => element.getText()).join(', ')} } from ${statement.moduleSpecifier.getText()};`;
}

/**
 * The export statement `statement` becomes, or `undefined` when nothing is left behind it.
 *
 * `export {}` carries no name but is not noise: without it a declaration file's un-exported types
 * become part of what `export *` re-exports, and two files that both declare a `Name` then collide.
 * `tsc` writes it into exactly the files that have un-exported declarations, so it is kept wherever
 * it stands.
 */
function trimExport(statement, file, kept, sources) {
    const specifier = statement.moduleSpecifier;
    if (!specifier || !ts.isStringLiteral(specifier)) return statement.getText();

    // A re-export from outside the package stands, as an import of one does; only a file being
    // trimmed can lose what is behind it.
    const target = resolveSpecifier(file, specifier.text, sources);
    if (!target) return statement.getText();
    if (!kept.has(target)) return undefined;

    const clause = statement.exportClause;
    if (!clause || !ts.isNamedExports(clause)) return statement.getText();

    const elements = survivingElements(clause.elements, target, kept);
    if (elements.length === 0) return undefined;

    return `export { ${elements.map((element) => element.getText()).join(', ')} } from ${specifier.getText()};`;
}

/**
 * `sources`, with every declaration `rootNames` cannot reach removed and every file that keeps
 * nothing left out. A re-export of a file that keeps nothing goes too, which is what shrinks the
 * package's barrel.
 *
 * @param {Map<string, string>} sources declaration file path -> its text
 * @param {Iterable<string>} rootNames the names the SDK's declarations import from the package
 * @returns {{ trimmed: Map<string, string>, unresolved: string[] }}
 */
export function trimVendoredTypes(sources, rootNames) {
    const { kept, unresolved, modules } = reachableDeclarations(sources, rootNames);
    const trimmed = new Map();

    for (const [file, { sourceFile }] of modules) {
        const keptNames = kept.get(file);
        const lines = [];
        // A file earns its place by declaring or re-exporting something; `export {}` alone does not.
        let keepsSomething = false;

        for (const statement of sourceFile.statements) {
            if (ts.isImportDeclaration(statement)) {
                const narrowed = trimImport(statement, file, kept, sources);
                if (narrowed) lines.push(narrowed);
                continue;
            }

            if (ts.isExportDeclaration(statement)) {
                const narrowed = trimExport(statement, file, kept, sources);
                if (narrowed) lines.push(narrowed);
                if (narrowed && statement.moduleSpecifier) keepsSomething = true;
                continue;
            }

            const name = declaredName(statement);
            if (name && keptNames?.has(name)) {
                // From the start of its documentation, so a kept type keeps the comment above it.
                lines.push(
                    sourceFile.text.slice(statement.getStart(sourceFile, true), statement.end),
                );
                keepsSomething = true;
            }
        }

        if (keepsSomething) trimmed.set(file, `${lines.join('\n')}\n`);
    }

    return { trimmed, unresolved };
}
