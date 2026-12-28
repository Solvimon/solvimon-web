import { test, expect } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import { checkout, mountCheckout } from '../support/checkout';

/**
 * Service base URLs a host sets for one instance. The point of them is that a host routing SDK
 * traffic to its own infrastructure no longer has to replace `window.fetch` for the whole page, so
 * what matters here is where the requests actually went.
 */
const PROXY = 'https://sdk-proxy.acme.test/v1';

test.describe('Service base URLs', () => {
    let api: ApiMock;

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    test("calls the service URL the host set instead of the environment's", async ({ page }) => {
        // The payment method options are read from the config service, which is the one overridden.
        api = await mountCheckout(page, {
            apiUrls: { config: PROXY },
            // The options are only read once a country is known, and nothing fills one in.
            configuration: { countryCode: 'NL' },
        });
        await expect(checkout(page).submit).toBeVisible();

        expect(api.lastCall('paymentMethodOptions')?.url).toContain('sdk-proxy.acme.test');
        // A service the host left alone is untouched: the token still came from identity.
        expect(api.lastCall('accessToken')?.url).not.toContain('sdk-proxy.acme.test');
    });

    test("calls the environment's own URLs when the host sets none", async ({ page }) => {
        api = await mountCheckout(page, { configuration: { countryCode: 'NL' } });
        await expect(checkout(page).submit).toBeVisible();

        // Asserted on the URL that was called, so this cannot pass by the call never happening.
        expect(api.lastCall('paymentMethodOptions')?.url).toContain('api.solvimon.com');
    });
});
