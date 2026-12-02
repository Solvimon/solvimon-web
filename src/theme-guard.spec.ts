import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { added, rawColourClasses } from '@solvimon/tailwind-config/guard.mjs';

// Colour classes must come from the design tokens. The baseline lists the raw palette classes
// each file still uses: it may only shrink. After migrating a file, regenerate it with
// UPDATE_THEME_GUARD=1 npx vitest run src/theme-guard.spec.ts
// Compares distinct classes per file, so another use of a class a file already lists passes;
// count occurrences if the baseline ever needs to catch that.
// Path strings, not URL objects: jsdom replaces the global URL, which node:fs rejects.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const baselineFile = join(here, 'theme-guard.baseline.json');

const current = rawColourClasses(root);
if (process.env.UPDATE_THEME_GUARD) {
    writeFileSync(baselineFile, `${JSON.stringify(current, null, 4)}\n`);
}
const baseline: Record<string, string[]> = JSON.parse(readFileSync(baselineFile, 'utf8'));

describe('theme guard', () => {
    it('adds no colour class outside the design tokens', () => {
        expect(added(current, baseline)).toEqual({});
    });

    it('keeps the baseline to classes still in use', () => {
        expect(added(baseline, current)).toEqual({});
    });
});
