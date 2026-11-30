// The design tokens define every custom property desk uses (accent hues, feedback ramps, chrome roles…), and the SDK
// inlines them into the stylesheet every entry adopts. This drops the token definitions nothing in the SDK reads.
// A token is kept when the stylesheet references it, when any file in `sources` mentions it (ui's built JS and CSS
// set and read tokens outside Tailwind: component-styles, inline styles, getPropertyValue), or when a kept token's
// value references it (semantic roles point at primitives).
import { readFileSync } from 'node:fs';
import { glob } from 'glob';

const TOKEN_RULE = /(^|,)\s*:(root|host)\s*(,|$)/;
const NAME = /--[\w-]+/g;

export const mentionedNames = (patterns, ignore = []) => {
    const names = new Set();
    for (const file of glob.sync(patterns, { nodir: true, ignore })) {
        for (const [name] of readFileSync(file, 'utf8').matchAll(NAME)) names.add(name);
    }
    return names;
};

export const pruneUnusedTokens = (externalNames = new Set()) => ({
    postcssPlugin: 'prune-unused-tokens',
    OnceExit(root) {
        const definitions = new Map();
        const referenced = new Set(externalNames);

        root.walkDecls((decl) => {
            const isToken =
                decl.prop.startsWith('--') && TOKEN_RULE.test(decl.parent?.selector ?? '');
            if (isToken) {
                definitions.set(decl.prop, [...(definitions.get(decl.prop) ?? []), decl]);
            } else {
                for (const [name] of decl.value.matchAll(NAME)) referenced.add(name);
            }
        });

        const kept = new Set();
        const pending = [...referenced].filter((name) => definitions.has(name));
        while (pending.length) {
            const name = pending.pop();
            if (kept.has(name)) continue;
            kept.add(name);
            for (const decl of definitions.get(name)) {
                for (const [ref] of decl.value.matchAll(NAME)) {
                    if (definitions.has(ref) && !kept.has(ref)) pending.push(ref);
                }
            }
        }

        for (const [name, decls] of definitions) {
            if (!kept.has(name)) decls.forEach((decl) => decl.remove());
        }
    },
});
