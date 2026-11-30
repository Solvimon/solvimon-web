import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { mentionedNames, pruneUnusedTokens } from './scripts/prune-unused-tokens.mjs';

// The SDK's styles live in each component's shadow root, where `:root` matches nothing. Every `:root` rule (the
// design tokens, the brand defaults) is also written for `:host`, so the variables reach the components. Vite runs
// this when it inlines the CLI-built .sdk/tailwind.css into the components.
const rootToHost = {
    postcssPlugin: 'root-to-host',
    Rule(rule) {
        if (rule.selectors.includes(':root') && !rule.selectors.includes(':host')) {
            rule.selectors = [...rule.selectors, ':host'];
        }
    },
};

// Token names the SDK and ui use outside the stylesheet. ui's own dist/tailwind.css is left out: it inlines every
// token definition, so it would make them all look used.
const externalTokenNames = mentionedNames(
    ['src/**/*.{vue,ts,css}', 'node_modules/@solvimon/solvimon-ui/dist/**/*.{js,mjs,css}'],
    [
        'node_modules/@solvimon/solvimon-ui/dist/node_modules/**',
        'node_modules/@solvimon/solvimon-ui/dist/tailwind.css',
    ],
);

export default {
    plugins: [tailwindcss, autoprefixer, rootToHost, pruneUnusedTokens(externalTokenNames)],
};
