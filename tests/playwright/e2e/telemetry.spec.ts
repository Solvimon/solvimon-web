import { test, expect } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import { customerOverview, mountCustomerOverview } from '../support/customerOverview';

/**
 * What the SDK reports about itself. The subject is the request that leaves the browser: that it
 * is sent at all without a host doing anything, what it carries, and that `telemetry: false`
 * silences it completely.
 */

/** Long enough for the batch delay behind a report, and for a second one that must not come. */
const BATCH_DELAY_MS = 2000;

test.describe('Reporting to Solvimon', () => {
    let api: ApiMock;

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    test('reports a failure, with what the SDK did before it', async ({ page }) => {
        api = await mountCustomerOverview(page, {
            mocks: { customer: { status: 500, body: { message: 'Internal server error' } } },
        });

        await expect(customerOverview(page).screen).toBeVisible();
        const call = await api.waitForCall('telemetry');

        expect(call.url).toContain('/v1/portal/telemetry/solvimon-web');
        // A simple request: no preflight, and nothing of the customer's session on it.
        expect(call.headers['content-type']).toContain('text/plain');
        expect(call.headers.authorization).toBeUndefined();

        const body = call.body as {
            sdk_version: string;
            environment: string;
            reports: {
                level: string;
                code: string;
                reference: string;
                component_name?: string;
                breadcrumbs?: { category: string; message?: string }[];
            }[];
        };

        expect(body.environment).toBe('TEST');
        expect(body.sdk_version).toMatch(/^\d+\.\d+\.\d+/);

        const report = body.reports.find(({ code }) => code === 'INITIAL_DATA_LOAD_FAILED');
        expect(report).toBeDefined();
        expect(report?.level).toBe('error');
        expect(report?.component_name).toBe('solvimon-customer-overview');
        expect(report?.reference).toMatch(/^SV-/);

        // The failed call itself is the breadcrumb that explains the failure after it.
        expect(
            body.reports
                .flatMap(({ breadcrumbs }) => breadcrumbs ?? [])
                .filter(({ category }) => category === 'http')
                .map(({ message }) => message),
        ).toContainEqual(expect.stringContaining('/v1/portal/customers/'));
    });

    test('sends nothing when the host switched reporting off', async ({ page }) => {
        api = await mountCustomerOverview(page, {
            telemetry: false,
            mocks: { customer: { status: 500, body: { message: 'Internal server error' } } },
        });

        await expect(customerOverview(page).screen).toBeVisible();
        await page.waitForTimeout(BATCH_DELAY_MS);

        expect(api.calls('telemetry')).toEqual([]);
    });
});
