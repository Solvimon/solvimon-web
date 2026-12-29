import { describe, it, expect } from 'vitest';
import { publicEntries, uncoveredExports, loadFailures } from './check-entry-imports.mjs';

const packageJson = {
    name: '@solvimon/solvimon-web',
    exports: {
        '.': { types: './dist/index.d.ts', default: './dist/index.mjs' },
        './core': { types: './dist/core/index.d.ts', default: './dist/core/index.mjs' },
        './screens/checkout': { default: './dist/screens/Checkout/Checkout.mjs' },
    },
};

describe('publicEntries', () => {
    it('names the root entry by the package itself and the rest by their subpath', () => {
        expect(publicEntries(packageJson)).toStrictEqual([
            { specifier: '@solvimon/solvimon-web', file: './dist/index.mjs' },
            { specifier: '@solvimon/solvimon-web/core', file: './dist/core/index.mjs' },
            {
                specifier: '@solvimon/solvimon-web/screens/checkout',
                file: './dist/screens/Checkout/Checkout.mjs',
            },
        ]);
    });

    it('leaves out an export that points at no module a host can import', () => {
        const entries = publicEntries({
            name: 'pkg',
            exports: {
                '.': { default: './dist/index.mjs' },
                './package.json': './package.json',
                './styles': { default: './dist/style.css' },
                './types-only': { types: './dist/only.d.ts' },
            },
        });

        expect(entries.map(({ file }) => file)).toStrictEqual(['./dist/index.mjs']);
    });

    it('reads an entry written with an import condition rather than a default', () => {
        const entries = publicEntries({
            name: 'pkg',
            exports: { './core': { types: './d.ts', import: './dist/core/index.mjs' } },
        });

        expect(entries).toStrictEqual([{ specifier: 'pkg/core', file: './dist/core/index.mjs' }]);
    });
});

describe('uncoveredExports', () => {
    it('names an entry this check could not load, so it cannot drop out unnoticed', () => {
        const uncovered = uncoveredExports({
            name: 'pkg',
            exports: {
                '.': { default: './dist/index.mjs' },
                './package.json': './package.json',
                './styles': { default: './dist/style.css' },
            },
        });

        expect(uncovered).toStrictEqual(['./styles']);
    });

    it('says nothing when every entry but package.json is a module', () => {
        const uncovered = uncoveredExports({
            name: 'pkg',
            exports: {
                '.': { default: './dist/index.mjs' },
                './package.json': './package.json',
            },
        });

        expect(uncovered).toStrictEqual([]);
    });
});

describe('loadFailures', () => {
    it('reports every entry that throws, naming it and the first line of the reason', () => {
        const entries = [
            { specifier: 'pkg', file: './a.mjs' },
            { specifier: 'pkg/b', file: './b.mjs' },
            { specifier: 'pkg/c', file: './c.mjs' },
        ];

        const failures = loadFailures(entries, (file) => {
            if (file === './b.mjs') throw new Error('document is not defined\n    at <anonymous>');
        });

        expect(failures).toStrictEqual(['pkg/b (./b.mjs): document is not defined']);
    });

    it('keeps loading after a failure, so one broken entry does not hide the others', () => {
        const entries = [
            { specifier: 'pkg', file: './a.mjs' },
            { specifier: 'pkg/b', file: './b.mjs' },
        ];

        const failures = loadFailures(entries, () => {
            throw new Error('boom');
        });

        expect(failures).toHaveLength(2);
    });
});
