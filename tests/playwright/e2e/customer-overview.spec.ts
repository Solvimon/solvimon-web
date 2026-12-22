import { test, expect, type Locator, type Page } from '@playwright/test';
import type { ApiMock } from '../support/api-mock';
import {
    customerOverview,
    hostEvents,
    codesReported,
    logsReported,
    mountCustomerOverview,
    type MountOptions,
} from '../support/customerOverview';
import {
    aCustomer,
    aCustomerPortalObject,
    anInvoiceRecord,
    aPaymentMethod,
    aShippingAddress,
    aSubscription,
    aWalletBalance,
    collection,
    CUSTOMER_ID,
    PAYMENT_ACCEPTOR_ID,
    paymentMethodOptions,
    walletBalances,
} from '../support/fixtures';

/**
 * The customer overview screen, end to end against a fully mocked API. See `checkout.spec.ts` for
 * what the harness does.
 *
 * This screen ends most of its flows by handing an action back to the host rather than doing
 * anything itself, so those tests assert on the `action-request` events the test app records.
 */

async function mountLoaded(page: Page, options: MountOptions = {}): Promise<ApiMock> {
    const api = await mountCustomerOverview(page, options);
    await expect(customerOverview(page).billingInformation).toBeVisible();
    return api;
}

test.describe('Customer overview', () => {
    let api: ApiMock;

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    // ─── Bootstrap ────────────────────────────────────────────────────────────

    test.describe('bootstrap', () => {
        test('loads everything it shows for the portal customer', async ({ page }) => {
            api = await mountLoaded(page);

            expect(new URL((await api.waitForCall('customer')).url).pathname).toBe(
                `/v1/portal/customers/${CUSTOMER_ID}`,
            );
            (
                await Promise.all([
                    api.waitForCall('invoices'),
                    api.waitForCall('subscriptions'),
                    api.waitForCall('paymentMethods'),
                ])
            ).forEach((call) => {
                expect(new URL(call.url).searchParams.get('customer_id')).toBe(CUSTOMER_ID);
            });
            expect(new URL((await api.waitForCall('walletBalances')).url).pathname).toBe(
                `/v1/portal/customers/${CUSTOMER_ID}/wallets/balance`,
            );
        });

        test('asks only for the subscriptions a customer is being billed for', async ({ page }) => {
            api = await mountLoaded(page);

            // The other request, for every status, only finds out whether a subscription ships.
            const query = api
                .calls('subscriptions')
                .map(({ url }) => new URL(url).searchParams)
                .find((params) => params.has('statuses[]'))!;
            expect(query.getAll('statuses[]')).toEqual(['ACTIVE']);
            expect(query.get('type')).toBe('BILLING');
            expect(query.getAll('expand[]')).toEqual(['ALL']);
        });

        test('asks for a first page of invoices rather than all of them', async ({ page }) => {
            api = await mountLoaded(page);

            const query = new URL(api.lastCall('invoices')!.url).searchParams;
            expect(query.get('page')).toBe('1');
            expect(query.get('limit')).toBe('5');
        });

        test('sends the access token on every call', async ({ page }) => {
            api = await mountLoaded(page);

            [
                api.lastCall('customer'),
                api.lastCall('invoices'),
                api.lastCall('subscriptions'),
                api.lastCall('paymentMethods'),
                api.lastCall('walletBalances'),
            ].forEach((call) => expect(call?.headers['authorization']).toMatch(/^Bearer .+/));
        });
    });

    // ─── What it shows ────────────────────────────────────────────────────────

    test.describe('what it shows', () => {
        test('renders the subscriptions the customer is billed for', async ({ page }) => {
            api = await mountLoaded(page, {
                subscriptions: [aSubscription({ name: 'Pro plan' })],
            });

            await expect(customerOverview(page).subscriptions).toContainText('Pro plan');
        });

        test('summarises the subscriptions rather than listing them all', async ({ page }) => {
            api = await mountLoaded(page, {
                subscriptions: [
                    aSubscription({ id: 'ppsu_1', name: 'First plan' }),
                    aSubscription({ id: 'ppsu_2', name: 'Second plan' }),
                    aSubscription({ id: 'ppsu_3', name: 'Third plan' }),
                ],
            });
            const ui = customerOverview(page);

            await expect(ui.subscriptions).toContainText('First plan');
            await expect(ui.subscriptions).toContainText('Second plan');
            await expect(ui.subscriptions).not.toContainText('Third plan');
            await expect(ui.subscriptions.getByRole('button', { name: /view all/i })).toBeVisible();
        });

        test('renders the invoices the customer has', async ({ page }) => {
            api = await mountLoaded(page, {
                invoices: [
                    anInvoiceRecord({ id: 'inv_1', number: 'INV-2026-001', total: '20.00' }),
                    anInvoiceRecord({ id: 'inv_2', number: 'INV-2026-002', total: '35.00' }),
                ],
            });
            const ui = customerOverview(page);

            await expect(ui.invoices).toContainText('INV-2026-001');
            await expect(ui.invoices).toContainText('INV-2026-002');
            await expect(ui.invoices).toContainText('€35.00');
        });

        test('offers Pay only on the invoices that can be paid', async ({ page }) => {
            api = await mountLoaded(page, {
                invoices: [
                    anInvoiceRecord({ id: 'inv_1', number: 'INV-1' }),
                    { ...anInvoiceRecord({ id: 'inv_2', number: 'INV-2' }), type: 'CREDIT' },
                    anInvoiceRecord({ id: 'inv_3', number: 'INV-3', status: 'VOID' }),
                    anInvoiceRecord({ id: 'inv_4', number: 'INV-4', status: 'DRAFT' }),
                    anInvoiceRecord({ id: 'inv_5', number: 'INV-5', openAmount: '0.00' }),
                ],
            });
            const ui = customerOverview(page);

            await expect(ui.invoices).toContainText('INV-5');
            await expect(ui.invoices.getByRole('button', { name: /^pay$/i })).toHaveCount(1);
            await expect(ui.invoices).toContainText('Credit note');
            await expect(ui.invoices).toContainText('Void');
        });

        test('names each invoice row after the invoice it opens', async ({ page }) => {
            api = await mountLoaded(page, {
                invoices: [anInvoiceRecord({ id: 'inv_1', number: 'INV-2026-001' })],
            });

            await customerOverview(page)
                .invoices.getByRole('button', { name: 'View invoice INV-2026-001' })
                .click();

            const { actions } = await hostEvents(page);
            expect(JSON.stringify(actions)).toContain('inv_1');
        });

        test('renders the billing information on file', async ({ page }) => {
            api = await mountLoaded(page, { customer: aCustomer({ email: 'ada@example.com' }) });
            const ui = customerOverview(page);

            await expect(ui.billingInformation).toContainText('Ada Lovelace');
            await expect(ui.billingInformation).toContainText('ada@example.com');
            await expect(ui.billingInformation).toContainText('Amsterdam');
        });

        test('renders the payment methods on file', async ({ page }) => {
            api = await mountLoaded(page, {
                paymentMethods: [aPaymentMethod({ lastFourDigits: '4242', isDefault: true })],
            });

            await expect(customerOverview(page).paymentMethods).toContainText('4242');
        });

        test('renders the wallets the customer holds', async ({ page }) => {
            api = await mountLoaded(page, {
                wallets: walletBalances([aWalletBalance({ name: 'Credits' })]),
            });

            await expect(customerOverview(page).walletBalances).toContainText('Credits');
        });
    });

    // ─── Handing back to the host ─────────────────────────────────────────────

    test.describe('handing back to the host', () => {
        test('asks the host to show an invoice rather than showing it itself', async ({ page }) => {
            api = await mountLoaded(page, {
                invoices: [anInvoiceRecord({ id: 'inv_1', number: 'INV-2026-001' })],
            });

            await customerOverview(page)
                .invoices.locator('.sv-invoices-list__cell--invoice')
                .last()
                .click();

            const { actions } = await hostEvents(page);
            expect(actions.map(({ action }) => action)).toContain('view-invoice');
            // Named, so the host knows which invoice to open.
            expect(JSON.stringify(actions)).toContain('inv_1');
        });

        test('asks the host to take payment for an open invoice', async ({ page }) => {
            api = await mountLoaded(page, {
                invoices: [anInvoiceRecord({ id: 'inv_1', number: 'INV-2026-001' })],
            });

            await customerOverview(page).invoices.getByRole('button', { name: /^pay$/i }).click();

            const { actions } = await hostEvents(page);
            expect(actions.map(({ action }) => action)).toContain('pay-invoice');
            // Named, so the host knows which invoice to open.
            expect(JSON.stringify(actions)).toContain('inv_1');
        });

        test('asks the host for the rest of the subscriptions', async ({ page }) => {
            api = await mountLoaded(page, {
                subscriptions: [
                    aSubscription({ id: 'ppsu_1' }),
                    aSubscription({ id: 'ppsu_2' }),
                    aSubscription({ id: 'ppsu_3' }),
                ],
            });

            await customerOverview(page)
                .subscriptions.getByRole('button', { name: /view all/i })
                .click();

            await expect
                .poll(async () => (await hostEvents(page)).actions.map(({ action }) => action))
                .toContain('view-all-subscriptions');
        });

        test('edits the billing information in a modal, without asking the host', async ({
            page,
        }) => {
            const customer = aCustomer();
            api = await mountLoaded(page, {
                customer,
                mocks: {
                    updateCustomer: (request) => ({
                        body: { ...customer, ...(request.postDataJSON() as object) },
                    }),
                },
            });

            await customerOverview(page)
                .billingInformation.getByRole('button', { name: /edit/i })
                .click();
            const modal = page.getByRole('dialog', { name: 'Edit billing information' });
            await modal.locator('input[type="email"]').fill('edited@example.com');
            await modal.getByRole('button', { name: 'Save changes' }).click();

            await expect(modal).toBeHidden();
            expect(api.lastCall('updateCustomer')!.body).toMatchObject({
                email: 'edited@example.com',
            });
            await expect(customerOverview(page).billingInformation).toContainText(
                'edited@example.com',
            );
            expect((await hostEvents(page)).actions.map(({ action }) => action)).not.toContain(
                'edit-billing-information',
            );
        });
    });

    // ─── Payment methods modal ────────────────────────────────────────────────

    test.describe('payment methods modal', () => {
        test('lists every payment method from Manage, without asking the host', async ({
            page,
        }) => {
            api = await mountLoaded(page, {
                paymentMethods: [
                    aPaymentMethod({ id: 'pame_1' }),
                    aPaymentMethod({ id: 'pame_2' }),
                    aPaymentMethod({ id: 'pame_3' }),
                    aPaymentMethod({ id: 'pame_4' }),
                ],
            });

            await customerOverview(page)
                .paymentMethods.getByRole('button', { name: 'Manage' })
                .click();
            const modal = page.getByRole('dialog', { name: 'Payment methods' });

            await expect(modal.locator('.sv-payment-methods__item')).toHaveCount(4);
            await modal.getByRole('button', { name: 'Close' }).last().click();
            await expect(modal).toBeHidden();
            expect((await hostEvents(page)).actions).toEqual([]);
        });

        test('lists the methods the block leaves out from Show all payment methods', async ({
            page,
        }) => {
            api = await mountLoaded(page, {
                paymentMethods: [
                    aPaymentMethod({ id: 'pame_1' }),
                    aPaymentMethod({ id: 'pame_2' }),
                    aPaymentMethod({ id: 'pame_3' }),
                    aPaymentMethod({ id: 'pame_4' }),
                    aPaymentMethod({ id: 'pame_5' }),
                ],
            });

            await customerOverview(page)
                .paymentMethods.getByRole('button', { name: 'Show all payment methods' })
                .click();

            await expect(
                page
                    .getByRole('dialog', { name: 'Payment methods' })
                    .locator('.sv-payment-methods__item'),
            ).toHaveCount(5);
        });

        test('opens on adding a method when the customer has none', async ({ page }) => {
            api = await mountLoaded(page, { paymentMethods: [] });

            await customerOverview(page)
                .paymentMethods.getByRole('button', { name: 'add a payment method' })
                .click();

            await expect(page.getByRole('dialog', { name: 'Add payment method' })).toBeVisible();
            expect((await hostEvents(page)).actions).toEqual([]);
        });

        test('confirms an Adyen method back from 3DS once, and shows it', async ({ page }) => {
            api = await mountCustomerOverview(page, {
                query: { payment_acceptor_id: PAYMENT_ACCEPTOR_ID, redirectResult: 'res_1' },
                mocks: {
                    paymentMethodOptions: { body: paymentMethodOptions({ gateways: ['ADYEN'] }) },
                    verifyPaymentDetails: { body: { payment_status: 'SUCCESS' } },
                },
            });

            await api.waitForCall('verifyPaymentDetails');
            await expect(page.getByRole('dialog', { name: 'Add payment method' })).toBeHidden();
            await expect.poll(() => api.calls('paymentMethods').length).toBe(2);
            expect(api.calls('verifyPaymentDetails')).toHaveLength(1);
            expect(new URL(page.url()).search).toBe('');
        });

        test('confirms a Stripe method back from a redirect with Stripe, and shows it', async ({
            page,
        }) => {
            api = await mountCustomerOverview(page, {
                query: {
                    payment_acceptor_id: PAYMENT_ACCEPTOR_ID,
                    redirect_status: 'succeeded',
                    setup_intent: 'seti_1Tester',
                    setup_intent_client_secret: 'seti_1Tester_secret_Abc123',
                },
                stripe: { intentStatus: 'succeeded' },
            });

            await expect.poll(() => api.calls('paymentMethods').length).toBe(2);
            await expect(page.getByRole('dialog', { name: 'Add payment method' })).toBeHidden();
            expect(
                await page.evaluate(() => Reflect.get(window, '__STRIPE_STUB_RETRIEVALS__')),
            ).toBe(1);
            expect(new URL(page.url()).search).toBe('');
        });
    });

    // ─── Failure modes ────────────────────────────────────────────────────────

    test.describe('failure modes', () => {
        test('says so when the wallets cannot be loaded, and shows the rest', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { walletBalances: { status: 500, body: { message: 'Boom' } } },
            });

            await expect(page.getByText(/could not load wallet balances/i)).toBeVisible();
            await expect(customerOverview(page).invoices).toBeVisible();
            await expect(customerOverview(page).billingInformation).toBeVisible();
            // The screen handled it, so the host is not told its initial load failed. One read is
            // enough: the notice above only renders once the load has settled, which is after the
            // report a failed load would have made.
            expect(await codesReported(page)).not.toContain('INITIAL_DATA_LOAD_FAILED');
            // And the one entry it does get is a warning, not something to be paged for: the
            // customer has already been told, by the block that asked for the balances.
            expect(await logsReported(page)).toContain('warn:REQUEST_FAILED');
            expect(await logsReported(page)).not.toContain('error:REQUEST_FAILED');
        });

        test('says so when the subscriptions cannot be loaded', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: { subscriptions: { status: 500, body: { message: 'Boom' } } },
            });

            await expect(customerOverview(page).subscriptions).toContainText(
                /could not load your subscriptions/i,
            );
            await expect(customerOverview(page).subscriptions).not.toContainText(
                /no subscriptions/i,
            );
        });

        test('says the stored methods could not be read, rather than showing none', async ({
            page,
        }) => {
            api = await mountLoaded(page, {
                mocks: { paymentMethods: { status: 500, body: { message: 'Boom' } } },
            });
            const methods = customerOverview(page).paymentMethods;

            await expect(methods).toContainText(/could not be loaded/i);
            await expect(methods).not.toContainText(/any payment methods yet/i);
            await expect
                .poll(() => logsReported(page))
                .toContain('error:PAYMENT_METHODS_LOAD_FAILED');
        });

        test('reports invoices that cannot be loaded', async ({ page }) => {
            api = await mountCustomerOverview(page, {
                mocks: { invoices: { status: 500, body: { message: 'Boom' } } },
            });

            // The screen says so first, so the log below belongs to a screen that did mount.
            await expect(customerOverview(page).invoices).toContainText(
                /could not load your invoices/i,
            );
            // `REQUEST_FAILED` rather than `INITIAL_DATA_LOAD_FAILED`: the list is the screen's own
            // block, which renders its failure and does not take the load down with it, so the
            // request service is the only thing that reports this one.
            await expect.poll(() => logsReported(page)).toContain('error:REQUEST_FAILED');
            expect(await logsReported(page)).not.toContain('error:INITIAL_DATA_LOAD_FAILED');
        });

        test('says so when the next invoices cannot be loaded, and lets the customer retry', async ({
            page,
        }) => {
            const firstPage = [1, 2, 3, 4, 5].map((n) =>
                anInvoiceRecord({ id: `inv_${n}`, number: `INV-${n}` }),
            );
            api = await mountLoaded(page, {
                mocks: {
                    invoices: [
                        {
                            body: {
                                ...collection(firstPage),
                                links: {
                                    current: '/v1/portal/invoices?page=1',
                                    next: '/v1/portal/invoices?page=2',
                                },
                            },
                        },
                        { status: 500, body: { message: 'Boom' } },
                        { body: collection([anInvoiceRecord({ id: 'inv_6', number: 'INV-6' })]) },
                    ],
                },
            });
            const ui = customerOverview(page);
            const loadMore = ui.invoices.getByRole('button', { name: /load more/i });
            const error = ui.invoices.getByText(/could not load your invoices/i);

            await loadMore.click();
            await expect(error).toBeVisible();

            // The button ignores a second click that follows the first too closely.
            await expect(async () => {
                await loadMore.click();
                await expect(ui.invoices).toContainText('INV-6', { timeout: 1000 });
            }).toPass();
            await expect(error).toHaveCount(0);
        });

        test('says the billing information could not be loaded when the customer cannot be', async ({
            page,
        }) => {
            api = await mountCustomerOverview(page, {
                mocks: { customer: { status: 404, body: { message: 'Not found' } } },
            });

            await expect(customerOverview(page).billingInformation).toContainText(
                'This could not be loaded',
            );
            await expect(customerOverview(page).subscriptions).toHaveCount(0);
        });

        test('refuses a portal object meant for another screen', async ({ page }) => {
            api = await mountCustomerOverview(page, {
                portalObject: aCustomerPortalObject({ type: 'INIT_PRICING_PLAN_SUBSCRIPTION' }),
            });

            // The refusal itself first: `page.goto` resolves on the load event, before the
            // element has mounted anything, so the absences below hold for a page that has not
            // booted yet.
            await expect.poll(() => logsReported(page)).toContain('error:PORTAL_TYPE_NOT_ALLOWED');
            // The element refuses above the session, so the token is never exchanged either.
            expect(api.calls('accessToken')).toEqual([]);

            await expect(customerOverview(page).screen).toHaveCount(0);
            expect(api.calls('customer')).toEqual([]);
        });
    });

    // ─── Shipping addresses ───────────────────────────────────────────────────

    test.describe('shipping addresses', () => {
        /** A subscription that ships, which is what puts the shipping addresses on the overview. */
        const shippedSubscription = (status = 'ACTIVE') => ({
            ...aSubscription(),
            status,
            default_shipping_address_id: 'shad_home',
        });
        const withShipping = { subscriptions: [shippedSubscription()] };

        test('leaves them out, and does not load them, without a subscription that ships', async ({
            page,
        }) => {
            api = await mountLoaded(page);

            await expect(customerOverview(page).paymentMethods).toBeVisible();
            await expect(customerOverview(page).shippingAddresses).toHaveCount(0);
            expect(api.calls('shippingAddresses')).toEqual([]);
        });

        test('shows them for a subscription that ships, whatever its status', async ({ page }) => {
            api = await mountLoaded(page, {
                mocks: {
                    // The active subscriptions first, then every status.
                    subscriptions: [
                        { body: collection([aSubscription()]) },
                        { body: collection([shippedSubscription('ENDED')]) },
                    ],
                },
            });

            await expect(customerOverview(page).shippingAddresses).toContainText('Damrak 1');
            const everyStatus = api
                .calls('subscriptions')
                .map(({ url }) => new URL(url).searchParams)
                .find((params) => !params.has('statuses[]'));
            expect(everyStatus?.get('customer_id')).toBe(CUSTOMER_ID);
        });

        test('needs no further request when an active subscription ships', async ({ page }) => {
            api = await mountLoaded(page, withShipping);

            await expect(customerOverview(page).shippingAddresses).toContainText('Damrak 1');
            expect(api.calls('subscriptions')).toHaveLength(1);
        });

        const HOME = aShippingAddress({ id: 'shad_home', isDefault: true });
        const OFFICE = aShippingAddress({ id: 'shad_office', line1: 'Herengracht 10' });

        const openManage = async (page: Page) => {
            await customerOverview(page)
                .shippingAddresses.getByRole('button', { name: /^manage$/i })
                .click();
            await expect(customerOverview(page).shippingAddressesModal).toBeVisible();
        };

        const modalItems = (page: Page) =>
            page.locator('.sv-shipping-addresses-modal .sv-shipping-address-list__item');

        test("lists the customer's shipping addresses, the default first", async ({ page }) => {
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [OFFICE, HOME],
            });
            const items = customerOverview(page).shippingAddresses.locator(
                '.sv-shipping-address-list__item',
            );

            await expect(customerOverview(page).shippingAddresses).toContainText(
                'Shipping addresses',
            );
            await expect(items).toHaveCount(2);
            await expect(items.first()).toContainText('Damrak 1');
            await expect(items.first()).toContainText('Default');
            await expect(items.last()).toContainText('Herengracht 10');

            const list = new URL((await api.waitForCall('shippingAddresses')).url).searchParams;
            expect(list.get('customer_id')).toBe(CUSTOMER_ID);
            expect(list.getAll('statuses[]')).toEqual(['ACTIVE']);
        });

        test('offers to add a first address when there are none', async ({ page }) => {
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [],
            });

            await customerOverview(page)
                .shippingAddresses.getByRole('button', { name: /add shipping address/i })
                .click();

            await expect(page.locator('input[name="shipping_address_line_1"]')).toBeVisible();
        });

        test('lists every address in the manage modal, the default first', async ({ page }) => {
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [OFFICE, HOME],
            });

            await openManage(page);

            const items = modalItems(page);
            await expect(items).toHaveCount(2);
            await expect(items.first()).toContainText('Damrak 1');
            await expect(items.first()).toContainText('Default');
        });

        test('adds an address and goes back to the list, which now has it', async ({ page }) => {
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [HOME],
                mocks: {
                    shippingAddresses: [
                        { body: collection([HOME]) },
                        {
                            body: collection([
                                HOME,
                                aShippingAddress({ id: 'shad_new', line1: 'Keizersgracht 5' }),
                            ]),
                        },
                    ],
                    createShippingAddress: {
                        status: 201,
                        body: aShippingAddress({ id: 'shad_new', line1: 'Keizersgracht 5' }),
                    },
                },
            });
            await openManage(page);

            await page.getByRole('button', { name: /add shipping address/i }).click();
            await page.locator('input[name="shipping_address_line_1"]').fill('Keizersgracht 5');
            await page.locator('input[name="shipping_postal_code"]').fill('1015 CJ');
            await page.locator('input[name="shipping_city"]').fill('Amsterdam');
            await page.locator('input[name="shipping_phone_number"]').fill('+31 6 12345678');
            await page.getByRole('button', { name: /save address/i }).click();

            const created = await api.waitForCall('createShippingAddress');
            expect(created.body).toMatchObject({
                customer_id: CUSTOMER_ID,
                status: 'ACTIVE',
                address: { line1: 'Keizersgracht 5', city: 'Amsterdam', country: 'NL' },
            });
            await expect(modalItems(page)).toHaveCount(2);
            await expect(customerOverview(page).shippingAddressesModal).toContainText(
                'Keizersgracht 5',
            );
        });

        test('stores nothing while the form says something is missing', async ({ page }) => {
            api = await mountLoaded(page, withShipping);
            await openManage(page);

            await page.getByRole('button', { name: /add shipping address/i }).click();
            await page.getByRole('button', { name: /save address/i }).click();

            await expect(page.locator('input[name="shipping_address_line_1"]')).toBeVisible();
            expect(api.calls('createShippingAddress')).toEqual([]);
        });

        test('deletes an address once the customer confirms', async ({ page }) => {
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [HOME, OFFICE],
                mocks: { deleteShippingAddress: { body: OFFICE } },
            });
            await openManage(page);

            await customerOverview(page).shippingAddressMenuFor(1).click();
            await page.getByText(/^delete$/i).click();
            expect(api.calls('deleteShippingAddress')).toEqual([]);
            await page
                .getByRole('button', { name: /^delete$/i })
                .last()
                .click();

            const call = await api.waitForCall('deleteShippingAddress');
            expect(new URL(call.url).pathname).toBe(
                '/v1/portal/shipping-addresses/shad_office/deprecate',
            );
        });

        const openEditFor = async (page: Page, menu: Locator) => {
            await menu.click();
            // The billing information has an Edit button of its own.
            await page
                .getByRole('list')
                .getByRole('button', { name: /^edit$/i })
                .click();
        };

        test('stores an edit as a new address and retires the old one', async ({ page }) => {
            const REPLACEMENT = aShippingAddress({ id: 'shad_new', line1: 'Herengracht 12' });
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [HOME, OFFICE],
                mocks: {
                    createShippingAddress: { status: 201, body: REPLACEMENT },
                    deleteShippingAddress: { body: OFFICE },
                },
            });
            await openManage(page);

            await openEditFor(page, customerOverview(page).shippingAddressMenuFor(1));
            const line1 = page.locator('input[name="shipping_address_line_1"]');
            await expect(line1).toHaveValue('Herengracht 10');
            await line1.fill('Herengracht 12');
            await page.getByRole('button', { name: /save address/i }).click();

            const created = await api.waitForCall('createShippingAddress');
            expect(created.body).toMatchObject({
                customer_id: CUSTOMER_ID,
                status: 'ACTIVE',
                address: { line1: 'Herengracht 12', city: 'Amsterdam', country: 'NL' },
            });
            expect((created.body as { reference: string }).reference).not.toBe('shad_office');
            const retired = await api.waitForCall('deleteShippingAddress');
            expect(new URL(retired.url).pathname).toBe(
                '/v1/portal/shipping-addresses/shad_office/deprecate',
            );
        });

        test("edits an address from the block's menu and closes once saved", async ({ page }) => {
            api = await mountLoaded(page, {
                ...withShipping,
                shippingAddresses: [HOME, OFFICE],
                mocks: {
                    createShippingAddress: {
                        status: 201,
                        body: aShippingAddress({ id: 'shad_new' }),
                    },
                    deleteShippingAddress: { body: OFFICE },
                },
            });

            await openEditFor(page, customerOverview(page).shippingAddressBlockMenuFor(1));
            await expect(page.getByText('Edit shipping address')).toBeVisible();
            await page.getByRole('button', { name: /save address/i }).click();

            await api.waitForCall('deleteShippingAddress');
            await expect(customerOverview(page).shippingAddressesModal).toBeHidden();
        });
    });
});
