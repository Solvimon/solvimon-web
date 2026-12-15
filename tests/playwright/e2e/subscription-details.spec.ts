import { test, expect, type Page } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import {
    hostEvents,
    mountSubscriptionDetails,
    subscriptionDetails,
    type MountOptions,
} from '../support/subscriptionDetails';
import {
    aCustomerPortalObject,
    aPaymentMethod,
    aSubscription,
    aWalletBalance,
    CUSTOMER_ID,
    PAYMENT_METHOD_ID,
    SUBSCRIPTION_ID,
    walletBalances,
} from '../support/fixtures';

/**
 * The subscription details screen, end to end against a fully mocked API. See `checkout.spec.ts`
 * for what the harness does.
 */

/**
 * The header is on screen before anything lands — the title falls back to a generic one while the
 * subscription loads — so the schedules are what says the screen is loaded. They sit behind the
 * `Promise.all` over all four bootstrap calls, so by the time they render every one has landed.
 */
async function mountLoaded(page: Page, options: MountOptions = {}): Promise<ApiMock> {
    const api = await mountSubscriptionDetails(page, options);
    await expect(subscriptionDetails(page).schedules).toBeVisible();
    return api;
}

test.describe('Subscription details', () => {
    let api: ApiMock;

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    // ─── Bootstrap ────────────────────────────────────────────────────────────

    test.describe('bootstrap', () => {
        test('loads the subscription the host named, expanded', async ({ page }) => {
            api = await mountLoaded(page);

            const url = new URL(api.lastCall('subscription')!.url);
            expect(url.pathname).toBe(`/v1/portal/pricing-plan-subscriptions/${SUBSCRIPTION_ID}`);
            expect(url.searchParams.getAll('expand[]')).toEqual(['ALL']);
        });

        test('loads the customer it belongs to, their methods and their wallets', async ({
            page,
        }) => {
            api = await mountLoaded(page);

            expect(new URL((await api.waitForCall('customer')).url).pathname).toBe(
                `/v1/portal/customers/${CUSTOMER_ID}`,
            );
            expect(
                new URL((await api.waitForCall('paymentMethods')).url).searchParams.get(
                    'customer_id',
                ),
            ).toBe(CUSTOMER_ID);
            expect(new URL((await api.waitForCall('walletBalances')).url).pathname).toBe(
                `/v1/portal/customers/${CUSTOMER_ID}/wallets/balance`,
            );
        });

        test('renders the plan and its schedules', async ({ page }) => {
            api = await mountLoaded(page, { subscription: aSubscription({ name: 'Growth plan' }) });
            const ui = subscriptionDetails(page);

            await expect(ui.title).toHaveText('Growth plan');
            await expect(ui.schedules).toBeVisible();
        });

        test('renders the method the subscription is billed to', async ({ page }) => {
            api = await mountLoaded(page, {
                paymentMethods: [
                    aPaymentMethod({ id: PAYMENT_METHOD_ID, lastFourDigits: '4242' }),
                    aPaymentMethod({ id: 'pmet_other', lastFourDigits: '1881' }),
                ],
            });
            const ui = subscriptionDetails(page);

            // Only the one the subscription names, not every method the customer has.
            await expect(ui.paymentMethod).toContainText('4242');
            await expect(ui.paymentMethod).not.toContainText('1881');
        });

        test('renders the wallets the customer holds', async ({ page }) => {
            api = await mountLoaded(page, {
                wallets: walletBalances([aWalletBalance({ name: 'Credits' })]),
            });

            await expect(subscriptionDetails(page).walletBalances).toContainText('Credits');
        });

        test('renders no wallets for a customer with none', async ({ page }) => {
            api = await mountLoaded(page, { wallets: walletBalances([]) });

            await expect(subscriptionDetails(page).walletBalances).toHaveCount(0);
        });

        test('sends the access token on every call', async ({ page }) => {
            api = await mountLoaded(page);

            // Every call rather than the last of each: a token sent once and dropped on the
            // refetch would pass otherwise.
            (['subscription', 'customer', 'paymentMethods', 'walletBalances'] as const).forEach(
                (endpoint) => {
                    const calls = api.calls(endpoint);

                    expect(calls.length, endpoint).toBeGreaterThan(0);
                    calls.forEach((call) =>
                        expect(call.headers['authorization']).toMatch(/^Bearer .+/),
                    );
                },
            );
        });
    });

    // ─── Cancelling ───────────────────────────────────────────────────────────

    test.describe('cancelling', () => {
        test('offers to cancel a running subscription', async ({ page }) => {
            api = await mountLoaded(page);
            const ui = subscriptionDetails(page);

            await expect(ui.cancelButton).toBeVisible();
            await expect(ui.renewButton).toHaveCount(0);
        });

        test('asks before cancelling', async ({ page }) => {
            api = await mountLoaded(page);

            await subscriptionDetails(page).cancelButton.click();

            await expect(
                page.getByRole('button', { name: /cancel subscription/i }).last(),
            ).toBeVisible();
            expect(api.calls('cancelSubscription')).toEqual([]);
        });

        test('cancels at the end of the billing period once confirmed', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { cancelSubscription: { body: aSubscription({ cancelled: true }) } },
            });

            await subscriptionDetails(page).cancelButton.click();
            await page
                .getByRole('button', { name: /cancel subscription/i })
                .last()
                .click();

            const cancellation = await api.waitForCall('cancelSubscription');
            expect(new URL(cancellation.url).pathname).toBe(
                `/v1/portal/pricing-plan-subscriptions/${SUBSCRIPTION_ID}/cancel`,
            );
            // The customer keeps what they paid for until the period they paid for ends.
            expect(cancellation.body).toEqual({ type: 'NEXT_BILLING_PERIOD' });
        });

        test('confirms the cancellation and loads the subscription again', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { cancelSubscription: { body: aSubscription({ cancelled: true }) } },
            });
            const ui = subscriptionDetails(page);
            const before = api.calls('subscription').length;

            await ui.cancelButton.click();
            await page
                .getByRole('button', { name: /cancel subscription/i })
                .last()
                .click();

            await expect(ui.cancellationSuccess).toBeVisible();
            await expect.poll(() => api.calls('subscription').length).toBeGreaterThan(before);
        });

        test('keeps the subscription when the cancellation fails', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { cancelSubscription: { status: 500, body: { message: 'Boom' } } },
            });
            const ui = subscriptionDetails(page);

            await ui.cancelButton.click();
            await page
                .getByRole('button', { name: /cancel subscription/i })
                .last()
                .click();

            // What only the 500 puts up, and the one thing that says the screen has seen it:
            // `waitForCall` resolves when the request is recorded, before it is even answered, so
            // the absences below would hold for a screen that has not reacted yet.
            await expect(ui.cancellationError).toBeVisible();
            await expect(ui.cancellationSuccess).toHaveCount(0);
            await expect(ui.cancelButton).toBeVisible();
        });

        test('keeps the subscription on screen when reloading it fails', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: {
                    subscription: [
                        { body: aSubscription() },
                        { status: 500, body: { message: 'Boom' } },
                    ],
                    cancelSubscription: { body: aSubscription({ cancelled: true }) },
                },
            });
            const ui = subscriptionDetails(page);

            await ui.cancelButton.click();
            await page
                .getByRole('button', { name: /cancel subscription/i })
                .last()
                .click();
            await api.waitForCall('subscription', 2);

            await expect(ui.cancellationSuccess).toBeVisible();
            await expect(ui.schedules).toBeVisible();
            await expect(ui.error).toHaveCount(0);
        });

        test('offers to cancel, not renew, while a plan change is pending', async ({ page }) => {
            api = await mountLoaded(page, { subscription: aSubscription({ planChange: true }) });
            const ui = subscriptionDetails(page);

            await expect(ui.cancelButton).toBeVisible();
            await expect(ui.renewButton).toHaveCount(0);
        });
    });

    // ─── Renewing ─────────────────────────────────────────────────────────────

    test.describe('renewing', () => {
        test('offers to renew a subscription that has been cancelled', async ({ page }) => {
            api = await mountLoaded(page, { subscription: aSubscription({ cancelled: true }) });
            const ui = subscriptionDetails(page);

            await expect(ui.renewButton).toBeVisible();
            await expect(ui.cancelButton).toHaveCount(0);
        });

        test('undoes the cancellation once confirmed', async ({ page }) => {
            api = await mountLoaded(page, {
                subscription: aSubscription({ cancelled: true }),
                mocks: { cancelSubscription: { body: aSubscription() } },
            });

            await subscriptionDetails(page).renewButton.click();
            await page
                .getByRole('button', { name: /renew subscription/i })
                .last()
                .click();

            const renewal = await api.waitForCall('cancelSubscription');
            expect(renewal.body).toEqual({ type: 'UNDO' });
        });
    });

    // ─── Failure modes ────────────────────────────────────────────────────────

    test.describe('failure modes', () => {
        test('says so and reports when the subscription cannot be loaded', async ({ page }) => {
            api = await mountSubscriptionDetails(page, {
                mocks: { subscription: { status: 404, body: { message: 'Not found' } } },
            });

            // The screen says so first: the same code reaches a host when the entry chunk itself
            // fails to load, and then there would be no screen to say anything.
            await expect(subscriptionDetails(page).error).toBeVisible();
            // Both halves of the report: the code is what a host branches on, the level what it
            // alerts on.
            await expect
                .poll(async () =>
                    (await hostEvents(page)).logs.some(
                        ({ level, code }) =>
                            level === 'error' && code === 'INITIAL_DATA_LOAD_FAILED',
                    ),
                )
                .toBe(true);
        });

        test('says so when the wallets cannot be loaded', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { walletBalances: { status: 500, body: { message: 'Boom' } } },
            });

            await expect(page.getByText(/could not load wallet balances/i)).toBeVisible();
            // The rest of the screen is unaffected: one failed block is not the whole screen.
            await expect(subscriptionDetails(page).schedules).toBeVisible();
            // The screen handled it, so the host is not told its initial load failed.
            expect((await hostEvents(page)).logs.map(({ code }) => code)).not.toContain(
                'INITIAL_DATA_LOAD_FAILED',
            );
        });

        test('refuses a portal object meant for another screen', async ({ page }) => {
            api = await mountSubscriptionDetails(page, {
                portalObject: aCustomerPortalObject({ type: 'INIT_PRICING_PLAN_SUBSCRIPTION' }),
            });

            // The refusal itself first: `page.goto` resolves on the load event, before the element
            // has mounted anything, so the absences below would hold for a page that has not
            // booted yet. The element refuses above the session, so there is no token exchange to
            // anchor on — the report to the host is what says it got that far.
            await expect
                .poll(async () =>
                    (await hostEvents(page)).logs.some(
                        ({ level, code }) =>
                            level === 'error' && code === 'PORTAL_TYPE_NOT_ALLOWED',
                    ),
                )
                .toBe(true);
            await expect(subscriptionDetails(page).screen).toHaveCount(0);
            expect(api.calls('subscription')).toEqual([]);
        });
    });
});
