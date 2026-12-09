import { parse } from 'yaml';
import { findPublishProblems, readWorkflows } from './check-publish-lockdown.mjs';

/** A workflow as the checker reads one: its text, and the document parsed from it. */
const workflow = (steps: string[], job = '        environment: npm\n') => {
    const source = [
        'jobs:',
        '    release:',
        job.trimEnd(),
        '        permissions:',
        '            contents: write',
        '            id-token: write',
        '        steps:',
        ...steps.map((step) => `            - run: ${step}`),
        '',
    ].join('\n');

    return [{ name: 'release.yml', source, document: parse(source) }];
};

const PUBLISH = 'npm publish --tag next';

describe('the publish lockdown', () => {
    it('passes the workflows this repository has', () => {
        expect(findPublishProblems(readWorkflows())).toEqual([]);
    });

    it('accepts a publish through trusted publishing, behind its environment', () => {
        expect(findPublishProblems(workflow([PUBLISH]))).toEqual([]);
    });

    it('refuses a publish nobody has to approve', () => {
        expect(findPublishProblems(workflow([PUBLISH], ''))).toEqual([
            expect.stringContaining('outside an environment'),
        ]);
    });

    it.each([
        ['npm config set //registry.npmjs.org/:_authToken $NPM_TOKEN'],
        ['echo "NODE_AUTH_TOKEN" && npm config set //registry.npmjs.org/:_authToken x'],
    ])('refuses the token path back in, as "%s"', (line) => {
        expect(findPublishProblems(workflow([line, PUBLISH])).join('\n')).toContain('with a token');
    });

    it('refuses a secret that names an npm token, whatever it is called', () => {
        const source = [
            'jobs:',
            '    release:',
            '        environment: npm',
            '        permissions:',
            '            id-token: write',
            '        steps:',
            '            - run: npm publish',
            '              env:',
            '                  NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}',
            '',
        ].join('\n');

        expect(
            findPublishProblems([{ name: 'release.yml', source, document: parse(source) }]).join(
                '\n',
            ),
        ).toContain('with a token');
    });

    it('leaves the GitLab registry alone, which is where the SDK installs from', () => {
        const source = [
            'jobs:',
            '    install:',
            '        steps:',
            '            - run: npm config set //gitlab.com/api/v4/projects/1/packages/npm/:_authToken ${{ secrets.GITLAB_NPM_TOKEN }}',
            '',
        ].join('\n');

        expect(findPublishProblems([{ name: 'ci.yml', source, document: parse(source) }])).toEqual(
            [],
        );
    });
});
