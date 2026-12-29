import { describe, it, expect } from 'vitest';
import { trimVendoredTypes } from './trim-vendored-types.mjs';

const pkg = (files: Record<string, string>) =>
    new Map(Object.entries(files).map(([path, text]) => [`/pkg/${path}`, text]));

const trim = (files: Record<string, string>, names: string[]) => {
    const { trimmed, unresolved } = trimVendoredTypes(pkg(files), names);
    return {
        unresolved,
        files: Object.fromEntries(
            [...trimmed].map(([path, text]) => [path.slice('/pkg/'.length), text]),
        ),
    };
};

describe('trimVendoredTypes', () => {
    it('keeps a type the SDK names and drops the one beside it that nothing reaches', () => {
        const { files } = trim(
            {
                'index.d.ts': "export * from './types/Used';\n",
                'types/Used.d.ts':
                    'export interface Used {\n    id: string;\n}\nexport interface Unused {\n    id: string;\n}\n',
            },
            ['Used'],
        );

        expect(files['types/Used.d.ts']).toBe('export interface Used {\n    id: string;\n}\n');
    });

    it('follows a reference into another module and narrows the import to what is left', () => {
        const { files } = trim(
            {
                'index.d.ts': "export * from './types/Order';\nexport * from './types/Money';\n",
                'types/Order.d.ts':
                    "import type { Amount, Tax } from './Money';\nexport interface Order {\n    total: Amount;\n}\n",
                'types/Money.d.ts': 'export type Amount = string;\nexport type Tax = string;\n',
            },
            ['Order'],
        );

        expect(files['types/Order.d.ts']).toBe(
            "import type { Amount } from './Money';\nexport interface Order {\n    total: Amount;\n}\n",
        );
        expect(files['types/Money.d.ts']).toBe('export type Amount = string;\n');
    });

    it('leaves out a module nothing reaches, and the barrel stops re-exporting it', () => {
        const { files } = trim(
            {
                'index.d.ts': "export * from './types/Used';\nexport * from './types/Other';\n",
                'types/Used.d.ts': 'export type Used = string;\n',
                'types/Other.d.ts': 'export type Other = string;\n',
            },
            ['Used'],
        );

        expect(Object.keys(files).sort()).toStrictEqual(['index.d.ts', 'types/Used.d.ts']);
        expect(files['index.d.ts']).toBe("export * from './types/Used';\n");
    });

    it("keeps `export {}`, without which a module's own types join what the barrel re-exports", () => {
        const { files } = trim(
            {
                'index.d.ts': "export * from './types/Order';\n",
                'types/Order.d.ts':
                    'type Name = string;\nexport interface Order {\n    buyer: Name;\n}\nexport {};\n',
            },
            ['Order'],
        );

        expect(files['types/Order.d.ts']).toBe(
            'type Name = string;\nexport interface Order {\n    buyer: Name;\n}\nexport {};\n',
        );
    });

    it('follows a name imported from the package barrel to the module that declares it', () => {
        const { files } = trim(
            {
                'index.d.ts': "export * from './types/Order';\nexport * from './types/Money';\n",
                'types/Order.d.ts':
                    "import type { Amount } from '../index';\nexport interface Order {\n    total: Amount;\n}\n",
                'types/Money.d.ts': 'export type Amount = string;\nexport type Tax = string;\n',
            },
            ['Order'],
        );

        expect(files['types/Money.d.ts']).toBe('export type Amount = string;\n');
        expect(files['types/Order.d.ts']).toContain("import type { Amount } from '../index';");
    });

    it('leaves an import and a re-export from outside the package alone', () => {
        const { files } = trim(
            {
                'index.d.ts': "export * from './types/Order';\n",
                'types/Order.d.ts':
                    "import type { ResultCode } from '@adyen/adyen-web';\nexport * from '@adyen/adyen-web';\nexport interface Order {\n    result: ResultCode;\n}\n",
            },
            ['Order'],
        );

        expect(files['types/Order.d.ts']).toContain(
            "import type { ResultCode } from '@adyen/adyen-web';",
        );
        expect(files['types/Order.d.ts']).toContain("export * from '@adyen/adyen-web';");
    });

    it('reports a name the SDK imports that the package exports nowhere', () => {
        const { unresolved } = trim(
            {
                'index.d.ts': "export * from './types/Used';\n",
                'types/Used.d.ts': 'export type Used = string;\n',
            },
            ['Used', 'Gone'],
        );

        expect(unresolved).toStrictEqual(['Gone']);
    });
});
