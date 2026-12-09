import { readFileSync, readdirSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WORKFLOWS = join(ROOT, '.github/workflows');

/** The registry this package is published to. The GitLab one it installs from is another thing. */
const NPM_REGISTRY = 'registry.npmjs.org';

/**
 * The workflow npm's trusted publisher names. Every field of that publisher has to match, so this
 * file name is as fixed as the environment below it — see docs/development/publish.md.
 */
const RELEASE_WORKFLOW = 'create-release-tag.yml';
const RELEASE_ENVIRONMENT = 'npm';

/**
 * Publishing goes through npm's trusted publishing: the workflow exchanges its OIDC token for a
 * short-lived credential, and a reviewer approves the `npm` environment first. A long-lived token
 * is the fallback path that makes all of that optional, so the repository must offer none.
 *
 * Two halves of this lockdown live on npmjs.com and cannot be checked from here: publishing access
 * set to "Require two-factor authentication and disallow tokens", and the old token revoked. This
 * covers the half a pull request can change by accident — see DD-4095.
 *
 * Read as text rather than parsed as YAML. What matters is that a credential cannot be introduced
 * and that the release workflow keeps the two lines trusted publishing rests on, and both survive
 * being moved between jobs, reusable workflows or composite actions, where a structural check
 * would have to follow them.
 */
export function findPublishProblems(workflows) {
    const problems = [];

    for (const { name, source } of workflows) {
        for (const [index, line] of source.split('\n').entries()) {
            const at = `${name}:${index + 1}`;

            // An auth token for npm's own registry. The GitLab registry has its own line, and its
            // own token, which is what the SDK installs its private dependencies with.
            if (line.includes(`//${NPM_REGISTRY}/`) && line.includes('_authToken')) {
                problems.push(`${at} authenticates to ${NPM_REGISTRY} with a token.`);
            }

            // npm reads this for whichever registry `setup-node` pointed it at, so it is a token
            // path whatever the secret behind it is called.
            if (/^\s*NODE_AUTH_TOKEN\s*:/.test(line)) {
                problems.push(`${at} sets NODE_AUTH_TOKEN, which npm publishes with.`);
            }
        }
    }

    const release = workflows.find(({ name }) => name === RELEASE_WORKFLOW);

    if (!release) {
        problems.push(
            `${RELEASE_WORKFLOW} is missing. npm's trusted publisher names that file, so the ` +
                'publish stops working until the publisher on npmjs.com is updated to match.',
        );

        return problems;
    }

    // Asserted of the release workflow itself rather than of whatever step happens to say
    // `npm publish`: a publish moved behind a script or an action would take the check with it.
    const required = [
        ['id-token: write', 'cannot exchange its OIDC token for a publish credential'],
        [
            `environment: ${RELEASE_ENVIRONMENT}`,
            'publishes without the approval that environment asks for',
        ],
    ];

    for (const [line, consequence] of required) {
        if (!release.source.includes(line)) {
            problems.push(`${RELEASE_WORKFLOW} has no \`${line}\`, so it ${consequence}.`);
        }
    }

    if (!/npm publish/.test(release.source)) {
        problems.push(
            `${RELEASE_WORKFLOW} no longer runs \`npm publish\`. If publishing moved, this check ` +
                'and the trusted publisher on npmjs.com both have to move with it.',
        );
    }

    return problems;
}

export function readWorkflows(dir = WORKFLOWS) {
    return readdirSync(dir)
        .filter((file) => file.endsWith('.yml') || file.endsWith('.yaml'))
        .map((file) => ({ name: file, source: readFileSync(join(dir, file), 'utf-8') }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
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
