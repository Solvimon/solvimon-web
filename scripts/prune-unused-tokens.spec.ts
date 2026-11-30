import postcss from 'postcss';
import { pruneUnusedTokens } from './prune-unused-tokens.mjs';

const prune = async (css: string, external: string[] = []) =>
    (await postcss([pruneUnusedTokens(new Set(external))]).process(css, { from: undefined })).css;

describe('pruneUnusedTokens', () => {
    it('drops token definitions nothing references', async () => {
        const css = await prune(
            '@layer tokens { :root, :host { --used: red; --unused: blue; } } .a { color: var(--used); }',
        );

        expect(css).toContain('--used: red');
        expect(css).not.toContain('--unused');
    });

    it('keeps tokens a kept token points at', async () => {
        const css = await prune(
            ':root { --gray-100: #eee; --bg-surface: var(--gray-100); --other: #000; } .a { background: var(--bg-surface); }',
        );

        expect(css).toContain('--gray-100: #eee');
        expect(css).toContain('--bg-surface');
        expect(css).not.toContain('--other');
    });

    it('keeps tokens mentioned outside the stylesheet', async () => {
        const css = await prune(':host { --only-in-js: red; }', ['--only-in-js']);

        expect(css).toContain('--only-in-js');
    });

    it('leaves custom properties outside :root and :host alone', async () => {
        const css = await prune('.card { --local: 1px; }');

        expect(css).toContain('--local');
    });
});
