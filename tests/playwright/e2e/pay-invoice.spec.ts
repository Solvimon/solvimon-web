import { test, expect, type Page } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import {
    logsReported,
    mountPayInvoice,
    payInvoice,
    stripeElementsOptions,
    stripeElementsUpdates,
    type MountOptions,
} from '../support/payInvoice';
import {
    aFailedAuthorization,
    anInvoiceRecord,
    aSuccessfulAuthorization,
    CUSTOMER_ID,
    aPaymentMethod,
    INVOICE_ID,
    PAYMENT_ACCEPTOR_ID,
    PAYMENT_METHOD_ID,
} from '../support/fixtures';
import { clickRepeatedly } from '../support/screen';

/**
 * The pay invoice screen, end to end against a fully mocked API. See `checkout.spec.ts` for what
 * the harness does and why Stripe is the gateway these tests drive.
 */

async function mountLoaded(page: Page, options: MountOptions = {}): Promise<ApiMock> {
    const api = await mountPayInvoice(page, options);
    await expect(payInvoice(page).stripeElement).toBeVisible();
    return api;
}

test.describe('Pay invoice', () => {
    let api: ApiMock;

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    // ─── Bootstrap ────────────────────────────────────────────────────────────

    test.describe('bootstrap', () => {
        test('loads the invoice the host named and what has been tried on it', async ({ page }) => {
            api = await mountLoaded(page);

            expect(new URL((await api.waitForCall('invoice')).url).pathname).toBe(
                `/v1/portal/invoices/${INVOICE_ID}`,
            );
            expect(
                new URL((await api.waitForCall('payments')).url).searchParams.get('invoice_id'),
            ).toBe(INVOICE_ID);
        });

        test('asks what can pay the amount still open on it', async ({ page }) => {
            api = await mountLoaded(page, {
                invoice: anInvoiceRecord({ total: '75.00', openAmount: '25.00' }),
            });

            // What is left to pay, not what the invoice was for — and asked of the invoice, so
            // the answer only carries acceptors it can be paid through.
            expect((await api.waitForCall('paymentMethodOptions')).body).toEqual({
                customer_id: CUSTOMER_ID,
                invoice_id: INVOICE_ID,
                amount: { quantity: '25.00', currency: 'EUR' },
            });
        });

        test('renders the invoice and what it comes to', async ({ page }) => {
            api = await mountLoaded(page, {
                invoice: anInvoiceRecord({ number: 'INV-2026-042', total: '20.00' }),
            });
            const ui = payInvoice(page);

            await expect(ui.screen).toContainText('INV-2026-042');
            await expect(ui.screen).toContainText('€20.00');
            await expect(ui.payButton).toContainText('€20.00');
        });

        test('sends the access token on every call', async ({ page }) => {
            api = await mountLoaded(page);

            (
                await Promise.all([
                    api.waitForCall('invoice'),
                    api.waitForCall('payments'),
                    api.waitForCall('paymentMethodOptions'),
                ])
            ).forEach((call) => expect(call.headers['authorization']).toMatch(/^Bearer .+/));
        });
    });

    // ─── An invoice already paid ──────────────────────────────────────────────

    test.describe('an invoice already paid', () => {
        test('thanks the customer instead of asking again', async ({ page }) => {
            api = await mountPayInvoice(page, {
                invoice: anInvoiceRecord({ paid: true, openAmount: '0.00' }),
            });
            const ui = payInvoice(page);

            await expect(ui.paid).toBeVisible();
            await expect(ui.stripeElement).toHaveCount(0);
        });

        test('offers nothing to pay', async ({ page }) => {
            api = await mountPayInvoice(page, {
                invoice: anInvoiceRecord({ paid: true, openAmount: '0.00' }),
            });

            await expect(payInvoice(page).paid).toBeVisible();
            await expect(payInvoice(page).payButton).toHaveCount(0);
        });
    });

    // ─── Paying ───────────────────────────────────────────────────────────────

    test.describe('paying with a stored method', () => {
        /** Stored on the gateway the invoice's first acceptor runs on, so it can be charged. */
        const chargeable = (overrides = {}) => ({
            ...aPaymentMethod({ isDefault: true }),
            integration_id: 'int_test_0',
            ...overrides,
        });

        test('pays with the default method in one click', async ({ page }) => {
            api = await mountLoaded(page, {
                paymentMethods: [chargeable()],
                mocks: { authorizePayment: { body: aSuccessfulAuthorization() } },
            });
            const ui = payInvoice(page);

            const listed = new URL((await api.waitForCall('paymentMethods')).url).searchParams;
            expect(listed.get('order_by')).toBe('default');
            expect(listed.get('order_direction')).toBe('desc');
            await expect(ui.storedPaymentMethods).toContainText('Your payment methods');
            await expect(ui.payButton).toHaveText('Pay €20.00 with Visa •••• 4242');
            await ui.payButton.click();

            const charge = await api.waitForCall('authorizePayment');
            expect(charge.body).toEqual({
                payment_acceptor_id: PAYMENT_ACCEPTOR_ID,
                customer_id: CUSTOMER_ID,
                payment_method_id: PAYMENT_METHOD_ID,
                amount: { quantity: '20.00', currency: 'EUR' },
                context: {
                    type: 'INVOICE',
                    related_resource_ids: [{ type: 'INVOICE', id: INVOICE_ID }],
                },
            });
            await expect(ui.paid).toBeVisible();
        });

        test('says so when the stored method is declined, and keeps the form on offer', async ({
            page,
        }) => {
            api = await mountLoaded(page, {
                paymentMethods: [chargeable()],
                mocks: {
                    authorizePayment: {
                        status: 400,
                        body: {
                            type: 'INVALID_REQUEST',
                            code: 'UNABLE_TO_PROCESS_INSTRUCTIONS',
                            message: 'Payment failed for invoice',
                            resource_type: 'PAYMENT',
                        },
                    },
                },
            });
            const ui = payInvoice(page);

            await ui.payButton.click();

            await expect(ui.storedPaymentError).toBeVisible();
            await expect(ui.stripeElement).toBeVisible();
            await expect(ui.payButton).toBeEnabled();
        });

        test('shows only the form for a method stored with another gateway', async ({ page }) => {
            api = await mountLoaded(page, {
                paymentMethods: [chargeable({ integration_id: 'int_other' })],
            });

            await expect(payInvoice(page).storedPaymentMethods).toHaveCount(0);
            await expect(page.getByText(/^or$/)).toHaveCount(0);
        });
    });

    test.describe('paying', () => {
        test('authorizes against the invoice it is paying', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { authorizePayment: { body: aSuccessfulAuthorization() } },
            });

            await payInvoice(page).payButton.click();
            const authorization = await api.waitForCall('authorizePayment');

            expect(authorization.body).toMatchObject({
                payment_gateway_variant: 'STRIPE',
                customer_id: CUSTOMER_ID,
                amount: { quantity: '20.00', currency: 'EUR' },
                // Which invoice is being paid travels in the context, not as a field of its own.
                context: {
                    type: 'INVOICE',
                    related_resource_ids: [{ type: 'INVOICE', id: INVOICE_ID }],
                },
            });
        });

        test('offers to keep the method for next time', async ({ page }) => {
            api = await mountLoaded(page);

            // Offered ticked: paying the next invoice without re-entering the card is the common
            // case, and opting out is one click.
            await expect(payInvoice(page).storePaymentMethod).toBeVisible();
            await expect(page.getByRole('checkbox').first()).toBeChecked();
        });

        test('asks the gateway to keep the method while the box is ticked', async ({ page }) => {
            api = await mountLoaded(page);

            // `setup_future_usage` is what asks Stripe to keep the method for later.
            const [options] = await stripeElementsOptions(page);
            expect(options).toMatchObject({ mode: 'payment', setup_future_usage: 'off_session' });
        });

        test('does not ask the gateway to keep it when the customer opts out', async ({ page }) => {
            api = await mountLoaded(page);

            await payInvoice(page).storePaymentMethod.click();

            await expect
                .poll(async () => (await stripeElementsUpdates(page)).at(-1))
                .toMatchObject({ setup_future_usage: null });
        });

        // Setting the frame up anew put a second, empty card form under the first.
        test('keeps the card the customer typed when the box is unticked', async ({ page }) => {
            api = await mountLoaded(page);
            const ui = payInvoice(page);
            await ui.stripeCardNumber.fill('4242 4242 4242 4242');

            await ui.storePaymentMethod.click();
            await expect.poll(async () => (await stripeElementsUpdates(page)).length).toBe(1);

            await expect(ui.stripeElement).toHaveCount(1);
            await expect(ui.stripeCardNumber).toHaveValue('4242 4242 4242 4242');
            expect(await stripeElementsOptions(page)).toHaveLength(1);
        });

        test('reports a payment the gateway refuses', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { authorizePayment: { body: aFailedAuthorization() } },
            });
            const ui = payInvoice(page);

            await ui.payButton.click();
            await api.waitForCall('authorizePayment');

            await expect(ui.paid).toHaveCount(0);
            await expect(ui.screen).toContainText(/(fail|wrong|error|try again)/i);
        });

        test('authorizes once however often the customer submits', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: {
                    authorizePayment: { delayMs: 3000, body: aSuccessfulAuthorization() },
                },
            });
            const ui = payInvoice(page);

            await clickRepeatedly(ui.payButton, 3);

            // Every repeat was sent while the first was still in flight, so by the time it lands a
            // duplicate would have been recorded too.
            await expect(ui.paid).toBeVisible();
            expect(api.calls('authorizePayment')).toHaveLength(1);
        });

        test('never authorizes when the gateway rejects the card details', async ({ page }) => {
            api = await mountLoaded(page, {
                stripe: { submitError: { message: 'Your card number is incomplete.' } },
            });

            await payInvoice(page).payButton.click();
            await expect(payInvoice(page).screen).toContainText(/payment failed/i);

            expect(api.calls('authorizePayment')).toEqual([]);
        });
    });

    // ─── Nothing to pay with ──────────────────────────────────────────────────

    test.describe('nothing to pay with', () => {
        test('offers the invoice for download when no method can take it', async ({ page }) => {
            api = await mountPayInvoice(page, { mocks: { paymentMethodOptions: { body: [] } } });
            const ui = payInvoice(page);

            await expect(ui.downloadInvoice).toBeVisible();
            await expect(ui.payButton).toHaveCount(0);
        });

        test('downloads the invoice on request', async ({ page }) => {
            api = await mountPayInvoice(page, {
                mocks: {
                    paymentMethodOptions: { body: [] },
                    invoicePdf: { body: {} },
                },
            });

            await payInvoice(page).downloadInvoice.click();

            const pdf = await api.waitForCall('invoicePdf');
            expect(new URL(pdf.url).pathname).toBe(`/v1/portal/invoices/${INVOICE_ID}/pdf`);
        });
    });

    // ─── Failure modes ────────────────────────────────────────────────────────

    // ─── Acceptors the invoice allows ─────────────────────────────────────────

    /**
     * Payment methods are looked up per invoice, so the API answers with the acceptors that
     * invoice can be paid through. Asked for the customer alone the answer carries every acceptor
     * that customer has, and paying through one the invoice refuses fails with a 400 the customer
     * can do nothing about.
     */
    test.describe('acceptors the invoice allows', () => {
        test('asks the API for the acceptors this invoice can be paid through', async ({
            page,
        }) => {
            api = await mountLoaded(page);

            expect(api.lastCall('paymentMethodOptions')?.body).toMatchObject({
                invoice_id: INVOICE_ID,
            });
        });

        test('pays through the acceptor it was answered with', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { authorizePayment: { body: aSuccessfulAuthorization() } },
            });

            await payInvoice(page).payButton.click();
            const authorization = await api.waitForCall('authorizePayment');

            expect(authorization.body).toMatchObject({
                payment_acceptor_id: PAYMENT_ACCEPTOR_ID,
            });
        });
    });

    test.describe('failure modes', () => {
        test('says so and reports when the invoice cannot be loaded', async ({ page }) => {
            api = await mountPayInvoice(page, {
                mocks: { invoice: { status: 404, body: { message: 'Not found' } } },
            });

            // Matched exactly, because a payment that fails says "Something went wrong while
            // saving your…" too.
            await expect(page.getByText('Something went wrong', { exact: true })).toBeVisible();
            await expect.poll(() => logsReported(page)).toContain('error:INITIAL_DATA_LOAD_FAILED');
            await expect(payInvoice(page).payButton).toHaveCount(0);
        });

        test('says the stored methods could not be read, rather than asking for a card again', async ({
            page,
        }) => {
            api = await mountLoaded(page, {
                mocks: { paymentMethods: { status: 500, body: { message: 'Boom' } } },
            });
            const ui = payInvoice(page);

            await expect(ui.storedPaymentMethodsError).toBeVisible();
            // Paying with a new method still works: only reading the stored ones failed.
            await expect(ui.payButton).toBeVisible();
            await expect
                .poll(() => logsReported(page))
                .toContain('error:PAYMENT_METHODS_LOAD_FAILED');
        });

        test('refuses a portal object meant for another screen', async ({ page }) => {
            api = await mountPayInvoice(page, {
                portalObject: {
                    ...(await import('../support/fixtures')).aCustomerPortalObject(),
                    type: 'INIT_PRICING_PLAN_SUBSCRIPTION',
                },
            });

            // The refusal itself first: `page.goto` resolves on the load event, before the
            // element has mounted anything, so the absences below hold for a page that has not
            // booted yet.
            await expect.poll(() => logsReported(page)).toContain('error:PORTAL_TYPE_NOT_ALLOWED');
            // The element refuses above the session, so the token is never exchanged either.
            expect(api.calls('accessToken')).toEqual([]);

            await expect(payInvoice(page).payButton).toHaveCount(0);
            expect(api.calls('invoice')).toEqual([]);
        });
    });
});
