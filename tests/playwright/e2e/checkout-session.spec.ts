import { test, expect, type Page } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import {
    checkoutSession,
    mountCheckoutSession,
    type SessionMountOptions,
} from '../support/checkoutSession';
import {
    aCheckoutSession,
    aCheckoutSessionPortalObject,
    aCheckoutSessionPreview,
    aSuccessfulAuthorization,
    CHECKOUT_SESSION_HANDLE,
    CHECKOUT_SESSION_PORTAL_URL_ID,
    PAYMENT_ACCEPTOR_ID,
} from '../support/fixtures';

/**
 * The checkout session against the built SDK: a link the platform prepared per buyer, which the
 * screen reads, saves back to and pays once. What the screen sends is as much the subject here as
 * what it renders — the session is server state, and every edit goes through a PATCH the API
 * answers with the next version.
 */

async function loaded(page: Page) {
    await expect(checkoutSession(page).paymentForm).toBeVisible();
    await expect(checkoutSession(page).stripeElement).toBeVisible();
}

async function mountLoaded(page: Page, options: SessionMountOptions = {}): Promise<ApiMock> {
    const api = await mountCheckoutSession(page, options);
    await loaded(page);
    return api;
}

test.describe('Checkout session', () => {
    let api: ApiMock;
    let pageErrors: string[];

    test.beforeEach(({ page }) => {
        pageErrors = [];
        page.on('pageerror', (error) => pageErrors.push(error.message));
    });

    test.afterEach(() => {
        expect(api.unmatchedCalls()).toEqual([]);
    });

    test.describe('loading', () => {
        test('signs in with the link handle, then reads and prices the session', async ({
            page,
        }) => {
            api = await mountLoaded(page);

            const exchange = api.lastCall('portalToken');
            expect(exchange?.body).toEqual({ handle: CHECKOUT_SESSION_HANDLE });
            // The handle is the only credential the exchange takes.
            expect(exchange?.headers.authorization).toBeUndefined();

            const read = api.lastCall('checkoutSession');
            expect(read?.url).toContain(`/portal/portal-urls/${CHECKOUT_SESSION_PORTAL_URL_ID}`);
            expect(read?.headers.authorization).toMatch(/^Bearer /);
            expect(api.calls('checkoutSessionPreview')).toHaveLength(1);
            expect(pageErrors).toEqual([]);
        });

        test('shows a form for every customer the session asks about', async ({ page }) => {
            api = await mountLoaded(page, {
                customers: [
                    { reference: 'cust-parent', legalName: 'Acme Holding' },
                    { reference: 'cust-child-1', parentReference: 'cust-parent' },
                    { reference: 'cust-child-2', parentReference: 'cust-parent' },
                ],
                subscriptions: [
                    { reference: 'sub-1', customerReference: 'cust-parent' },
                    { reference: 'sub-2', customerReference: 'cust-child-1' },
                    { reference: 'sub-3', customerReference: 'cust-child-2' },
                ],
            });

            await expect(checkoutSession(page).customerForms).toHaveCount(3);
        });

        test('renders the note the platform wrote on the session', async ({ page }) => {
            api = await mountLoaded(page, { note: 'Read the **terms** first.' });

            await expect(checkoutSession(page).screen).toContainText('Read the terms first.');
        });
    });

    test.describe('editing', () => {
        test('saves an edit to the session and prices it again', async ({ page }) => {
            api = await mountLoaded(page, { customers: [{ reference: 'cust-parent' }] });

            // Values the session does not already hold, so there is something to save.
            await checkoutSession(page).email.fill('changed@acme.test');
            await checkoutSession(page).legalName.fill('Changed B.V.');

            const save = await api.waitForCall('updateCheckoutSession');
            expect(save.body).toMatchObject({
                checkout_session: {
                    expected_version: 1,
                    // Positional: entry i is the session's customer i, and only the changed keys.
                    customers: [
                        {
                            customer: {
                                email: 'changed@acme.test',
                                organization: { legal_name: 'Changed B.V.' },
                            },
                        },
                    ],
                },
            });
            // The preview after the save, on top of the one the screen loaded with.
            await api.waitForCall('checkoutSessionPreview', 2);
            expect(pageErrors).toEqual([]);
        });

        test('holds the payment back while the session names a missing field', async ({ page }) => {
            api = await mountLoaded(page, {
                missingFields: ['checkout_session.customers.0.customer.email'],
            });

            await expect(checkoutSession(page).submit).toBeDisabled();
            expect(api.calls('authorizePayment')).toHaveLength(0);
        });
    });

    test.describe('paying', () => {
        test('authorizes against the session and redirects when it completes', async ({ page }) => {
            const completed = aCheckoutSession({
                sessionStatus: 'COMPLETED',
                paymentStatus: 'PAID',
                version: 2,
            });

            api = await mountLoaded(page, {
                mocks: {
                    authorizePayment: { body: aSuccessfulAuthorization() },
                    // The read the screen polls with once the payment is away.
                    checkoutSession: [{ body: aCheckoutSession() }, { body: completed }],
                },
            });

            await checkoutSession(page).submit.click();

            const authorization = await api.waitForCall('authorizePayment');
            expect(authorization.body).toMatchObject({
                context: {
                    type: 'CHECKOUT_SESSION',
                    checkout_session: { portal_url_id: CHECKOUT_SESSION_PORTAL_URL_ID, version: 1 },
                },
            });
            // A session says what it costs: the amount is the API's to decide, not the page's.
            expect(authorization.body).not.toHaveProperty('amount');

            await expect
                .poll(() => api.navigations().join(' '))
                .toContain(`session=${CHECKOUT_SESSION_PORTAL_URL_ID}`);
            expect(pageErrors).toEqual([]);
        });

        test('asks for the payment methods the session pays with', async ({ page }) => {
            api = await mountLoaded(page);

            expect(api.lastCall('paymentMethodOptions')?.body).toMatchObject({
                portal_url_id: CHECKOUT_SESSION_PORTAL_URL_ID,
            });
        });
    });

    test.describe('a session that is already over', () => {
        test('redirects a session that was completed before the page opened', async ({ page }) => {
            api = await mountCheckoutSession(page, {
                session: aCheckoutSession({ sessionStatus: 'COMPLETED', paymentStatus: 'PAID' }),
            });

            await expect
                .poll(() => api.navigations().join(' '))
                .toContain(`session=${CHECKOUT_SESSION_PORTAL_URL_ID}`);
        });

        test('says a link that is no longer valid cannot be used', async ({ page }) => {
            api = await mountCheckoutSession(page, {
                portalObject: aCheckoutSessionPortalObject(),
                mocks: { portalToken: { status: 410, body: { reason: 'EXPIRED' } } },
            });

            await expect(checkoutSession(page).ended).toBeVisible();
            expect(api.calls('checkoutSession')).toHaveLength(0);
        });
    });

    test.describe('return from a redirect', () => {
        const REDIRECT_QUERY = {
            redirect_status: 'succeeded',
            payment_acceptor_id: PAYMENT_ACCEPTOR_ID,
            payment_intent_client_secret: 'pi_3TestIntent_secret_Abc123',
        };

        test('follows the session back from a 3-D Secure redirect', async ({ page }) => {
            api = await mountCheckoutSession(page, {
                query: REDIRECT_QUERY,
                mocks: {
                    checkoutSession: {
                        body: aCheckoutSession({
                            sessionStatus: 'COMPLETED',
                            paymentStatus: 'PAID',
                            version: 2,
                        }),
                    },
                },
            });

            await expect
                .poll(() => api.navigations().join(' '))
                .toContain(`session=${CHECKOUT_SESSION_PORTAL_URL_ID}`);
            // The payment was made before the redirect: it is never sent a second time.
            expect(api.calls('authorizePayment')).toEqual([]);
            // The link signs in again on the way back, with the handle it came with.
            expect(api.lastCall('portalToken')?.body).toEqual({ handle: CHECKOUT_SESSION_HANDLE });
            expect(pageErrors).toEqual([]);
        });

        test('waits for a session that is still being completed', async ({ page }) => {
            api = await mountCheckoutSession(page, {
                query: REDIRECT_QUERY,
                mocks: {
                    checkoutSession: [
                        { body: aCheckoutSession({ sessionStatus: 'PROCESSING' }) },
                        {
                            body: aCheckoutSession({
                                sessionStatus: 'COMPLETED',
                                paymentStatus: 'PAID',
                                version: 2,
                            }),
                        },
                    ],
                },
            });

            // Asked again until the session says it is done, then the buyer is sent on.
            await api.waitForCall('checkoutSession', 2);
            await expect
                .poll(() => api.navigations().join(' '))
                .toContain(`session=${CHECKOUT_SESSION_PORTAL_URL_ID}`);
            expect(api.calls('authorizePayment')).toEqual([]);
        });
    });

    test.describe('usage prices', () => {
        test('lists the usage of a schedule once for every subscription on it', async ({
            page,
        }) => {
            api = await mountLoaded(page, {
                usagePrices: true,
                customers: [
                    { reference: 'cust-parent' },
                    { reference: 'cust-child', parentReference: 'cust-parent' },
                ],
                subscriptions: [
                    { reference: 'sub-1', customerReference: 'cust-parent' },
                    { reference: 'sub-2', customerReference: 'cust-child' },
                ],
            });

            const usage = checkoutSession(page).orderSummary.locator('.sv-order-summary__usage');

            // Two subscriptions, one schedule between them: the usage prices are listed once.
            await expect(usage).toHaveCount(1);

            await usage.getByRole('button', { name: /usage/i }).click();
            await expect(usage).toContainText('Payments');
        });
    });

    test.describe('pricing', () => {
        test('prices the order again when the preview falls behind the session', async ({
            page,
        }) => {
            api = await mountCheckoutSession(page, {
                mocks: {
                    checkoutSession: { body: aCheckoutSession({ version: 3 }) },
                    checkoutSessionPreview: [
                        { body: aCheckoutSessionPreview({ version: 2 }) },
                        { body: aCheckoutSessionPreview({ version: 3 }) },
                    ],
                },
            });

            await loaded(page);

            // The first preview answered for an older session, so it is asked again.
            await api.waitForCall('checkoutSessionPreview', 2);
            expect(pageErrors).toEqual([]);
        });
    });
});
