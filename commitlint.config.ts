import type { UserConfig } from '@commitlint/types';

const config: UserConfig = {
    extends: ['@commitlint/config-conventional'],
    // Dependabot quotes upstream release notes into the body verbatim, and body-max-line-length
    // exempts URLs but not prose. Their line lengths are not ours to fix.
    ignores: [(message) => /^(chore|ci)\(deps(-dev)?\): bump /.test(message)],
};

export default config;
