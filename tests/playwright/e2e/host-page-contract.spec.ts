import { test, expect } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import { checkout, mountCheckout, type MountOptions } from '../support/checkout';
import { aSuccessfulAuthorization } from '../support/fixtures';

/**
 * What the SDK does to the page it is embedded in. The portal never noticed any of this because
 * the page is Solvimon's own; a host's page is not, so each of these is the host's to decide.
 */
test.describe('The host page contract', () => {
    let api: ApiMock;

    /** A checkout that can be paid straight away: the country and email are already set. */
    const mountPayable = (page: Parameters<typeof mountCheckout>[0], options: MountOptions = {}) =>
        mountCheckout(page, {
            configuration: { email: 'customer@example.com', countryCode: 'NL' },
            ...options,
        });

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    test('sends the gateway to the return URL the host named, not to the page', async ({
        page,
    }) => {
        api = await mountPayable(page, {
            returnUrl: 'https://shop.example/checkout/done',
            mocks: { authorizePayment: { body: aSuccessfulAuthorization() } },
        });

        await expect(checkout(page).submit).toBeEnabled();
        await checkout(page).submit.click();

        const authorization = await api.waitForCall('authorizePayment');
        // The acceptor is still named on it, which is what keeps two embeds apart on return.
        expect(authorization.body).toMatchObject({
            return_url: expect.stringContaining('https://shop.example/checkout/done'),
        });
        expect(String((authorization.body as { return_url: string }).return_url)).toContain(
            'payment_acceptor_id=',
        );
    });

    test('returns to the page it is on where the host named none', async ({ page }) => {
        api = await mountPayable(page, {
            mocks: { authorizePayment: { body: aSuccessfulAuthorization() } },
        });

        await expect(checkout(page).submit).toBeEnabled();
        await checkout(page).submit.click();

        const authorization = await api.waitForCall('authorizePayment');
        expect(authorization.body).toMatchObject({
            return_url: expect.not.stringContaining('shop.example'),
        });
    });

    test('makes no third-party country lookup where the host switched it off', async ({ page }) => {
        // No country set, which is the only state that makes the SDK look one up.
        api = await mountCheckout(page, { disableCountryLookup: true });

        // Waited for on the effect the lookup would have had, so this cannot pass by being early:
        // the country stays empty, where a lookup would have filled it in.
        await expect(checkout(page).submit).toBeVisible();
        await expect(checkout(page).country).toHaveAttribute('placeholder', 'Billing country');

        // `api.country.is` is the one host other than Solvimon the SDK contacts.
        expect(api.calls('geoLocation')).toEqual([]);
    });
});
