import { createRequire } from 'module';
import { existsSync, readFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { resolveSafePath } from '../safe-path.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The module an export condition points at, whichever of the two spellings it uses. */
const entryFile = (target) =>
    typeof target === 'string' ? target : (target?.default ?? target?.import);

const isModule = (file) => Boolean(file?.endsWith('.mjs'));

/**
 * Every entry a consumer can import, as `package.json` offers it. The `exports` map is the whole
 * public surface, so reading it here means a new entry is covered the day it is added rather than
 * when somebody remembers to list it.
 *
 * @param {object} packageJson
 * @returns {{ specifier: string, file: string }[]}
 */
export function publicEntries(packageJson) {
    return Object.entries(packageJson.exports ?? {})
        .filter(([, target]) => isModule(entryFile(target)))
        .map(([subpath, target]) => ({
            specifier: subpath === '.' ? packageJson.name : subpath.replace('.', packageJson.name),
            file: entryFile(target),
        }))
        .sort((a, b) => a.specifier.localeCompare(b.specifier));
}

/**
 * Export subpaths this check cannot load, which is a finding rather than a detail: an entry that
 * quietly stops being covered leaves the same hole the check exists to close. `./package.json` is
 * the one subpath a package is expected to expose that is not a module.
 *
 * @param {object} packageJson
 * @returns {string[]}
 */
export function uncoveredExports(packageJson) {
    return Object.entries(packageJson.exports ?? {})
        .filter(([subpath]) => subpath !== './package.json')
        .filter(([, target]) => !isModule(entryFile(target)))
        .map(([subpath]) => subpath)
        .sort();
}

/**
 * Loads every entry with `require`, which both the README and `engines` promise works from Node
 * 20.19 — the release that unflagged `require(esm)`. Running it on that exact version is the point:
 * it is the floor, and no other job ever runs it.
 *
 * `require` rather than `import` because it is the stricter of the two and tests both claims at
 * once. It evaluates each module, so a top-level `window`, `document` or `customElements` throws
 * here, which is the README's "importing an entry on the server is safe"; and it rejects a module
 * graph containing top-level await, which is what would quietly break `require()` for a host.
 *
 * @param {{ specifier: string, file: string }[]} entries
 * @param {(file: string) => unknown} load
 * @returns {string[]} one message per entry that failed, empty when all loaded
 */
export function loadFailures(entries, load) {
    const failures = [];

    for (const { specifier, file } of entries) {
        try {
            load(file);
        } catch (error) {
            failures.push(`${specifier} (${file}): ${error.message.split('\n')[0]}`);
        }
    }

    return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));
    const entries = publicEntries(packageJson);

    if (entries.length === 0) {
        console.error('No entries found in the package.json "exports" map.');
        process.exit(1);
    }

    const uncovered = uncoveredExports(packageJson);
    if (uncovered.length > 0) {
        console.error(
            'These export subpaths name no ES module, so this check cannot load them:\n' +
                `${uncovered.map((subpath) => `  - ${subpath}`).join('\n')}\n` +
                'Point them at a .mjs file, or add them beside "./package.json" in uncoveredExports.',
        );
        process.exit(1);
    }

    const missing = entries.filter(({ file }) => !existsSync(resolveSafePath(file, ROOT)));
    if (missing.length > 0) {
        console.error(
            `Build the package first — ${missing.length} of ${entries.length} entries are not in dist:\n` +
                missing.map(({ file }) => `  - ${file}`).join('\n'),
        );
        process.exit(1);
    }

    const require = createRequire(import.meta.url);
    const failures = loadFailures(entries, (file) => require(resolveSafePath(file, ROOT)));

    if (failures.length > 0) {
        console.error(
            `${failures.length} of ${entries.length} entries do not load on Node ${process.versions.node}:\n` +
                failures.map((failure) => `  - ${failure}`).join('\n'),
        );
        process.exit(1);
    }

    console.log(
        `All ${entries.length} entries load with require() on Node ${process.versions.node}, ` +
            'with no browser globals present.',
    );
}
