import { defineConfig, devices } from '@playwright/test';
import { CONSUMER_HOST_PORT } from './global.config';

/**
 * The consumer host suite: a plain TypeScript page with no framework of its own, built by a
 * bundler against the package as `npm pack` produces it, served as a static site.
 *
 * It is a separate configuration from the main suite on purpose. That one drives our own Vue test
 * app linked to the workspace, which is exactly the thing this is here not to be.
 */
export default defineConfig({
    testDir: './tests/consumer-host/e2e',
    outputDir: './tests/consumer-host/test-results',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    timeout: process.env.CI ? 60000 : 30000,
    expect: { timeout: process.env.CI ? 20000 : 10000 },
    reporter: process.env.CI
        ? [['dot'], ['junit', { outputFile: 'tests/consumer-host/results.xml' }]]
        : 'list',
    use: {
        baseURL: `http://127.0.0.1:${CONSUMER_HOST_PORT}`,
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        serviceWorkers: 'block',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], headless: true } }],
    webServer: {
        // Built first: the server only serves what the build produced against the tarball.
        command: `node scripts/ci/serve-consumer-host.mjs ${CONSUMER_HOST_PORT}`,
        url: `http://127.0.0.1:${CONSUMER_HOST_PORT}/index.html`,
        reuseExistingServer: !process.env.CI,
        timeout: 180000,
    },
});
