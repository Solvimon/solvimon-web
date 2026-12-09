import { execFileSync } from 'child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

/**
 * `names` and everything they need to run, as installed here. Optional dependencies are followed
 * as well as required ones: a bundler's platform binary — `@rollup/rollup-darwin-arm64` and its
 * like — is optional in the manifest and not optional at all in practice.
 */
function installClosure(names, nodeModules) {
    const found = new Set();
    const queue = [...names];

    while (queue.length) {
        const name = queue.shift();
        const manifest = join(nodeModules, name, 'package.json');
        if (found.has(name) || !existsSync(manifest)) continue;
        found.add(name);
        const { dependencies = {}, optionalDependencies = {} } = JSON.parse(
            readFileSync(manifest, 'utf-8'),
        );
        queue.push(...Object.keys(dependencies), ...Object.keys(optionalDependencies));
    }

    return [...found].sort();
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Where the host is built. Outside the repository on purpose, as the consumer type check is: Node
 * and every bundler resolve from a file's real path, so a fixture inside the repo walks up into
 * this repository's own `node_modules` and finds packages no consumer can install. Built there, it
 * would prove nothing.
 *
 * A directory of its own per run, so two suites on one machine cannot empty each other's build
 * halfway through.
 */
const consumerHostDir = () => mkdtempSync(join(tmpdir(), 'solvimon-consumer-host-'));

/** What a host installs beside the SDK: its peer dependency, and the bundler it builds with. */
const HOST_DEPENDENCIES = ['vue', 'vite'];

/**
 * Builds the consumer host against the packed tarball, and returns where its static output is.
 *
 * `npm pack` is what makes this a test of the published package rather than of `dist/`: it applies
 * `files` and `exports`, so an entry point left out of either fails here rather than at a customer.
 */
export function buildConsumerHost() {
    const CONSUMER_HOST_DIR = consumerHostDir();

    const packageDir = join(CONSUMER_HOST_DIR, 'node_modules', '@solvimon', 'solvimon-web');
    mkdirSync(packageDir, { recursive: true });

    const tarball = execFileSync(
        'npm',
        ['pack', '--silent', '--pack-destination', CONSUMER_HOST_DIR],
        {
            cwd: ROOT,
            encoding: 'utf-8',
        },
    ).trim();

    execFileSync('tar', [
        '-xzf',
        join(CONSUMER_HOST_DIR, tarball),
        '-C',
        packageDir,
        '--strip-components=1',
    ]);

    for (const dependency of installClosure(HOST_DEPENDENCIES, join(ROOT, 'node_modules'))) {
        cpSync(
            join(ROOT, 'node_modules', dependency),
            join(CONSUMER_HOST_DIR, 'node_modules', dependency),
            { recursive: true, dereference: true },
        );
    }

    // The page itself, not the spec that drives it: that stays here and runs against the build.
    for (const file of ['index.html', 'host.ts', 'package.json']) {
        cpSync(join(ROOT, 'tests/consumer-host', file), join(CONSUMER_HOST_DIR, file));
    }

    // Built the way a consumer builds: bare specifiers resolved from the fixture's own
    // `node_modules`, so the package's `exports` map is what decides whether this compiles.
    writeFileSync(
        join(CONSUMER_HOST_DIR, 'vite.config.mjs'),
        [
            "import { defineConfig } from 'vite';",
            '',
            'export default defineConfig({',
            // Vue's bundler build reads these compile-time flags, and nothing defines them for a
            // host that bundles Vue without `@vitejs/plugin-vue` — which a host using the SDK's
            // custom elements has no reason to add. Undefined, the page throws a ReferenceError
            // and the element renders nothing. A consumer has to do exactly this; the README says
            // so, and this fixture is what keeps that true.
            '    define: {',
            '        __VUE_OPTIONS_API__: "true",',
            '        __VUE_PROD_DEVTOOLS__: "false",',
            '        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",',
            '    },',
            // No `root`: the build runs with this directory as its cwd, and naming it as well
            // would disagree with it wherever the path is a symlink, as /var is on macOS.
            '    logLevel: "warn",',
            '    build: { target: "es2022", emptyOutDir: true },',
            '});',
            '',
        ].join('\n'),
    );

    execFileSync(
        process.execPath,
        [
            join(CONSUMER_HOST_DIR, 'node_modules/vite/bin/vite.js'),
            'build',
            '--config',
            'vite.config.mjs',
        ],
        { cwd: CONSUMER_HOST_DIR, stdio: 'inherit' },
    );

    const out = join(CONSUMER_HOST_DIR, 'dist');
    if (!existsSync(join(out, 'index.html'))) {
        throw new Error(`The consumer host did not build: no index.html in ${out}`);
    }

    return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const out = buildConsumerHost();
    process.stdout.write(`The consumer host built against the packed package: ${out}\n`);
}
