import { readFileSync, readdirSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'yaml';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WORKFLOWS = join(ROOT, '.github/workflows');

/** The registry this package is published to. The GitLab one it installs from is another thing. */
const NPM_REGISTRY = 'registry.npmjs.org';

/**
 * Publishing goes through npm's trusted publishing: the workflow exchanges its OIDC token for a
 * short-lived credential, and a reviewer approves the `npm` environment first. A long-lived token
 * is the fallback path that makes all of that optional, so the repository must offer none.
 *
 * Two halves of this lockdown live on npmjs.com and cannot be checked from here: publishing access
 * set to "Require two-factor authentication and disallow tokens", and the old token revoked. This
 * covers the half a pull request can change by accident — see DD-4095.
 */
export function findPublishProblems(workflows) {
    const problems = [];

    for (const { name, source, document } of workflows) {
        // A token for npmjs.org, however it is spelled, is the path this exists to keep shut.
        for (const [index, line] of source.split('\n').entries()) {
            const isNpmAuth =
                line.includes(NPM_REGISTRY) && /_authToken|NODE_AUTH_TOKEN/.test(line);
            const isNpmSecret =
                /secrets\.[A-Z_]*NPM[A-Z_]*TOKEN/.test(line) && !line.includes('GITLAB');

            if (isNpmAuth || isNpmSecret) {
                problems.push(
                    `${name}:${index + 1} authenticates to ${NPM_REGISTRY} with a token: ` +
                        `publishing is through trusted publishing (OIDC), which a token bypasses.`,
                );
            }
        }

        for (const [id, job] of Object.entries(document?.jobs ?? {})) {
            const steps = Array.isArray(job?.steps) ? job.steps : [];
            const publishes = steps.some((step) => /npm publish/.test(String(step?.run ?? '')));
            if (!publishes) continue;

            if (job?.permissions?.['id-token'] !== 'write') {
                problems.push(
                    `${name}: job "${id}" runs \`npm publish\` without \`id-token: write\`, ` +
                        'so it cannot use trusted publishing.',
                );
            }

            if (!job?.environment) {
                problems.push(
                    `${name}: job "${id}" runs \`npm publish\` outside an environment, ` +
                        'so it publishes without the approval the `npm` environment asks for.',
                );
            }
        }
    }

    return problems;
}

export function readWorkflows(dir = WORKFLOWS) {
    return readdirSync(dir)
        .filter((file) => file.endsWith('.yml') || file.endsWith('.yaml'))
        .map((file) => {
            const source = readFileSync(join(dir, file), 'utf-8');
            return { name: file, source, document: parse(source) };
        });
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const problems = findPublishProblems(readWorkflows());

    if (problems.length) {
        process.stderr.write(
            `The publish lockdown is not holding:\n\n${problems.map((p) => `  - ${p}`).join('\n')}\n`,
        );
        process.exit(1);
    }

    process.stdout.write(
        'Publishing is through trusted publishing, with no token path beside it.\n',
    );
}
