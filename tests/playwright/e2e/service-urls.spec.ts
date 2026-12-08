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

    test("calls the service URL the host set instead of the environment's", async ({ page }) => {
        api = await mountCheckout(page, { apiUrls: { config: PROXY } });
        await expect(checkout(page).submit).toBeVisible();

        // The call the checkout makes against the transaction service went to the host's URL.
        const options = api.lastCall('paymentMethodOptions');
        expect(options?.url).toContain('sdk-proxy.acme.test');

        // And a service the host left alone is untouched: the token still came from identity.
        expect(api.lastCall('accessToken')?.url).not.toContain('sdk-proxy.acme.test');
    });

    test("calls the environment's own URLs when the host sets none", async ({ page }) => {
        api = await mountCheckout(page, {});
        await expect(checkout(page).submit).toBeVisible();

        expect(api.lastCall('paymentMethodOptions')?.url).not.toContain('sdk-proxy.acme.test');
    });
});
