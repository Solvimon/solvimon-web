import { findPublishProblems, readWorkflows } from './check-publish-lockdown.mjs';

const RELEASE = 'create-release-tag.yml';

/** The release workflow as it holds today, which each case below takes something away from. */
const releaseWorkflow = [
    'jobs:',
    '    release:',
    '        environment: npm',
    '        permissions:',
    '            contents: write',
    '            id-token: write',
    '        steps:',
    '            - run: npm publish --tag next',
    '',
].join('\n');

const check = (source: string, name = RELEASE) => findPublishProblems([{ name, source }]);

describe('the publish lockdown', () => {
    it('passes the workflows this repository has', () => {
        expect(findPublishProblems(readWorkflows())).toEqual([]);
    });

    it('accepts a publish through trusted publishing, behind its environment', () => {
        expect(check(releaseWorkflow)).toEqual([]);
    });

    it.each([
        ['            id-token: write\n', 'OIDC token'],
        ['        environment: npm\n', 'approval'],
        ['            - run: npm publish --tag next\n', 'trusted publisher'],
    ])('refuses the release workflow without "%s"', (line) => {
        expect(check(releaseWorkflow.replace(line, ''))).not.toEqual([]);
    });

    it.each([
        ['npm config set //registry.npmjs.org/:_authToken $TOKEN'],
        ['npm config set //registry.npmjs.org/:_authToken ${{ secrets.ANYTHING }}'],
    ])('refuses an auth token for npm, as "%s"', (line) => {
        const source = releaseWorkflow.replace(
            '            - run: npm publish --tag next',
            `            - run: ${line}\n            - run: npm publish --tag next`,
        );

        expect(check(source).join('\n')).toContain('with a token');
    });

    it('refuses NODE_AUTH_TOKEN whatever the secret behind it is called', () => {
        // `setup-node` already points npm at registry.npmjs.org, so this alone restores token
        // auth — the secret does not have to have "npm" in its name.
        const source = releaseWorkflow.replace(
            '            - run: npm publish --tag next',
            [
                '            - run: npm publish --tag next',
                '              env:',
                '                  NODE_AUTH_TOKEN: ${{ secrets.PUBLISH_CREDENTIAL }}',
            ].join('\n'),
        );

        expect(check(source).join('\n')).toContain('NODE_AUTH_TOKEN');
    });

    it('holds when the publish moves out of a step it can read', () => {
        // The guarantees are asserted of the workflow npm trusts, not of whatever line says
        // `npm publish`, so hiding the publish behind a script does not take the check with it.
        const source = releaseWorkflow.replace('npm publish --tag next', 'npm run release');

        expect(check(source).join('\n')).toContain('no longer runs');
    });

    it('leaves the GitLab registry alone, which is where the SDK installs from', () => {
        const source = [
            'jobs:',
            '    install:',
            '        steps:',
            '            - run: npm config set //gitlab.com/api/v4/projects/1/packages/npm/:_authToken ${{ secrets.GITLAB_NPM_TOKEN }}',
            '',
        ].join('\n');

        expect(check(source, 'ci.yml')).toEqual([
            expect.stringContaining('create-release-tag.yml is missing'),
        ]);
    });
});
