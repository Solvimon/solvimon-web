import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import type { PricingPlanScheduleInfoExpanded } from '@solvimon/solvimon-types';
import {
    CHECKOUT_SESSION_EDIT_DEBOUNCE_MS,
    COMPLETION_POLL_LIMIT_MS,
    PREVIEW_RETRY_DELAY_MS,
    SAVE_RETRY_DELAYS_MS,
    useCheckoutSession,
} from './useCheckoutSession';
import { MAX_SHIPPING_ADDRESSES } from './sessionShippingAddresses';
import { ApiError } from '@/services/apiError';
import type {
    CheckoutSession,
    CheckoutSessionFieldDisplay,
    CheckoutSessionNewCustomer,
    CheckoutSessionPortalUrlResponse,
    CheckoutSessionPreview,
} from '@/types/checkoutSession';
import { providerMockLogger } from '@/test-utils/providerMock';
import type { CheckoutShippingAddress } from '@/public/screens/Checkout/Checkout.source.types';

const {
    mockGet,
    mockUpdate,
    mockPreview,
    mockGetGeoLocation,
    mockRedirect,
    mockGetOptions,
    mockDispatch,
} = vi.hoisted(() => ({
    mockDispatch: vi.fn(),
    mockGet: vi.fn(),
    mockGetGeoLocation: vi.fn(),
    mockUpdate: vi.fn(),
    mockPreview: vi.fn(),
    mockRedirect: vi.fn(),
    mockGetOptions: vi.fn(),
}));

vi.mock('@/components/providers/HostElementProvider/composables/useHostEvent', () => ({
    useHostEvent: () => ({ dispatch: mockDispatch, componentName: 'solvimon-checkout-session' }),
}));

vi.mock('@/services/customer', () => ({
    createCustomerService: () => ({ checkTaxID: vi.fn() }),
}));

vi.mock('@/services/paymentMethods', () => ({
    createPaymentMethodsService: () => ({ getPaymentMethodOptions: mockGetOptions }),
}));

vi.mock('@/utils/url', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/utils/url')>()),
    safeUrlRedirect: mockRedirect,
}));

vi.mock('@/services/checkoutSessions', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/services/checkoutSessions')>()),
    createCheckoutSessionsService: () => ({
        getCheckoutSession: mockGet,
        updateCheckoutSession: mockUpdate,
        previewCheckoutSession: mockPreview,
    }),
}));

vi.mock('@/services/geolocation', () => ({
    createGeoLocationService: () => ({ getGeoLocation: mockGetGeoLocation }),
}));

const PORTAL_URL_ID = 'purl_1';

const scheduleInfo = (id: string) =>
    ({
        id,
        type: 'DEFAULT',
        pricing_plan_version: { id: `ppve_${id}`, pricing_categories: [] },
    }) as unknown as PricingPlanScheduleInfoExpanded;

const createSession = (overrides: Partial<CheckoutSession> = {}): CheckoutSession => ({
    status: 'OPEN',
    payment_status: 'UNPAID',
    version: 1,
    success_url: 'https://shop.test/done?session={CHECKOUT_SESSION_ID}',
    cancel_url: 'https://shop.test/cancel/{CHECKOUT_SESSION_ID}',
    note: 'Read the **terms**.',
    customers: [
        {
            customer: {
                reference: 'cust-ref',
                type: 'ORGANIZATION',
                email: 'billing@acme.test',
                organization: {
                    legal_name: 'Acme',
                    registered_address: { country: 'NL', city: 'Utrecht' },
                },
            },
            effective_display: {
                customer_type: 'READ_ONLY',
                customer_details: 'EDITABLE',
                address: 'EDITABLE',
                tax_ids: 'EDITABLE',
                email: 'EDITABLE',
                custom_fields: 'HIDDEN',
                shipping_addresses: 'HIDDEN',
            },
        },
    ],
    pricing_plan_subscriptions: [
        {
            template_pricing_plan_subscription_id: 'ppsu_template',
            pricing_plan_subscription: { reference: 'sub-ref', customer_reference: 'cust-ref' },
            billing_period: { type: 'MONTH', value: 1 },
            pricing_plan_schedule_infos: [scheduleInfo('pps_1')],
            options: {
                edit_seats: [
                    {
                        pricing_item_config_id: 'pic_seats',
                        min: { number: '2' },
                        max: { number: '10' },
                    },
                ],
                allow_promotion_codes: 'SINGLE',
            },
            starting_values: [
                {
                    pricing_plan_schedule_id: 'pps_1',
                    seats_values: [{ pricing_item_config_id: 'pic_seats', number: '3' }],
                },
            ],
        },
    ],
    ...overrides,
});

const organizationCustomer = (
    organization: NonNullable<CheckoutSessionNewCustomer['organization']>,
    email = 'billing@acme.test',
): CheckoutSession['customers'][number] => ({
    ...createSession().customers[0],
    customer: { reference: 'cust-ref', type: 'ORGANIZATION', email, organization },
});

const portalUrl = (
    session: Partial<CheckoutSession> = {},
    status: CheckoutSessionPortalUrlResponse['status'] = 'PUBLISHED',
): CheckoutSessionPortalUrlResponse => ({
    object_type: 'PORTAL_URL',
    id: PORTAL_URL_ID,
    type: 'CHECKOUT_SESSION',
    status,
    checkout_session: createSession(session),
});

const previewOf = (version: number, missingFields?: string[]): CheckoutSessionPreview => ({
    invoices: [
        {
            customer_reference: 'cust-ref',
            invoice: { id: `inv_${version}` } as never,
            pricing_plan_subscription_references: ['sub-ref'],
        },
    ],
    total: { currency: 'EUR', amount_excl_tax: '100.00', tax: '21.00', amount_incl_tax: '121.00' },
    checkout_session: { version, ...(missingFields && { missing_fields: missingFields }) },
});

function setup(portalUrlId = PORTAL_URL_ID) {
    return mounted(portalUrlId).result;
}

function mounted(portalUrlId = PORTAL_URL_ID) {
    let result!: ReturnType<typeof useCheckoutSession>;
    const wrapper = mount(
        defineComponent({
            setup() {
                result = useCheckoutSession({ portalUrlId });
                return () => h('div');
            },
        }),
    );
    return { result, wrapper };
}

async function loaded(portalUrlId?: string) {
    const result = setup(portalUrlId);
    await flushPromises();
    return result;
}

const sectionOf = (source: ReturnType<typeof useCheckoutSession>['source'], index = 0) =>
    source.planCustomizations!.value[index];

const settleEdits = async () => {
    await vi.advanceTimersByTimeAsync(CHECKOUT_SESSION_EDIT_DEBOUNCE_MS + 10);
    await flushPromises();
};

describe('useCheckoutSession', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        mockGet.mockReset().mockResolvedValue(portalUrl());
        mockUpdate.mockReset();
        mockPreview.mockReset().mockResolvedValue(previewOf(1));
        mockGetGeoLocation.mockReset().mockRejectedValue(new Error('none'));
        mockRedirect.mockReset();
        mockGetOptions.mockReset().mockResolvedValue([]);
        mockDispatch.mockReset().mockReturnValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
        // A test that arrives from a gateway leaves its query string behind otherwise.
        window.history.replaceState(null, '', '/');
    });

    describe('on load', () => {
        it('reads the session and previews it at the same time', async () => {
            mockGet.mockReturnValue(new Promise(() => {}));
            setup();
            await flushPromises();

            expect(mockGet).toHaveBeenCalledWith(PORTAL_URL_ID, { expanded: true });
            expect(mockPreview).toHaveBeenCalledWith(PORTAL_URL_ID);
        });

        it('reads the plan of each subscription from the session, expanded', async () => {
            const billingEntity = { id: 'bile_1', legal_name: 'Seller B.V.' };
            mockGet.mockResolvedValue(
                portalUrl({
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            name: 'Pro for Acme',
                            billing_currency: 'EUR',
                            billing_entity_id: 'bile_1',
                            billing_entity: billingEntity as never,
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            expect(mockGet).toHaveBeenCalledWith(PORTAL_URL_ID, { expanded: true });
            expect(source.subscription.value).toStrictEqual({
                id: 'ppsu_template',
                name: 'Pro for Acme',
                billing_period: { type: 'MONTH', value: 1 },
                billing_currency: 'EUR',
                billing_entity_id: 'bile_1',
                billing_entity: billingEntity,
                pricing_plan_schedule_infos: [scheduleInfo('pps_1')],
            });
        });

        it('names the subscription as the session asks when the read leaves its name out', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            pricing_plan_subscription: {
                                reference: 'sub-ref',
                                customer_reference: 'cust-ref',
                                name: 'Pro for Acme',
                            },
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            expect(source.subscription.value?.name).toBe('Pro for Acme');
        });

        it('names the subscription as the session asks, over the name the read resolves', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            name: 'Pro template',
                            pricing_plan_subscription: {
                                reference: 'sub-ref',
                                customer_reference: 'cust-ref',
                                name: 'Pro for Acme',
                            },
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            expect(source.subscription.value?.name).toBe('Pro for Acme');
        });

        it('reports a subscription whose plan came only partly, and offers no section for it', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            pricing_plan_schedule_infos: [
                                scheduleInfo('pps_1'),
                                { id: 'pps_later' } as PricingPlanScheduleInfoExpanded,
                            ],
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            expect(source.planCustomizations?.value).toStrictEqual([]);
            expect(source.hasSubscriptionLoadFailed.value).toBe(true);
            expect(providerMockLogger.error).toHaveBeenCalledWith(
                'SUBSCRIPTION_LOAD_FAILED',
                expect.any(String),
                {},
            );
        });

        it('fills the form from the first customer, and the quantities from the subscription', async () => {
            const { source } = await loaded();

            expect(source.checkoutForm.form.value).toMatchObject({
                type: 'ORGANIZATION',
                email: 'billing@acme.test',
                companyLegalName: 'Acme',
                country: 'NL',
                city: 'Utrecht',
            });
            expect(sectionOf(source)).toMatchObject({
                subscription: { id: 'ppsu_template' },
                minimums: { seatsValues: [{ pricing_item_config_id: 'pic_seats', number: '2' }] },
                maximums: { seatsValues: [{ pricing_item_config_id: 'pic_seats', number: '10' }] },
                editableConfigIds: ['pic_seats'],
            });
            expect(sectionOf(source).seatsValues.value).toStrictEqual([
                { pricing_item_config_id: 'pic_seats', number: '3' },
            ]);
        });

        it('shows the invoice and the total of the preview', async () => {
            const { source } = await loaded();

            expect(source.invoicePreview.value).toMatchObject({ id: 'inv_1' });
            expect(source.amount.value).toStrictEqual({ quantity: '121.00', currency: 'EUR' });
            expect(source.trialInvoicePreview.value).toBeUndefined();
            expect(source.invoicePreviewByBillingPeriod.value).toStrictEqual({});
        });

        it('puts the portal URL id in place of the placeholder in both URLs, and passes the note on', async () => {
            const { source } = await loaded();

            expect(source.successUrl.value).toBe('https://shop.test/done?session=purl_1');
            expect(source.cancelUrl?.value).toBe('https://shop.test/cancel/purl_1');
            expect(source.note.value).toBe('Read the **terms**.');
        });

        it('previews again when the preview is of an older version than the session', async () => {
            mockGet.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValueOnce(previewOf(1)).mockResolvedValueOnce(previewOf(2));

            const { source } = await loaded();

            expect(mockPreview).toHaveBeenCalledTimes(2);
            expect(source.invoicePreview.value).toMatchObject({ id: 'inv_2' });
            expect(source.isInvoicePreviewStale.value).toBe(false);
        });

        it('reports a session it cannot read, and shows the checkout as not available', async () => {
            mockGet.mockRejectedValue(new Error('down'));
            const { source } = await loaded();

            expect(providerMockLogger.error).toHaveBeenCalledWith(
                'CHECKOUT_SESSION_LOAD_FAILED',
                expect.any(String),
                {},
                expect.any(Error),
            );
            expect(source.hasSubscriptionLoadFailed.value).toBe(true);
        });

        it('prices in the currency of the session preview', async () => {
            const { source } = await loaded();

            expect(source.pricingCurrency.value).toBe('EUR');
        });
    });

    describe('saving an edit', () => {
        it('patches only the keys the customer changed, against the version read', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(1);
            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    customers: [{ customer: { email: 'finance@acme.test' } }],
                },
            });
        });

        it('takes the response as the new state and previews it, without reading the session again', async () => {
            mockUpdate.mockResolvedValue(
                portalUrl({ version: 2, note: 'Updated note', success_url: undefined }),
            );
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();
            mockPreview.mockClear();

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(mockPreview).toHaveBeenCalledTimes(1);
            expect(source.note.value).toBe('Updated note');
        });

        it('waits for the customer to stop typing before it patches', async () => {
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'f@acme.test';
            await vi.advanceTimersByTimeAsync(CHECKOUT_SESSION_EDIT_DEBOUNCE_MS / 2);

            expect(mockUpdate).not.toHaveBeenCalled();
            expect(source.isInvoicePreviewStale.value).toBe(true);
        });

        it('sends a changed seat count for the schedule it belongs to', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            sectionOf(source).seatsValues.value = [
                { pricing_item_config_id: 'pic_seats', number: '5' },
            ];
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    pricing_plan_subscriptions: [
                        {
                            pricing_plan_schedule_customizations: [
                                {
                                    pricing_plan_schedule_id: 'pps_1',
                                    seats_values: [
                                        { pricing_item_config_id: 'pic_seats', number: '5' },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            });
        });

        it('clears the tax ids with null when the customer empties the VAT number', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            ...createSession().customers[0],
                            customer: {
                                ...createSession().customers[0].customer!,
                                organization: {
                                    legal_name: 'Acme',
                                    registered_address: { country: 'NL', city: 'Utrecht' },
                                    tax_ids: [{ id: 'NL123', type: 'GENERIC_TAX_ID' }],
                                },
                            },
                        },
                    ],
                }),
            );
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.companyVatNumber = '';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                { customer: { organization: { tax_ids: null } } },
            ]);
        });

        it('does not send a group the session shows read-only', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            ...createSession().customers[0],
                            effective_display: {
                                customer_type: 'READ_ONLY',
                                customer_details: 'READ_ONLY',
                                address: 'EDITABLE',
                                tax_ids: 'HIDDEN',
                                email: 'READ_ONLY',
                                custom_fields: 'HIDDEN',
                                shipping_addresses: 'HIDDEN',
                            },
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'other@acme.test';
            source.checkoutForm.form.value.companyLegalName = 'Other';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('reads the session again and resends the edit on its version when the version was stale', async () => {
            mockUpdate
                .mockRejectedValueOnce(
                    new ApiError({ statusCode: 400, field: 'checkout_session.expected_version' }),
                )
                .mockResolvedValueOnce(portalUrl({ version: 4 }));
            mockPreview.mockResolvedValue(previewOf(4));
            const { source } = await loaded();
            mockGet.mockResolvedValue(portalUrl({ version: 3 }));

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(mockGet).toHaveBeenCalledTimes(2);
            expect(mockUpdate).toHaveBeenCalledTimes(2);
            expect(mockUpdate.mock.calls[1][1]).toStrictEqual({
                checkout_session: {
                    expected_version: 3,
                    customers: [{ customer: { email: 'finance@acme.test' } }],
                },
            });
        });

        it('warns about an edit the API refused, and does not send it again on its own', async () => {
            mockUpdate.mockRejectedValue(new ApiError({ statusCode: 400, field: 'email' }));
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(1);
            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(providerMockLogger.warn).toHaveBeenCalledWith(
                'CHECKOUT_SESSION_UPDATE_REFUSED',
                expect.any(String),
                { field: 'email' },
                expect.any(ApiError),
            );
            expect(providerMockLogger.error).not.toHaveBeenCalled();
            expect(providerMockLogger.capture).not.toHaveBeenCalled();
        });

        it('sends an edit lost on the network again, so the order can be paid once it is saved', async () => {
            mockUpdate
                .mockRejectedValueOnce(new TypeError('Failed to fetch'))
                .mockResolvedValueOnce(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();
            mockUpdate.mockClear();

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();
            expect(mockUpdate).toHaveBeenCalledTimes(1);
            expect(source.canPay?.value).toBe(false);

            await vi.advanceTimersByTimeAsync(SAVE_RETRY_DELAYS_MS[0]);

            expect(mockUpdate).toHaveBeenCalledTimes(2);
            expect(mockUpdate.mock.calls[1]).toStrictEqual(mockUpdate.mock.calls[0]);
            expect(source.canPay?.value).toBe(true);
        });

        it('sends an edit the server failed on again a few times, waiting longer each time, then stops', async () => {
            mockUpdate.mockRejectedValue(new ApiError({ statusCode: 503 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();
            await vi.advanceTimersByTimeAsync(SAVE_RETRY_DELAYS_MS[0] - 50);
            expect(mockUpdate).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(50);
            expect(mockUpdate).toHaveBeenCalledTimes(2);
            await vi.advanceTimersByTimeAsync(SAVE_RETRY_DELAYS_MS[1] - 50);
            expect(mockUpdate).toHaveBeenCalledTimes(2);
            await vi.advanceTimersByTimeAsync(50);
            expect(mockUpdate).toHaveBeenCalledTimes(3);
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS * 5);

            expect(mockUpdate).toHaveBeenCalledTimes(1 + SAVE_RETRY_DELAYS_MS.length);
        });

        it('leaves a refused seat count out of later edits until the customer changes it again', async () => {
            mockUpdate
                .mockRejectedValueOnce(
                    new ApiError({
                        statusCode: 400,
                        field: 'checkout_session.pricing_plan_subscriptions.0.pricing_plan_schedule_customizations.0.seats_values.0.number',
                    }),
                )
                .mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();
            const seats = (number: string) => [{ pricing_item_config_id: 'pic_seats', number }];

            sectionOf(source).seatsValues.value = seats('5');
            await settleEdits();
            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(2);
            expect(mockUpdate.mock.calls[1][1]).toStrictEqual({
                checkout_session: {
                    expected_version: 1,
                    customers: [{ customer: { organization: { legal_name: 'Acme BV' } } }],
                },
            });

            sectionOf(source).seatsValues.value = seats('6');
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(3);
            expect(
                mockUpdate.mock.calls[2][1].checkout_session.pricing_plan_subscriptions,
            ).toStrictEqual([
                {
                    pricing_plan_schedule_customizations: [
                        { pricing_plan_schedule_id: 'pps_1', seats_values: seats('6') },
                    ],
                },
            ]);
        });

        it('leaves out all of a customer the API refused on a field the edit did not send', async () => {
            mockUpdate
                .mockRejectedValueOnce(
                    new ApiError({
                        statusCode: 400,
                        field: 'checkout_session.customers.0.customer.organization.registration_number',
                    }),
                )
                .mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();
            sectionOf(source).seatsValues.value = [
                { pricing_item_config_id: 'pic_seats', number: '5' },
            ];
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(2);
            expect(mockUpdate.mock.calls[1][1].checkout_session.customers).toBeUndefined();
        });

        it('does not resend an edit the API refused after a stale version', async () => {
            mockUpdate
                .mockRejectedValueOnce(
                    new ApiError({ statusCode: 400, field: 'checkout_session.expected_version' }),
                )
                .mockRejectedValueOnce(
                    new ApiError({
                        statusCode: 400,
                        field: 'checkout_session.customers.0.customer.email',
                    }),
                );
            const { source } = await loaded();
            mockGet.mockResolvedValue(portalUrl({ version: 3 }));

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();
            mockUpdate.mockResolvedValue(portalUrl({ version: 4 }));
            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(3);
            expect(mockUpdate.mock.calls[2][1].checkout_session.customers).toStrictEqual([
                { customer: { organization: { legal_name: 'Acme BV' } } },
            ]);
        });

        it('sends nothing for a session it was just filled from, typed tax ids and all', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        organizationCustomer({
                            legal_name: 'Acme',
                            registered_address: {
                                line1: 'Main 1',
                                postal_code: '3511 AB',
                                city: 'Utrecht',
                                country: 'NL',
                            },
                            tax_ids: [
                                { id: 'NL123456789B01', type: 'EU_VAT' },
                                { id: '12345678', type: 'NL_KVK' },
                            ],
                        }),
                    ],
                }),
            );
            await loaded();
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('fills the registration number and tax exemption, and sends nothing on load', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        organizationCustomer({
                            legal_name: 'Acme',
                            registered_address: { country: 'NL', city: 'Utrecht' },
                            registration_number: '12345678',
                            tax_exempt: true,
                            tax_exempt_note: 'Charity',
                        }),
                    ],
                }),
            );
            const { source } = await loaded();
            await settleEdits();

            expect(source.checkoutForm.form.value).toMatchObject({
                companyRegistrationNumber: '12345678',
                taxExempt: true,
                taxExemptNote: 'Charity',
            });
            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('sends a changed registration number and tax exemption, trimmed', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.companyRegistrationNumber = ' 12345678 ';
            source.checkoutForm.form.value.taxExempt = true;
            source.checkoutForm.form.value.taxExemptNote = ' Charity ';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                {
                    customer: {
                        organization: {
                            registration_number: '12345678',
                            tax_exempt: true,
                            tax_exempt_note: 'Charity',
                        },
                    },
                },
            ]);
        });

        it('sends an exemption turned off as false, without its reason', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        organizationCustomer({
                            legal_name: 'Acme',
                            registered_address: { country: 'NL', city: 'Utrecht' },
                            tax_exempt: true,
                        }),
                    ],
                }),
            );
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.taxExempt = false;
            source.checkoutForm.form.value.taxExemptNote = 'Charity';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                { customer: { organization: { tax_exempt: false } } },
            ]);
        });

        it('does not send a registration number or tax exemption the session does not let it edit', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            ...createSession().customers[0],
                            effective_display: {
                                ...createSession().customers[0].effective_display!,
                                customer_details: 'READ_ONLY',
                                tax_ids: 'HIDDEN',
                            },
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            source.checkoutForm.form.value.companyRegistrationNumber = '12345678';
            source.checkoutForm.form.value.taxExempt = true;
            source.checkoutForm.form.value.taxExemptNote = 'Charity';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('sends nothing for an individual whose name the API returns with empty parts', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            ...createSession().customers[0],
                            customer: {
                                reference: 'cust-ref',
                                type: 'INDIVIDUAL',
                                email: 'ada@home.test',
                                individual: {
                                    name: { first_name: 'Ada', last_name: 'Lovelace', infix: null },
                                    residential_address: { country: 'NL', city: ' Utrecht ' },
                                },
                            } as never,
                        },
                    ],
                }),
            );
            await loaded();
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('replaces only the first tax id when the VAT number changes, keeping its type and the others', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        organizationCustomer({
                            legal_name: 'Acme',
                            registered_address: { country: 'NL', city: 'Utrecht' },
                            tax_ids: [
                                { id: 'NL123456789B01', type: 'EU_VAT' },
                                { id: '12345678', type: 'NL_KVK' },
                            ],
                        }),
                    ],
                }),
            );
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.companyVatNumber = 'NL999999999B01';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                {
                    customer: {
                        organization: {
                            tax_ids: [
                                { id: 'NL999999999B01', type: 'EU_VAT' },
                                { id: '12345678', type: 'NL_KVK' },
                            ],
                        },
                    },
                },
            ]);
        });

        it('never sends the customer type, nor the block of the other type', async () => {
            const { source } = await loaded();

            source.checkoutForm.form.value.type = 'INDIVIDUAL';
            source.checkoutForm.form.value.firstName = 'Ada';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('sends nothing for a customer that already exists', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            customer_id: 'cus_1',
                            effective_display: createSession().customers[0].effective_display,
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            source.checkoutForm.form.value.companyLegalName = 'Acme';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('leaves a group with an invalid field out, and sends the rest', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'not an email';
            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                { customer: { organization: { legal_name: 'Acme BV' } } },
            ]);
        });

        it.each([
            ['above its maximum', '11'],
            ['below its minimum', '1'],
            ['not a whole number of seats', '3.5'],
        ])('does not send a seat count %s', async (_, number) => {
            const { source } = await loaded();

            sectionOf(source).seatsValues.value = [{ pricing_item_config_id: 'pic_seats', number }];
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('takes the value the API made of what it was sent, and patches once', async () => {
            mockUpdate.mockResolvedValue(
                portalUrl({
                    version: 2,
                    customers: [
                        {
                            ...createSession().customers[0],
                            customer: {
                                ...createSession().customers[0].customer!,
                                email: 'finance@acme.test',
                            },
                        },
                    ],
                }),
            );
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'Finance@ACME.test';
            await settleEdits();
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(1);
            expect(source.checkoutForm.form.value.email).toBe('finance@acme.test');
        });

        it('stops, and warns once, when a save leaves the edit it sent as it was', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();

            sectionOf(source).seatsValues.value = [
                { pricing_item_config_id: 'pic_seats', number: '5' },
            ];
            await settleEdits();
            await settleEdits();
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(1);
            expect(
                providerMockLogger.warn.mock.calls.filter(
                    ([code]) => code === 'CHECKOUT_SESSION_EDIT_NOT_APPLIED',
                ),
            ).toHaveLength(1);
            expect(source.isInvoicePreviewStale.value).toBe(false);
        });

        it('after a stale version, sends the same edit and takes what changed elsewhere into the form', async () => {
            mockUpdate
                .mockRejectedValueOnce(
                    new ApiError({ statusCode: 400, field: 'checkout_session.expected_version' }),
                )
                .mockImplementationOnce(() =>
                    Promise.resolve(
                        portalUrl({
                            version: 4,
                            customers: [
                                organizationCustomer(
                                    {
                                        legal_name: 'Acme Holding',
                                        registered_address: { country: 'NL', city: 'Utrecht' },
                                    },
                                    'finance@acme.test',
                                ),
                            ],
                        }),
                    ),
                );
            mockPreview.mockResolvedValue(previewOf(4));
            const { source } = await loaded();
            mockGet.mockResolvedValue(
                portalUrl({
                    version: 3,
                    customers: [
                        organizationCustomer({
                            legal_name: 'Acme Holding',
                            registered_address: { country: 'NL', city: 'Utrecht' },
                        }),
                    ],
                }),
            );

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(mockUpdate.mock.calls[1][1]).toStrictEqual({
                checkout_session: {
                    expected_version: 3,
                    customers: [{ customer: { email: 'finance@acme.test' } }],
                },
            });
            expect(mockUpdate).toHaveBeenCalledTimes(2);
        });

        it.each([
            ['the session is no longer open', portalUrl({ status: 'PROCESSING' })],
            ['the link is closed', portalUrl({ status: 'COMPLETED' }, 'CLOSED')],
        ])('changes nothing when %s', async (_, response) => {
            mockGet.mockResolvedValue(response);
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
            expect(source.canPay?.value).toBe(false);
            expect(source.promotionCode.isAllowed?.value).toBe(false);
        });
    });

    describe('the customer type', () => {
        /** A customer the platform left the type of to the buyer, so its blocks are empty too. */
        const unpicked = (
            display: CheckoutSessionFieldDisplay = 'EDITABLE',
        ): CheckoutSession['customers'][number] => {
            const [entry] = createSession().customers;
            return {
                ...entry,
                customer: { reference: 'cust-ref', email: 'billing@acme.test' },
                effective_display: { ...entry.effective_display!, customer_type: display },
            };
        };

        it('leaves the form without a type while the session gives none', async () => {
            mockGet.mockResolvedValue(portalUrl({ customers: [unpicked()] }));
            const { source } = await loaded();

            expect(source.checkoutForm.form.value.type).toBeUndefined();
        });

        it('sends the type the customer picks on its own, before the fields of its block', async () => {
            mockGet.mockResolvedValue(portalUrl({ customers: [unpicked()] }));
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();

            source.checkoutForm.form.value.type = 'ORGANIZATION';
            source.checkoutForm.form.value.companyLegalName = 'Acme';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    customers: [{ customer: { type: 'ORGANIZATION' } }],
                },
            });
        });

        it('puts a refused type back and keeps saving the rest of the customer', async () => {
            mockGet.mockResolvedValue(portalUrl({ customers: [unpicked()] }));
            mockUpdate.mockRejectedValueOnce(
                new ApiError({
                    statusCode: 400,
                    field: 'checkout_session.customers.0.customer.type',
                }),
            );
            const { source } = await loaded();

            source.checkoutForm.form.value.type = 'ORGANIZATION';
            await settleEdits();

            expect(source.checkoutForm.form.value.type).toBeUndefined();

            mockUpdate.mockReset().mockResolvedValue(portalUrl({ version: 2 }));
            source.checkoutForm.form.value.email = 'new@acme.test';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    customers: [{ customer: { email: 'new@acme.test' } }],
                },
            });
        });

        it('marks an unpicked type the session is waiting for as invalid, like any other', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [unpicked()],
                    missing_fields: ['checkout_session.customers.0.customer.type'],
                }),
            );
            const { source } = await loaded();

            expect(source.checkoutForm.getIsFieldRequired('type')).toBe(true);
            expect(source.checkoutForm.validation.value.type.$invalid).toBe(true);
        });

        it('asks for no shipping address until the buyer has picked a type', async () => {
            const shipped = unpicked();
            shipped.effective_display!.shipping_addresses = 'EDITABLE';
            mockGet.mockResolvedValue(portalUrl({ customers: [shipped] }));
            const { source } = await loaded();

            expect(source.customerForms!.value[0].shippingAddresses).toBeUndefined();
        });

        it('keeps a type the session does not let the customer pick', async () => {
            mockGet.mockResolvedValue(portalUrl({ customers: [unpicked('READ_ONLY')] }));
            const { source } = await loaded();

            source.checkoutForm.form.value.type = 'ORGANIZATION';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });
    });

    describe('several customers', () => {
        const individualCustomer: CheckoutSession['customers'][number] = {
            ...createSession().customers[0],
            customer: {
                reference: 'person-ref',
                type: 'INDIVIDUAL',
                email: 'jane@example.test',
                individual: {
                    name: { first_name: 'Jane', last_name: 'Doe' },
                    residential_address: { country: 'BE' },
                },
            },
        };
        const existingCustomer: CheckoutSession['customers'][number] = {
            customer_id: 'cus_1',
            effective_display: createSession().customers[0].effective_display,
        };
        const formsOf = (result: ReturnType<typeof useCheckoutSession>) =>
            result.source.customerForms?.value ?? [];

        it("follows each customer's own display when the session has a parent and its children", async () => {
            const parent = createSession().customers[0];
            const child = (reference: string) => ({
                ...individualCustomer,
                customer: { ...individualCustomer.customer!, reference },
                parent_customer: { reference: parent.customer!.reference },
                effective_display: {
                    ...individualCustomer.effective_display!,
                    address: 'EDITABLE' as const,
                },
            });
            const customers = [parent, child('child-1'), child('child-2')];
            mockGet.mockResolvedValue(portalUrl({ customers }));
            const result = await loaded();

            expect(formsOf(result).map(({ display }) => display)).toEqual(
                customers.map(({ effective_display }) => effective_display),
            );
            expect(formsOf(result).every(({ title }) => title)).toBe(true);
        });

        it('shows no form for a customer whose groups are all hidden', async () => {
            const hidden = {
                ...individualCustomer,
                effective_display: {
                    customer_type: 'HIDDEN' as const,
                    customer_details: 'HIDDEN' as const,
                    address: 'HIDDEN' as const,
                    tax_ids: 'HIDDEN' as const,
                    email: 'HIDDEN' as const,
                    custom_fields: 'HIDDEN' as const,
                    shipping_addresses: 'HIDDEN' as const,
                },
            };
            mockGet.mockResolvedValue(
                portalUrl({ customers: [createSession().customers[0], hidden] }),
            );
            const result = await loaded();

            expect(formsOf(result)).toHaveLength(1);
            expect(formsOf(result)[0].key).toBe('0');
            expect(formsOf(result)[0].title).toBeUndefined();
        });

        it('shows no form for an existing customer, which the session gives no display', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ customers: [createSession().customers[0], { customer_id: 'cus_1' }] }),
            );
            const result = await loaded();

            expect(formsOf(result).map(({ key }) => key)).toEqual(['0']);
        });

        it('shows no form for an existing customer whose display the API sends as null', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        createSession().customers[0],
                        { customer_id: 'cus_1', effective_display: null },
                    ],
                }),
            );
            const result = await loaded();

            expect(formsOf(result).map(({ key }) => key)).toEqual(['0']);
        });

        it('gives each customer a form of its own, in session order, named after the customer', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ customers: [createSession().customers[0], individualCustomer] }),
            );
            const result = await loaded();
            const [first, second] = formsOf(result);

            expect(formsOf(result)).toHaveLength(2);
            expect(first.form).toBe(result.source.checkoutForm);
            expect(first).toMatchObject({ title: 'Acme', isTypeLocked: true });
            expect(second).toMatchObject({ title: 'Jane Doe', isTypeLocked: true });
            expect(second.form.form.value).toMatchObject({
                type: 'INDIVIDUAL',
                email: 'jane@example.test',
                firstName: 'Jane',
                country: 'BE',
            });
        });

        it("names a single customer's form with the default title", async () => {
            const result = await loaded();

            expect(formsOf(result)[0].title).toBeUndefined();
        });

        it('does not guess the country of a customer without one, so nothing is patched', async () => {
            mockGetGeoLocation.mockResolvedValue({ ip: '127.0.0.1', country: 'DE' });
            mockGet.mockResolvedValue(
                portalUrl({ customers: [organizationCustomer({ legal_name: 'Acme' })] }),
            );
            const { source } = await loaded();
            await settleEdits();

            expect(mockGetGeoLocation).not.toHaveBeenCalled();
            expect(source.checkoutForm.form.value.country).toBeUndefined();
            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('patches nothing on load', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ customers: [createSession().customers[0], individualCustomer] }),
            );
            await loaded();
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('sends an edit of a later customer in its own position', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ customers: [createSession().customers[0], individualCustomer] }),
            );
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const result = await loaded();

            formsOf(result)[1].form.form.value.lastName = 'Smith';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                {},
                { customer: { individual: { name: { last_name: 'Smith' } } } },
            ]);
        });

        it('shows no form for a customer that already exists, and never sends it', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ customers: [existingCustomer, individualCustomer] }),
            );
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const result = await loaded();

            expect(formsOf(result).map(({ title }) => title)).toStrictEqual(['Jane Doe']);
            expect(result.source.checkoutForm.validation.value.$invalid).toBe(false);

            result.source.checkoutForm.form.value.email = 'finance@acme.test';
            formsOf(result)[0].form.form.value.email = 'jane@doe.test';
            await settleEdits();

            expect(mockUpdate.mock.calls[0][1].checkout_session.customers).toStrictEqual([
                {},
                { customer: { email: 'jane@doe.test' } },
            ]);
        });

        it('leaves a refused part of one customer out, and keeps sending the other customer', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ customers: [createSession().customers[0], individualCustomer] }),
            );
            mockUpdate.mockRejectedValueOnce(
                new ApiError({
                    statusCode: 400,
                    field: 'checkout_session.customers.1.customer.email',
                }),
            );
            const result = await loaded();

            formsOf(result)[1].form.form.value.email = 'jane@doe.test';
            await settleEdits();
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            result.source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledTimes(2);
            expect(mockUpdate.mock.calls[1][1].checkout_session.customers).toStrictEqual([
                { customer: { organization: { legal_name: 'Acme BV' } } },
            ]);
        });
    });

    describe('missing fields', () => {
        const missingCountry =
            'checkout_session.customers.0.customer.organization.registered_address.country';

        it('shows a field the session misses as needing input, before it is touched', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [organizationCustomer({ legal_name: 'Acme' })],
                    missing_fields: [
                        missingCountry,
                        'checkout_session.customers.0.customer.organization.registered_address.line1',
                    ],
                }),
            );
            const { source } = await loaded();
            const validation = source.checkoutForm.validation.value;

            expect(validation.country.$errors).not.toHaveLength(0);
            expect(validation.addressLine1.$errors).not.toHaveLength(0);
            expect(source.checkoutForm.getIsFieldRequired('addressLine1')).toBe(true);
            expect(validation.city.$dirty).toBe(false);
        });

        it('shows a missing registration number as needing input', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [organizationCustomer({ legal_name: 'Acme' })],
                    missing_fields: [
                        'checkout_session.customers.0.customer.organization.registration_number',
                    ],
                }),
            );
            const { source } = await loaded();

            expect(source.checkoutForm.getIsFieldRequired('companyRegistrationNumber')).toBe(true);
            expect(
                source.checkoutForm.validation.value.companyRegistrationNumber.$errors,
            ).not.toHaveLength(0);
        });

        it('does not mark a missing field before the session is read', async () => {
            mockGet.mockReturnValue(new Promise(() => {}));
            mockPreview.mockResolvedValue({
                checkout_session: { version: 1, missing_fields: [missingCountry] },
            });
            const { source } = setup();
            await flushPromises();

            expect(source.checkoutForm.validation.value.country.$dirty).toBe(false);
        });

        it('does not ask for a field the customer cannot edit', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            ...organizationCustomer({ legal_name: 'Acme' }, ''),
                            effective_display: {
                                ...createSession().customers[0].effective_display!,
                                address: 'READ_ONLY',
                                email: 'HIDDEN',
                            },
                        },
                    ],
                    missing_fields: [missingCountry],
                }),
            );
            const { source } = await loaded();

            expect(source.checkoutForm.validation.value.$invalid).toBe(false);
        });
    });

    describe('order summary per customer', () => {
        const location = (reference: string, legalName: string) =>
            organizationCustomer(
                { legal_name: legalName, registered_address: { country: 'NL' } },
                `${reference}@shop.test`,
            );
        const withReference = (customer: ReturnType<typeof location>, reference: string) => ({
            ...customer,
            customer: { ...customer.customer!, reference },
        });
        const subscriptionOf = (reference: string, customerReference: string) => ({
            ...createSession().pricing_plan_subscriptions[0],
            pricing_plan_subscription: {
                reference,
                name: `Name of ${reference}`,
                customer_reference: customerReference,
            },
        });
        const part = (id: string) => ({
            pricing_plan_schedule_id: 'pps_1',
            invoices: [{ id } as never, { id: `${id}_next` } as never],
        });
        const previewFor = (references: string[], parts: Record<string, string>) => ({
            ...previewOf(1),
            invoices: [
                { ...previewOf(1).invoices![0], pricing_plan_subscription_references: references },
            ],
            per_subscription: Object.entries(parts).map(([reference, id]) => ({
                pricing_plan_subscription_reference: reference,
                invoice_infos: [part(id)],
            })),
        });
        const session = {
            customers: [
                withReference(location('a', "Domino's Amsterdam"), 'amsterdam'),
                withReference(location('u', "Domino's Utrecht"), 'utrecht'),
            ],
            pricing_plan_subscriptions: [
                subscriptionOf('amsterdam-premium', 'amsterdam'),
                subscriptionOf('utrecht-pro', 'utrecht'),
                subscriptionOf('utrecht-extra', 'utrecht'),
            ],
        };

        it("lists each customer's first invoices under its name, its subscriptions together", async () => {
            mockGet.mockResolvedValue(portalUrl(session));
            mockPreview.mockResolvedValue(
                previewFor(['amsterdam-premium', 'utrecht-pro', 'utrecht-extra'], {
                    'amsterdam-premium': 'inv_a',
                    'utrecht-pro': 'inv_u1',
                    'utrecht-extra': 'inv_u2',
                }),
            );
            const { source } = await loaded();

            expect(
                source.invoiceSections!.value!.map(({ key, title, invoices, subscriptions }) => ({
                    key,
                    title,
                    ids: invoices.map(({ id }) => id),
                    names: subscriptions?.map(({ name }) => name),
                })),
            ).toEqual([
                {
                    key: 'amsterdam',
                    title: "Domino's Amsterdam",
                    ids: ['inv_a'],
                    names: ['Name of amsterdam-premium'],
                },
                {
                    key: 'utrecht',
                    title: "Domino's Utrecht",
                    ids: ['inv_u1', 'inv_u2'],
                    names: ['Name of utrecht-pro', 'Name of utrecht-extra'],
                },
            ]);
        });

        it('lists nothing per customer when a subscription of the invoice has no part of its own', async () => {
            mockGet.mockResolvedValue(portalUrl(session));
            mockPreview.mockResolvedValue(
                previewFor(['amsterdam-premium', 'utrecht-pro'], { 'amsterdam-premium': 'inv_a' }),
            );
            const { source } = await loaded();

            expect(source.invoiceSections!.value).toBeUndefined();
        });

        it('lists nothing per customer for an invoice of one customer', async () => {
            const { source } = await loaded();

            expect(source.invoiceSections!.value).toBeUndefined();
        });
    });

    describe('previewing', () => {
        it('flags a failed preview until a retry answers', async () => {
            mockPreview.mockRejectedValue(new Error('down'));
            const { source } = await loaded();
            expect(source.isInvoicePreviewFailed.value).toBe(true);

            mockPreview.mockResolvedValue(previewOf(1));
            await source.loadInvoicePreview();
            expect(source.isInvoicePreviewFailed.value).toBe(false);
            expect(source.invoicePreview.value).toMatchObject({ id: 'inv_1' });
        });

        it('warns once when the preview holds more than one invoice', async () => {
            const two = previewOf(1);
            two.invoices = [...two.invoices!, ...two.invoices!];
            mockPreview.mockResolvedValue(two);
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();
            mockPreview.mockResolvedValue({ ...two, checkout_session: { version: 2 } });

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(
                providerMockLogger.warn.mock.calls.filter(
                    ([code]) => code === 'CHECKOUT_SESSION_SEVERAL_INVOICES',
                ),
            ).toHaveLength(1);
            expect(source.invoicePreview.value).toMatchObject({ id: 'inv_1' });
        });

        it('stays pending until every preview asked for has answered', async () => {
            let answerSecond!: (preview: CheckoutSessionPreview) => void;
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            const { source } = await loaded();
            mockPreview.mockReturnValueOnce(
                new Promise((resolve) => {
                    answerSecond = resolve;
                }),
            );

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();
            expect(source.isInvoicePreviewPending.value).toBe(true);

            answerSecond(previewOf(2));
            await flushPromises();
            expect(source.isInvoicePreviewPending.value).toBe(false);
        });

        it('gives up on a preview that stays behind, and asks again when the price is settled', async () => {
            mockGet.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(1));
            const { source } = await loaded();
            await vi.advanceTimersByTimeAsync(1_000);

            // One alongside the read, then a few for the version read.
            expect(mockPreview).toHaveBeenCalledTimes(4);
            expect(source.isInvoicePreviewStale.value).toBe(true);

            mockPreview.mockResolvedValue(previewOf(2));
            await expect(source.settleInvoicePreview()).resolves.toBe('SETTLED');
            expect(source.isInvoicePreviewStale.value).toBe(false);
        });

        it('waits longer before each preview it asks again for a version behind', async () => {
            mockGet.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(1));
            await loaded();
            expect(mockPreview).toHaveBeenCalledTimes(2);

            await vi.advanceTimersByTimeAsync(PREVIEW_RETRY_DELAY_MS);
            expect(mockPreview).toHaveBeenCalledTimes(3);
            await vi.advanceTimersByTimeAsync(PREVIEW_RETRY_DELAY_MS * 2 - 1);
            expect(mockPreview).toHaveBeenCalledTimes(3);
            await vi.advanceTimersByTimeAsync(1);
            expect(mockPreview).toHaveBeenCalledTimes(4);
        });

        it('asks no preview again once the screen is gone', async () => {
            mockGet.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(1));
            const { wrapper } = mounted();
            await flushPromises();

            wrapper.unmount();
            await vi.advanceTimersByTimeAsync(10_000);

            expect(mockPreview).toHaveBeenCalledTimes(2);
        });
    });

    describe('whether it can be paid', () => {
        it('can once the preview is current and nothing is missing', async () => {
            const { source } = await loaded();

            expect(source.canPay?.value).toBe(true);
        });

        it('cannot while the session lists missing fields', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    missing_fields: [
                        'checkout_session.customers.0.customer.organization.registered_address.country',
                    ],
                }),
            );
            const { source, missingFields } = await loaded();

            expect(source.canPay?.value).toBe(false);
            expect(missingFields.value).toHaveLength(1);
        });

        it('cannot while the preview lists missing fields', async () => {
            mockPreview.mockResolvedValue({
                checkout_session: { version: 1, missing_fields: ['checkout_session.customers.0'] },
            });
            const { source } = await loaded();

            expect(source.canPay?.value).toBe(false);
        });
    });

    describe('paying', () => {
        const OPTIONS = [{ payment_acceptor: { id: 'paya_1' } }];
        const failure = (error: unknown) => ({ error });

        it('authorizes on the session at the version the price on screen was previewed at', async () => {
            mockPreview.mockResolvedValue(previewOf(3));
            mockGet.mockResolvedValue(portalUrl({ version: 3 }));
            const { source } = await loaded();

            expect(source.payment?.authorizationContext.value).toEqual({
                type: 'CHECKOUT_SESSION',
                checkout_session: { portal_url_id: PORTAL_URL_ID, version: 3 },
            });
        });

        it('offers no express payment, which would change the customer from the sheet', async () => {
            const { source } = await loaded();

            expect(source.payment?.updateInvoicePreviewOnBillingInformationChange).toBeUndefined();
            expect(source.saveFormStateForRedirect).toBeUndefined();
        });

        it('loads the payment methods of the session by its link alone once it is read', async () => {
            mockGetOptions.mockResolvedValue(OPTIONS);
            const { source } = await loaded();

            expect(mockGetOptions).toHaveBeenCalledTimes(1);
            expect(mockGetOptions).toHaveBeenCalledWith({ portalUrlId: PORTAL_URL_ID });
            expect(source.payment?.paymentMethodOptions.value).toEqual(OPTIONS);
        });

        const previewWithInvoiceCustomer = (customer: {
            customer_reference: string;
            customer_id?: string;
        }) => ({
            ...previewOf(1),
            invoices: [
                {
                    ...customer,
                    invoice: {
                        id: 'inv_1',
                        customer: { organization: { registered_address: { country: 'BE' } } },
                    } as never,
                    pricing_plan_subscription_references: ['sub-ref'],
                },
            ],
        });

        it('sets the payment methods up for the country the session holds for the paying customer', async () => {
            mockPreview.mockResolvedValue(
                previewWithInvoiceCustomer({ customer_reference: 'cust-ref' }),
            );
            const { source } = await loaded();

            expect(source.payment?.countryCode?.value).toBe('NL');
        });

        it('follows the payer the session names over the customer of the invoice', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    payment: { customer_reference: 'payer-ref' },
                    customers: [
                        createSession().customers[0],
                        organizationCustomer({
                            legal_name: 'Payer',
                            registered_address: { country: 'DE' },
                        }),
                    ].map((customer, index) =>
                        index === 1
                            ? {
                                  ...customer,
                                  customer: { ...customer.customer!, reference: 'payer-ref' },
                              }
                            : customer,
                    ),
                }),
            );
            mockPreview.mockResolvedValue(
                previewWithInvoiceCustomer({ customer_reference: 'cust-ref' }),
            );
            const { source } = await loaded();

            expect(source.payment?.countryCode?.value).toBe('DE');
        });

        it('follows the country typed into the form of the payer, not of the first customer', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    payment: { customer_reference: 'payer-ref' },
                    customers: [
                        createSession().customers[0],
                        {
                            ...organizationCustomer({ legal_name: 'Payer' }),
                            customer: {
                                reference: 'payer-ref',
                                type: 'ORGANIZATION',
                                organization: { legal_name: 'Payer' },
                            },
                        },
                    ],
                }),
            );
            const { source } = await loaded();
            expect(source.payment?.countryCode?.value).toBeUndefined();

            source.customerForms!.value[1].form.form.value.country = 'BE';

            expect(source.payment?.countryCode?.value).toBe('BE');
        });

        it('takes the country of the invoice customer for a customer that already exists', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    customers: [
                        {
                            ...createSession().customers[0],
                            customer: undefined,
                            customer_id: 'cust_1',
                        },
                    ],
                }),
            );
            mockPreview.mockResolvedValue(
                previewWithInvoiceCustomer({
                    customer_reference: 'existing',
                    customer_id: 'cust_1',
                }),
            );
            const { source } = await loaded();

            expect(source.payment?.countryCode?.value).toBe('BE');
        });

        it('shows no error while the session has no payment methods yet', async () => {
            const { source } = await loaded();

            expect(source.payment?.paymentMethodOptions.value).toEqual([]);
            expect(source.payment?.hasPaymentMethodOptionsError.value).toBe(false);
        });

        it('loads no payment methods for a session that is not open', async () => {
            mockGet.mockResolvedValue(portalUrl({ status: 'PROCESSING' }));
            await loaded();

            expect(mockGetOptions).not.toHaveBeenCalled();
        });

        const withTotal = (version: number, amount: string): CheckoutSessionPreview => ({
            ...previewOf(version),
            total: { ...previewOf(version).total!, amount_incl_tax: amount },
        });

        it('loads the payment methods again after a save only when the total, seller or payer country changed', async () => {
            mockUpdate
                .mockResolvedValueOnce(portalUrl({ version: 2 }))
                .mockResolvedValueOnce(portalUrl({ version: 3 }))
                .mockResolvedValueOnce(
                    portalUrl({
                        version: 4,
                        customers: [
                            organizationCustomer({
                                legal_name: 'Acme',
                                registered_address: { country: 'BE' },
                            }),
                        ],
                    }),
                );
            mockPreview
                .mockResolvedValueOnce(previewOf(1))
                .mockResolvedValueOnce(previewOf(2))
                .mockResolvedValueOnce(withTotal(3, '242.00'))
                .mockResolvedValue(withTotal(4, '242.00'));
            const { source } = await loaded();
            expect(mockGetOptions).toHaveBeenCalledTimes(1);

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();
            expect(mockGetOptions).toHaveBeenCalledTimes(1);

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();
            expect(mockGetOptions).toHaveBeenCalledTimes(2);

            source.checkoutForm.form.value.country = 'BE';
            await settleEdits();
            expect(mockUpdate).toHaveBeenCalledTimes(3);
            expect(mockGetOptions).toHaveBeenCalledTimes(3);
        });

        it('keeps the payment methods on screen when loading them again for a new total fails', async () => {
            mockGetOptions.mockResolvedValueOnce(OPTIONS).mockRejectedValue(new Error('offline'));
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview
                .mockResolvedValueOnce(previewOf(1))
                .mockResolvedValue(withTotal(2, '242.00'));
            const { source } = await loaded();

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockGetOptions).toHaveBeenCalledTimes(2);
            expect(source.payment?.paymentMethodOptions.value).toEqual(OPTIONS);
            expect(source.payment?.hasPaymentMethodOptionsError.value).toBe(false);
        });

        it('keeps the payment methods on screen when an earlier load for another payer answers last', async () => {
            let answerFirstLoad: (options: typeof OPTIONS) => void = () => undefined;
            mockGetOptions
                .mockReturnValueOnce(new Promise((resolve) => (answerFirstLoad = resolve)))
                .mockResolvedValueOnce(OPTIONS)
                .mockRejectedValue(new Error('offline'));
            const inBelgium = (version: number) =>
                portalUrl({
                    version,
                    customers: [
                        organizationCustomer({
                            legal_name: 'Acme',
                            registered_address: { country: 'BE' },
                        }),
                    ],
                });
            mockUpdate.mockResolvedValueOnce(inBelgium(2)).mockResolvedValue(inBelgium(3));
            mockPreview
                .mockResolvedValueOnce(previewOf(1))
                .mockResolvedValueOnce(previewOf(2))
                .mockResolvedValue(withTotal(3, '242.00'));
            const { source } = await loaded();

            source.checkoutForm.form.value.country = 'BE';
            await settleEdits();
            answerFirstLoad(OPTIONS);
            await flushPromises();

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(mockGetOptions).toHaveBeenCalledTimes(3);
            expect(source.payment?.hasPaymentMethodOptionsError.value).toBe(false);
        });

        it('shows the payment methods as failed when loading them again after a refused acceptor fails', async () => {
            mockGetOptions.mockResolvedValueOnce(OPTIONS).mockRejectedValue(new Error('offline'));
            const { source } = await loaded();

            source.payment?.recoverPaymentFailure?.(
                failure(new ApiError({ statusCode: 400, field: 'payment_acceptor_id' })),
            );
            await flushPromises();

            expect(source.payment?.hasPaymentMethodOptionsError.value).toBe(true);
        });

        it('goes to the success URL once the paid session reads as completed', async () => {
            const { source, endState } = await loaded();
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            source.payment?.awaitCompletion?.();
            await flushPromises();

            expect(endState.value).toBe('COMPLETED');
            expect(mockRedirect).toHaveBeenCalledWith('https://shop.test/done?session=purl_1');
        });

        it('tells the host the payment succeeded once the paid session completes, then redirects', async () => {
            const { source } = await loaded();
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            source.payment?.awaitCompletion?.();
            await flushPromises();

            expect(mockDispatch).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith('solvimon-payment-succeeded', {
                componentName: 'solvimon-checkout-session',
            });
            expect(mockDispatch.mock.invocationCallOrder[0]).toBeLessThan(
                mockRedirect.mock.invocationCallOrder[0],
            );
        });

        it('keeps the customer on the completed screen when the host cancels the payment event', async () => {
            mockDispatch.mockReturnValue(false);
            const { source, endState, isRedirecting } = await loaded();
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            source.payment?.awaitCompletion?.();
            await flushPromises();

            expect(endState.value).toBe('COMPLETED');
            expect(isRedirecting.value).toBe(false);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('does not tell the host of a payment for a session it did not see paid', async () => {
            const { source } = await loaded();
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            source.payment?.recoverPaymentFailure?.(
                failure(new ApiError({ statusCode: 400, field: 'checkout_session.status' })),
            );
            await flushPromises();

            expect(mockRedirect).toHaveBeenCalled();
            // Completed, but by nothing that happened here: a host acting on a payment is not told.
            expect(mockDispatch).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith('solvimon-checkout-session-completed', {
                componentName: 'solvimon-checkout-session',
            });
        });

        it('tells the host of the payment when a gateway return reads as completed already', async () => {
            // Back from the gateway, and the PSP settled the session before this read. The payment
            // was still made here, so the host hears that rather than an already-complete session.
            window.history.replaceState(
                null,
                '',
                '/?payment_acceptor_id=paya_1&redirect_status=succeeded',
            );
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));
            await loaded();

            expect(mockDispatch).toHaveBeenCalledWith('solvimon-payment-succeeded', {
                componentName: 'solvimon-checkout-session',
            });
            expect(mockDispatch).not.toHaveBeenCalledWith(
                'solvimon-checkout-session-completed',
                expect.anything(),
            );
        });

        it('tells the host before redirecting a session that was already complete when read', async () => {
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));
            await loaded();

            expect(mockDispatch).toHaveBeenCalledWith('solvimon-checkout-session-completed', {
                componentName: 'solvimon-checkout-session',
            });
            expect(mockDispatch).not.toHaveBeenCalledWith(
                'solvimon-payment-succeeded',
                expect.anything(),
            );
            expect(mockDispatch.mock.invocationCallOrder[0]).toBeLessThan(
                mockRedirect.mock.invocationCallOrder[0],
            );
        });

        it('keeps the customer here when the host cancels an already-complete session', async () => {
            mockDispatch.mockReturnValue(false);
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));
            const { endState, isRedirecting } = await loaded();

            // The path that had no cancelable event at all: the first read seeing it complete.
            expect(endState.value).toBe('COMPLETED');
            expect(isRedirecting.value).toBe(false);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('keeps the customer here when the host cancels a save that answers completed', async () => {
            mockDispatch.mockReturnValue(false);
            const { source, isRedirecting } = await loaded();
            mockUpdate.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(isRedirecting.value).toBe(false);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('reads the paid session again, waiting longer each time, until it fails', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset();
            mockGet
                .mockResolvedValueOnce(portalUrl())
                .mockResolvedValueOnce(portalUrl({ status: 'PROCESSING' }))
                .mockResolvedValueOnce(portalUrl({ status: 'FAILED' }, 'CLOSED'));

            source.payment?.awaitCompletion?.();
            await flushPromises();
            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(endState.value).toBeUndefined();

            await vi.advanceTimersByTimeAsync(1_000);
            expect(mockGet).toHaveBeenCalledTimes(2);
            expect(endState.value).toBe('PROCESSING');

            await vi.advanceTimersByTimeAsync(1_999);
            expect(mockGet).toHaveBeenCalledTimes(2);
            await vi.advanceTimersByTimeAsync(1);
            expect(mockGet).toHaveBeenCalledTimes(3);
            expect(endState.value).toBe('FAILED');

            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS);
            expect(mockGet).toHaveBeenCalledTimes(3);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('shows the payment as processing when the session is not done within the wait', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset().mockResolvedValue(portalUrl());

            source.payment?.awaitCompletion?.();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS - 1);
            expect(endState.value).toBeUndefined();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS);

            expect(endState.value).toBe('PROCESSING');
            expect(mockGet.mock.calls.length).toBeLessThanOrEqual(10);
            const reads = mockGet.mock.calls.length;
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS);
            expect(mockGet).toHaveBeenCalledTimes(reads);
        });

        it('stops reading a paid session once its link is closed, while the session is still open', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset().mockResolvedValue(portalUrl({}, 'CLOSED'));

            source.payment?.awaitCompletion?.();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS * 2);

            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(endState.value).toBe('CLOSED');
        });

        it('keeps waiting through a read that fails', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset();
            mockGet
                .mockRejectedValueOnce(new Error('offline'))
                .mockResolvedValueOnce(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            source.payment?.awaitCompletion?.();
            await vi.advanceTimersByTimeAsync(1_000);

            expect(endState.value).toBe('COMPLETED');
        });

        it('stops reading the session once the screen is gone', async () => {
            const { result, wrapper } = mounted();
            await flushPromises();
            mockGet.mockReset().mockResolvedValue(portalUrl());

            result.source.payment?.awaitCompletion?.();
            await flushPromises();
            wrapper.unmount();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS * 2);

            expect(mockGet).toHaveBeenCalledTimes(1);
        });

        it('follows a session that is already being paid when the screen opens, such as after a redirect', async () => {
            mockGet.mockReset();
            mockGet
                .mockResolvedValueOnce(portalUrl({ status: 'PROCESSING' }))
                .mockResolvedValueOnce(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));
            const { endState } = await loaded();
            expect(endState.value).toBe('PROCESSING');
            expect(mockGet).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(1_000);

            expect(mockGet).toHaveBeenCalledTimes(2);
            expect(endState.value).toBe('COMPLETED');
            expect(mockRedirect).toHaveBeenCalled();
        });

        const statusRefusal = () =>
            new ApiError({ statusCode: 400, field: 'checkout_session.status' });

        it('leaves a payment refused on the session status to be tried again, and goes on once the session completes', async () => {
            const { source } = await loaded();
            mockGet.mockReset().mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));

            const recovery = source.payment?.recoverPaymentFailure?.(failure(statusRefusal()));
            await flushPromises();

            expect(recovery).toBeUndefined();
            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(mockRedirect).toHaveBeenCalled();
        });

        it('shows a session that left OPEN after a payment refused on its status', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset().mockResolvedValue(portalUrl({ status: 'PROCESSING' }));

            source.payment?.recoverPaymentFailure?.({ apiError: statusRefusal() });
            await flushPromises();

            expect(endState.value).toBe('PROCESSING');
        });

        it('does not show a payment as processing when one refused on its status leaves the session open', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset().mockResolvedValue(portalUrl());

            source.payment?.recoverPaymentFailure?.(failure(statusRefusal()));
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS * 2);

            expect(endState.value).toBeUndefined();
            expect(mockGet.mock.calls.length).toBeLessThanOrEqual(10);
        });

        it('waits the full time on a payment that goes through while the session is followed', async () => {
            const { source, endState } = await loaded();
            mockGet.mockReset().mockResolvedValue(portalUrl());

            source.payment?.recoverPaymentFailure?.(failure(statusRefusal()));
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS - 5_000);
            source.payment?.awaitCompletion?.();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS - 1_000);
            expect(endState.value).toBeUndefined();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS);

            expect(endState.value).toBe('PROCESSING');
        });

        it('reads the session and prices it again when it still misses fields, without waiting on it', async () => {
            const { source, missingFields } = await loaded();
            const missing =
                'checkout_session.customers.0.customer.organization.registered_address.country';
            mockGet.mockReset().mockResolvedValue(portalUrl({ missing_fields: [missing] }));
            mockPreview.mockClear();

            const recovery = source.payment?.recoverPaymentFailure?.(
                failure(new ApiError({ statusCode: 409 })),
            );
            await flushPromises();
            await vi.advanceTimersByTimeAsync(COMPLETION_POLL_LIMIT_MS);

            expect(recovery).toBeUndefined();
            expect(mockGet).toHaveBeenCalledTimes(1);
            expect(mockPreview).toHaveBeenCalledTimes(1);
            expect(missingFields.value).toEqual([missing]);
            expect(source.canPay?.value).toBe(false);
        });

        it('takes what changed elsewhere into the forms when it reads the session again, and sends only what the customer typed', async () => {
            const { source } = await loaded();
            const changedElsewhere = (legalName: string) => [
                organizationCustomer(
                    { legal_name: legalName, registered_address: { country: 'NL' } },
                    'merchant@acme.test',
                ),
            ];
            mockGet
                .mockReset()
                .mockResolvedValue(portalUrl({ version: 2, customers: changedElsewhere('Acme') }));
            mockUpdate.mockResolvedValue(
                portalUrl({ version: 3, customers: changedElsewhere('Acme BV') }),
            );

            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            source.payment?.recoverPaymentFailure?.(failure(new ApiError({ statusCode: 409 })));
            await flushPromises();
            await settleEdits();

            expect(source.checkoutForm.form.value.email).toBe('merchant@acme.test');
            expect(mockUpdate).toHaveBeenCalledTimes(1);
            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 2,
                    customers: [{ customer: { organization: { legal_name: 'Acme BV' } } }],
                },
            });
        });

        // Named with or without the request's `context`, as the API names the session's status.
        it.each(['context.checkout_session.version', 'checkout_session.version'])(
            'prices the order again when it was paid at a version the session moved on from (%s)',
            async (field) => {
                const { source } = await loaded();
                mockPreview.mockClear().mockResolvedValue(previewOf(2));

                const recovery = source.payment?.recoverPaymentFailure?.(
                    failure(new ApiError({ statusCode: 400, field })),
                );
                await flushPromises();

                expect(recovery).toBe('PRICE_CHANGED');
                expect(mockPreview).toHaveBeenCalledTimes(1);
                expect(mockGet).toHaveBeenCalledTimes(1);
                expect(source.payment?.authorizationContext.value).toMatchObject({
                    checkout_session: { version: 2 },
                });
            },
        );

        it('loads the payment methods again when the API refuses the payment acceptor', async () => {
            const { source } = await loaded();
            mockGetOptions.mockClear();

            const recovery = source.payment?.recoverPaymentFailure?.(
                failure(new ApiError({ statusCode: 400, field: 'payment_acceptor_id' })),
            );
            await flushPromises();

            expect(recovery).toBeUndefined();
            expect(mockGetOptions).toHaveBeenCalledTimes(1);
        });

        it('leaves any other failure to the screen', async () => {
            const { source } = await loaded();
            mockGetOptions.mockClear();
            mockPreview.mockClear();

            const recover = source.payment!.recoverPaymentFailure!;
            expect(recover(failure(new ApiError({ statusCode: 400, field: 'amount' })))).toBe(
                undefined,
            );
            expect(
                recover(failure(new ApiError({ statusCode: 400, field: 'expected_version' }))),
            ).toBeUndefined();
            expect(recover(failure(new Error('declined')))).toBeUndefined();
            expect(recover(undefined)).toBeUndefined();
            await flushPromises();

            expect(mockGetOptions).not.toHaveBeenCalled();
            expect(mockPreview).not.toHaveBeenCalled();
        });
    });

    describe('promotion code', () => {
        it('applies a code to the first schedule of the subscription that takes one, at once', async () => {
            mockUpdate.mockResolvedValue(
                portalUrl({
                    version: 2,
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            pricing_plan_schedule_customizations: [
                                { pricing_plan_schedule_id: 'pps_1', promotion_codes: ['SPRING'] },
                            ],
                        },
                    ],
                }),
            );
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();

            await source.promotionCode.apply(' SPRING ');

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    pricing_plan_subscriptions: [
                        {
                            pricing_plan_schedule_customizations: [
                                { pricing_plan_schedule_id: 'pps_1', promotion_codes: ['SPRING'] },
                            ],
                        },
                    ],
                },
            });
            expect(source.promotionCode.code.value).toBe('SPRING');
            expect(source.promotionCode.errorMessage.value).toBeNull();
        });

        it('shows the code as the session stores it, and does not send it again with a later edit', async () => {
            const stored = (version: number) =>
                portalUrl({
                    version,
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            pricing_plan_schedule_customizations: [
                                { pricing_plan_schedule_id: 'pps_1', promotion_codes: ['SAVE10'] },
                            ],
                        },
                    ],
                });
            mockUpdate.mockResolvedValueOnce(stored(2)).mockResolvedValueOnce(stored(3));
            mockPreview.mockResolvedValue(previewOf(3));
            const { source } = await loaded();

            await source.promotionCode.apply('save10');
            source.checkoutForm.form.value.companyLegalName = 'Acme BV';
            await settleEdits();

            expect(source.promotionCode.code.value).toBe('SAVE10');
            expect(mockUpdate).toHaveBeenCalledTimes(2);
            expect(mockUpdate.mock.calls[1][1]).toStrictEqual({
                checkout_session: {
                    expected_version: 2,
                    customers: [{ customer: { organization: { legal_name: 'Acme BV' } } }],
                },
            });
        });

        it('shows an inline error for a code the API turned down, and drops it', async () => {
            mockUpdate.mockRejectedValue(
                new ApiError({
                    statusCode: 400,
                    field: 'checkout_session.pricing_plan_subscriptions.0.pricing_plan_schedule_customizations.0.promotion_codes',
                }),
            );
            const { source } = await loaded();

            await source.promotionCode.apply('NOPE');
            await flushPromises();

            expect(source.promotionCode.errorMessage.value).toBe(
                'This promotion code is not valid.',
            );
            expect(source.promotionCode.code.value).toBeNull();
            expect(source.promotionCode.isPending.value).toBe(false);
            expect(mockUpdate).toHaveBeenCalledTimes(1);
        });

        it('removes the code with null', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            pricing_plan_schedule_customizations: [
                                { pricing_plan_schedule_id: 'pps_1', promotion_codes: ['SPRING'] },
                            ],
                        },
                    ],
                }),
            );
            mockUpdate.mockResolvedValue(portalUrl({ version: 2 }));
            mockPreview.mockResolvedValue(previewOf(2));
            const { source } = await loaded();
            expect(source.promotionCode.code.value).toBe('SPRING');

            await source.promotionCode.remove();

            expect(
                mockUpdate.mock.calls[0][1].checkout_session.pricing_plan_subscriptions,
            ).toStrictEqual([
                {
                    pricing_plan_schedule_customizations: [
                        { pricing_plan_schedule_id: 'pps_1', promotion_codes: null },
                    ],
                },
            ]);
            expect(source.promotionCode.code.value).toBeNull();
        });

        it('is not offered when no subscription takes a code', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    pricing_plan_subscriptions: [
                        {
                            ...createSession().pricing_plan_subscriptions[0],
                            options: { allow_promotion_codes: 'NONE' },
                        },
                    ],
                }),
            );
            const { source } = await loaded();

            expect(source.promotionCode.isAllowed?.value).toBe(false);
        });
    });

    describe('several subscriptions', () => {
        const second: CheckoutSession['pricing_plan_subscriptions'][number] = {
            template_pricing_plan_subscription_id: 'ppsu_second',
            pricing_plan_subscription: { reference: 'second-ref', customer_reference: 'cust-ref' },
            name: 'Hardware',
            pricing_plan_schedule_infos: [scheduleInfo('pps_2')],
            options: {
                edit_units: [
                    {
                        pricing_item_config_id: 'pic_units',
                        min: { number: '0.5' },
                        max: { number: '4' },
                    },
                ],
                allow_promotion_codes: 'SINGLE',
            },
            starting_values: [
                {
                    pricing_plan_schedule_id: 'pps_2',
                    seats_values: [{ pricing_item_config_id: 'pic_fixed', number: '7' }],
                    units: [{ pricing_item_config_id: 'pic_units', number: '1.5' }],
                },
            ],
        };
        const twoSubscriptions = (
            subscriptions = [createSession().pricing_plan_subscriptions[0], second],
            overrides: Partial<CheckoutSession> = {},
        ) => portalUrl({ pricing_plan_subscriptions: subscriptions, ...overrides });

        beforeEach(() => {
            mockGet.mockResolvedValue(twoSubscriptions());
        });

        it('names a subscription as the session does, else by a fallback', async () => {
            mockGet.mockResolvedValue(
                twoSubscriptions([
                    createSession().pricing_plan_subscriptions[0],
                    {
                        ...second,
                        name: undefined,
                        pricing_plan_subscription: {
                            ...second.pricing_plan_subscription,
                            name: 'Office hardware',
                        },
                    },
                ]),
            );
            const { source } = await loaded();
            const [first, other] = source.planCustomizations!.value;

            expect(first.title).toBe('Subscription');
            expect(other.title).toBe('Office hardware');
            expect(other.subscription.name).toBe('Office hardware');
        });

        it('charges each subscription on its own schedule, with every pricing its version holds', async () => {
            const { source } = await loaded();

            expect(source.chargedSchedules?.value).toStrictEqual([
                {
                    scheduleInfo: scheduleInfo('pps_1'),
                    billingPeriod: { type: 'MONTH', value: 1 },
                },
                { scheduleInfo: scheduleInfo('pps_2'), billingPeriod: undefined },
            ]);
        });

        it('charges subscriptions on one schedule apart when the session made their versions differ', async () => {
            const onFirstSchedule = (version: string) => ({
                ...second,
                starting_values: [{ pricing_plan_schedule_id: 'pps_1' }],
                pricing_plan_schedule_infos: [
                    { ...scheduleInfo('pps_1'), pricing_plan_version: { id: version } },
                ] as PricingPlanScheduleInfoExpanded[],
            });
            mockGet.mockResolvedValue(
                twoSubscriptions([onFirstSchedule('ppve_a'), onFirstSchedule('ppve_b')]),
            );
            const { source } = await loaded();

            expect(source.chargedSchedules?.value).toHaveLength(2);

            mockGet.mockResolvedValue(
                twoSubscriptions([onFirstSchedule('ppve_a'), onFirstSchedule('ppve_a')]),
            );
            const alike = await loaded();

            expect(alike.source.chargedSchedules?.value).toHaveLength(1);
        });

        it('gives each subscription a section of its own, named after its plan', async () => {
            const { source } = await loaded();
            const [first, other] = source.planCustomizations!.value;

            expect(first).toMatchObject({
                key: '0',
                subscription: { id: 'ppsu_template' },
                title: 'Subscription',
            });
            expect(other).toMatchObject({
                key: '1',
                subscription: { id: 'ppsu_second', name: 'Hardware' },
                title: 'Hardware',
            });
        });

        it('offers only the listed configs, at their starting value, and leaves a fixed one out', async () => {
            const { source } = await loaded();
            const other = sectionOf(source, 1);

            expect(other.seatsValues.value).toStrictEqual([]);
            expect(other.unitsValues.value).toStrictEqual([
                { pricing_item_config_id: 'pic_units', number: '1.5' },
            ]);
            expect(other.editableConfigIds).toStrictEqual(['pic_units']);
            expect(other.minimums.unitsValues).toStrictEqual([
                { pricing_item_config_id: 'pic_units', number: '0.5' },
            ]);
            expect(other.maximums.unitsValues).toStrictEqual([
                { pricing_item_config_id: 'pic_units', number: '4' },
            ]);
        });

        it('starts a listed config the session has no value for at its minimum', async () => {
            mockGet.mockResolvedValue(
                twoSubscriptions([
                    createSession().pricing_plan_subscriptions[0],
                    { ...second, starting_values: [{ pricing_plan_schedule_id: 'pps_2' }] },
                ]),
            );
            const { source } = await loaded();
            await settleEdits();

            expect(sectionOf(source, 1).unitsValues.value).toStrictEqual([
                { pricing_item_config_id: 'pic_units', number: '0.5' },
            ]);
            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('sends a config the session has no value for once the customer changes it', async () => {
            mockGet.mockResolvedValue(
                twoSubscriptions([
                    createSession().pricing_plan_subscriptions[0],
                    { ...second, starting_values: [{ pricing_plan_schedule_id: 'pps_2' }] },
                ]),
            );
            mockUpdate.mockResolvedValue(twoSubscriptions(undefined, { version: 2 }));
            const { source } = await loaded();

            sectionOf(source, 1).unitsValues.value = [
                { pricing_item_config_id: 'pic_units', number: '1' },
            ];
            await settleEdits();

            expect(
                mockUpdate.mock.calls[0][1].checkout_session.pricing_plan_subscriptions[1],
            ).toStrictEqual({
                pricing_plan_schedule_customizations: [
                    {
                        pricing_plan_schedule_id: 'pps_2',
                        units: [{ pricing_item_config_id: 'pic_units', number: '1' }],
                    },
                ],
            });
        });

        it('sends a fractional unit count of a later subscription in its own position, on its schedule', async () => {
            mockUpdate.mockResolvedValue(twoSubscriptions(undefined, { version: 2 }));
            const { source } = await loaded();

            sectionOf(source, 1).unitsValues.value = [
                { pricing_item_config_id: 'pic_units', number: '2.5' },
            ];
            await settleEdits();

            expect(
                mockUpdate.mock.calls[0][1].checkout_session.pricing_plan_subscriptions,
            ).toStrictEqual([
                {},
                {
                    pricing_plan_schedule_customizations: [
                        {
                            pricing_plan_schedule_id: 'pps_2',
                            units: [{ pricing_item_config_id: 'pic_units', number: '2.5' }],
                        },
                    ],
                },
            ]);
        });

        it.each([
            ['a unit count above its maximum', 'unitsValues', 'pic_units', '4.5'],
            ['a unit count below its minimum', 'unitsValues', 'pic_units', '0.25'],
            [
                'a config the session does not let the customer change',
                'seatsValues',
                'pic_fixed',
                '8',
            ],
        ] as const)('does not send %s', async (_, key, id, number) => {
            const { source } = await loaded();

            sectionOf(source, 1)[key].value = [{ pricing_item_config_id: id, number }];
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('patches nothing and previews once on load', async () => {
            await loaded();
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
            expect(mockPreview).toHaveBeenCalledTimes(1);
        });

        describe('promotion codes', () => {
            const withCode = (index: number, code: string, version = 2) => {
                const subscriptions = [createSession().pricing_plan_subscriptions[0], second];
                subscriptions[index] = {
                    ...subscriptions[index],
                    pricing_plan_schedule_customizations: [
                        {
                            pricing_plan_schedule_id: index === 0 ? 'pps_1' : 'pps_2',
                            promotion_codes: [code],
                        },
                    ],
                };
                return twoSubscriptions(subscriptions, { version });
            };
            const refusedOn = (index: number) =>
                new ApiError({
                    statusCode: 400,
                    field: `checkout_session.pricing_plan_subscriptions.${index}.pricing_plan_schedule_customizations.0.promotion_codes`,
                });

            it('offers a code per subscription that takes one, instead of one for the order', async () => {
                const { source } = await loaded();

                expect(source.promotionCode.isAllowed?.value).toBe(false);
                expect(sectionOf(source, 0).promotionCode?.isAllowed?.value).toBe(true);
                expect(sectionOf(source, 1).promotionCode?.isAllowed?.value).toBe(true);
            });

            it('keeps the single code of the order when only one subscription takes one', async () => {
                mockGet.mockResolvedValue(
                    twoSubscriptions([
                        createSession().pricing_plan_subscriptions[0],
                        {
                            ...second,
                            options: { ...second.options, allow_promotion_codes: 'NONE' },
                        },
                    ]),
                );
                const { source } = await loaded();

                expect(source.promotionCode.isAllowed?.value).toBe(true);
                expect(sectionOf(source, 0).promotionCode).toBeUndefined();
                expect(sectionOf(source, 1).promotionCode).toBeUndefined();
            });

            it('applies a code to the first schedule of its own subscription', async () => {
                mockUpdate.mockResolvedValue(withCode(1, 'SPRING'));
                mockPreview.mockResolvedValue(previewOf(2));
                const { source } = await loaded();

                await sectionOf(source, 1).promotionCode!.apply('SPRING');

                expect(
                    mockUpdate.mock.calls[0][1].checkout_session.pricing_plan_subscriptions,
                ).toStrictEqual([
                    {},
                    {
                        pricing_plan_schedule_customizations: [
                            { pricing_plan_schedule_id: 'pps_2', promotion_codes: ['SPRING'] },
                        ],
                    },
                ]);
                expect(sectionOf(source, 1).promotionCode!.code.value).toBe('SPRING');
                expect(sectionOf(source, 0).promotionCode!.code.value).toBeNull();
            });

            it('shows a refused code inline on the subscription the error names', async () => {
                mockUpdate.mockRejectedValue(refusedOn(1));
                const { source } = await loaded();

                await sectionOf(source, 1).promotionCode!.apply('NOPE');
                await flushPromises();

                expect(sectionOf(source, 1).promotionCode!.errorMessage.value).toBe(
                    'This promotion code is not valid.',
                );
                expect(sectionOf(source, 0).promotionCode!.errorMessage.value).toBeNull();
                expect(mockUpdate).toHaveBeenCalledTimes(1);
            });

            it("applies one subscription's code after the other's was refused in the same save", async () => {
                mockUpdate
                    .mockRejectedValueOnce(refusedOn(1))
                    .mockResolvedValueOnce(withCode(0, 'SPRING'));
                mockPreview.mockResolvedValue(previewOf(2));
                const { source } = await loaded();

                const applied = sectionOf(source, 0).promotionCode!.apply('SPRING');
                const refused = sectionOf(source, 1).promotionCode!.apply('NOPE');
                await Promise.all([applied, refused]);
                await flushPromises();

                expect(mockUpdate).toHaveBeenCalledTimes(2);
                expect(
                    mockUpdate.mock.calls[1][1].checkout_session.pricing_plan_subscriptions,
                ).toStrictEqual([
                    {
                        pricing_plan_schedule_customizations: [
                            { pricing_plan_schedule_id: 'pps_1', promotion_codes: ['SPRING'] },
                        ],
                    },
                ]);
                expect(sectionOf(source, 0).promotionCode!.code.value).toBe('SPRING');
                expect(sectionOf(source, 0).promotionCode!.errorMessage.value).toBeNull();
                expect(sectionOf(source, 1).promotionCode!.errorMessage.value).toBe(
                    'This promotion code is not valid.',
                );
            });
        });
    });

    describe('cancel link', () => {
        it.each([
            ['a script URL', 'javascript:alert(1)'],
            ['a relative URL', '/cancel'],
            ['a data URL', 'data:text/html,<p>hi</p>'],
            ['a protocol-relative URL', '//evil.test/cancel'],
        ])('leaves out %s', async (_, cancelUrl) => {
            mockGet.mockResolvedValue(portalUrl({ cancel_url: cancelUrl }));
            const { source } = await loaded();

            expect(source.cancelUrl?.value).toBeUndefined();
        });

        it('encodes the portal URL id it puts in place of the placeholder', async () => {
            mockGet.mockResolvedValue({
                ...portalUrl({ cancel_url: 'https://shop.test/c?id={CHECKOUT_SESSION_ID}' }),
            });
            const { source } = await loaded();

            expect(source.cancelUrl?.value).toBe('https://shop.test/c?id=purl_1');
        });

        it('encodes an id that needs it, at every placeholder', async () => {
            mockGet.mockResolvedValue(
                portalUrl({
                    cancel_url:
                        'https://shop.test/c/{CHECKOUT_SESSION_ID}?again={CHECKOUT_SESSION_ID}',
                    success_url: 'https://shop.test/done/{CHECKOUT_SESSION_ID}',
                }),
            );
            const { source } = await loaded('a b/c');

            expect(source.cancelUrl?.value).toBe('https://shop.test/c/a%20b%2Fc?again=a%20b%2Fc');
            expect(source.successUrl.value).toBe('https://shop.test/done/a%20b%2Fc');
        });
    });

    describe('a session that cannot be read', () => {
        it('says the session could not be loaded on a server error', async () => {
            mockGet.mockRejectedValue(new ApiError({ statusCode: 503 }));
            const { loadFailure, endState } = await loaded();

            expect(loadFailure.value).toStrictEqual({});
            expect(endState.value).toBeUndefined();
        });

        it('says how the link ended on a 410', async () => {
            mockGet.mockRejectedValue(
                new ApiError({
                    statusCode: 410,
                    errorCode: 'CHECKOUT_SESSION_CLOSED',
                    checkoutSessionStatus: 'FAILED',
                }),
            );
            const { loadFailure } = await loaded();

            expect(loadFailure.value).toStrictEqual({ reason: 'closed', status: 'FAILED' });
        });

        it('reports only the ended link, not the preview read alongside it', async () => {
            const ended = new ApiError({ statusCode: 410, errorCode: 'PORTAL_URL_REVOKED' });
            mockGet.mockRejectedValue(ended);
            mockPreview.mockRejectedValue(ended);
            await loaded();

            expect(providerMockLogger.error.mock.calls.map(([code]) => code)).toEqual([
                'CHECKOUT_SESSION_LOAD_FAILED',
            ]);
        });

        it('reports a preview that fails beside a session read fine', async () => {
            mockPreview.mockRejectedValue(new ApiError({ statusCode: 503 }));
            const { source } = await loaded();

            expect(providerMockLogger.error).toHaveBeenCalledWith(
                'INVOICE_PREVIEW_FAILED',
                expect.any(String),
                {},
                expect.any(ApiError),
            );
            expect(source.isInvoicePreviewFailed?.value).toBe(true);
        });

        it('has no failure while the session loads fine', async () => {
            const { loadFailure } = await loaded();

            expect(loadFailure.value).toBeUndefined();
        });
    });

    describe('a session that has ended', () => {
        it('goes to the success URL of a completed session, with its id in place', async () => {
            mockGet.mockResolvedValue(portalUrl({ status: 'COMPLETED' }, 'CLOSED'));
            const { endState, isRedirecting } = await loaded();

            expect(endState.value).toBe('COMPLETED');
            expect(isRedirecting.value).toBe(true);
            expect(mockRedirect).toHaveBeenCalledWith('https://shop.test/done?session=purl_1');
        });

        it('does not go to a success URL that is not a web address', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ status: 'COMPLETED', success_url: 'javascript:alert(1)' }, 'CLOSED'),
            );
            const { endState, isRedirecting } = await loaded();

            expect(endState.value).toBe('COMPLETED');
            expect(isRedirecting.value).toBe(false);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('ends, and goes to the success URL, when a save returns a completed session', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ status: 'COMPLETED', version: 2 }, 'CLOSED'));
            const { source, endState } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(endState.value).toBe('COMPLETED');
            expect(mockRedirect).toHaveBeenCalledWith('https://shop.test/done?session=purl_1');
        });

        it('ends when a save returns a session that is no longer open', async () => {
            mockUpdate.mockResolvedValue(portalUrl({ status: 'PROCESSING', version: 2 }));
            const { source, endState } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();

            expect(endState.value).toBe('PROCESSING');
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('shows a completed session without a success URL as completed', async () => {
            mockGet.mockResolvedValue(
                portalUrl({ status: 'COMPLETED', success_url: undefined }, 'CLOSED'),
            );
            const { endState, isRedirecting } = await loaded();

            expect(endState.value).toBe('COMPLETED');
            expect(isRedirecting.value).toBe(false);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it.each([
            ['FAILED', portalUrl({ status: 'FAILED' }, 'CLOSED')],
            ['PROCESSING', portalUrl({ status: 'PROCESSING' })],
            ['CLOSED', portalUrl({}, 'CLOSED')],
        ])('ends as %s without redirecting', async (state, response) => {
            mockGet.mockResolvedValue(response);
            const { endState } = await loaded();

            expect(endState.value).toBe(state);
            expect(mockRedirect).not.toHaveBeenCalled();
        });

        it('loads no plan, patches nothing and previews no more than once', async () => {
            mockGet.mockResolvedValue(portalUrl({ status: 'FAILED', version: 3 }, 'CLOSED'));
            const { source } = await loaded();

            source.checkoutForm.form.value.email = 'finance@acme.test';
            await settleEdits();
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
            expect(mockPreview).toHaveBeenCalledTimes(1);
            expect(source.planCustomizations?.value).toStrictEqual([]);
        });

        it('is not ended while the session is open', async () => {
            const { endState } = await loaded();

            expect(endState.value).toBeUndefined();
        });
    });

    describe('shipping addresses', () => {
        const storedAddress = (
            reference: string,
            source: 'PLATFORM' | 'CHECKOUT_PAGE' = 'PLATFORM',
        ) => ({
            reference,
            source,
            recipient: {
                type: 'ORGANIZATION' as const,
                organization: { company_name: 'Acme' },
                phone_number: '+31612345678',
                email: 'ship@acme.test',
            },
            address: {
                line1: 'Oudegracht 1',
                postal_code: '3511AA',
                city: 'Utrecht',
                country: 'NL',
            },
        });

        const shippingSession = (
            display: 'EDITABLE' | 'READ_ONLY' | 'HIDDEN',
            addresses: ReturnType<typeof storedAddress>[] = [],
            overrides: Partial<CheckoutSession> = {},
        ): Partial<CheckoutSession> => ({
            customers: [
                {
                    ...createSession().customers[0],
                    effective_display: {
                        ...createSession().customers[0].effective_display!,
                        shipping_addresses: display,
                    },
                    shipping_addresses: addresses,
                },
            ],
            ...overrides,
        });

        const shippingOf = (result: ReturnType<typeof useCheckoutSession>, index = 0) =>
            result.source.customerForms!.value[index].shippingAddresses;

        /** Fills in everything an address needs, so it is ready to be sent. */
        const fillIn = (fields: NonNullable<CheckoutShippingAddress['fields']>, line1: string) => {
            Object.assign(fields.form.value, {
                type: 'ORGANIZATION',
                companyLegalName: 'Acme',
                email: 'ship@acme.test',
                shippingCountry: 'NL',
                shippingAddressLine1: line1,
                shippingPostalCode: '3511AA',
                shippingCity: 'Utrecht',
                shippingPhoneNumber: '+31612345678',
            });
        };

        it('gives each address of the customer fields to change while they are editable', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            const result = await loaded();
            const shipping = shippingOf(result)!;

            expect(shipping.isEditable.value).toBe(true);
            expect(shipping.addresses.value).toHaveLength(1);
            expect(shipping.addresses.value[0].fields!.form.value.shippingAddressLine1).toBe(
                'Oudegracht 1',
            );
            expect(shipping.addresses.value[0].canRemove).toBe(false);
        });

        it('shows an address as text while it may only be read', async () => {
            mockGet.mockResolvedValue(
                portalUrl(shippingSession('READ_ONLY', [storedAddress('a')])),
            );
            const result = await loaded();
            const shipping = shippingOf(result)!;

            expect(shipping.isEditable.value).toBe(false);
            expect(shipping.addresses.value[0].fields).toBeUndefined();
            expect(shipping.addresses.value[0].stored?.reference).toBe('a');
            expect(shipping.canAdd.value).toBe(false);
        });

        it('leaves the addresses off the customer while they are hidden', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('HIDDEN', [storedAddress('a')])));
            const result = await loaded();

            expect(shippingOf(result)).toBeUndefined();
        });

        it('sends a changed address in full, at its own position', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            mockUpdate.mockResolvedValue(
                portalUrl(shippingSession('EDITABLE', [storedAddress('a')], { version: 2 })),
            );
            const result = await loaded();

            shippingOf(result)!.addresses.value[0].fields!.form.value.shippingAddressLine1 =
                'Oudegracht 2';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    customers: [
                        {
                            shipping_addresses: [
                                {
                                    recipient: {
                                        type: 'ORGANIZATION',
                                        organization: {
                                            company_name: 'Acme',
                                            // Empty, so a patch clears it rather than keeping it.
                                            attention_name: '',
                                        },
                                        phone_number: '+31612345678',
                                        email: 'ship@acme.test',
                                    },
                                    address: {
                                        line1: 'Oudegracht 2',
                                        line2: '',
                                        postal_code: '3511AA',
                                        city: 'Utrecht',
                                        state: '',
                                        country: 'NL',
                                    },
                                },
                            ],
                        },
                    ],
                },
            });
        });

        it('adds an address the buyer filled in past the end of the list', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            mockUpdate.mockResolvedValue(
                portalUrl(
                    shippingSession(
                        'EDITABLE',
                        [storedAddress('a'), storedAddress('cust-ref-shipping-1', 'CHECKOUT_PAGE')],
                        { version: 2 },
                    ),
                ),
            );
            const result = await loaded();
            const shipping = shippingOf(result)!;

            shipping.add();
            await flushPromises();
            fillIn(shipping.addresses.value[1].fields!, 'Neude 4');
            await settleEdits();

            const [, body] = mockUpdate.mock.calls[0];
            expect(body.checkout_session.customers).toEqual([
                {
                    shipping_addresses: [
                        {},
                        expect.objectContaining({
                            address: expect.objectContaining({ line1: 'Neude 4' }),
                        }),
                    ],
                },
            ]);
            // The address the API stored is the one the buyer added, not another on top of it.
            expect(shippingOf(result)!.addresses.value).toHaveLength(2);
            expect(shippingOf(result)!.addresses.value[1].stored?.reference).toBe(
                'cust-ref-shipping-1',
            );
        });

        it('keeps an address that is still being filled in to itself', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            const result = await loaded();
            const shipping = shippingOf(result)!;

            shipping.add();
            await flushPromises();
            shipping.addresses.value[1].fields!.form.value.shippingAddressLine1 = 'Neude';
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('leaves out an address behind one that is not filled in yet', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            const result = await loaded();
            const shipping = shippingOf(result)!;

            shipping.add();
            shipping.add();
            await flushPromises();
            // The second of the two added, while the first is still empty. Sending it would put the
            // empty one in front of it on the session, as an address of its own.
            fillIn(shipping.addresses.value[2].fields!, 'Neude 4');
            await settleEdits();

            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it('does not add an address a second time when another is still being filled in', async () => {
            const saved = storedAddress('cust-ref-shipping-1', 'CHECKOUT_PAGE');
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            mockUpdate.mockResolvedValue(
                portalUrl(
                    shippingSession(
                        'EDITABLE',
                        [
                            storedAddress('a'),
                            { ...saved, address: { ...saved.address, line1: 'Neude 4' } },
                        ],
                        { version: 2 },
                    ),
                ),
            );
            const result = await loaded();
            const shipping = shippingOf(result)!;

            shipping.add();
            shipping.add();
            await flushPromises();
            fillIn(shipping.addresses.value[1].fields!, 'Neude 4');
            await settleEdits();

            // The filled one went out; the empty one behind it was left off.
            const [, first] = mockUpdate.mock.calls[0];
            expect(first.checkout_session.customers![0].shipping_addresses).toHaveLength(2);
            // The address the API gave a reference is the buyer's own, not a third one beside it.
            expect(shippingOf(result)!.addresses.value).toHaveLength(3);
            expect(shippingOf(result)!.addresses.value[1].stored?.reference).toBe(
                'cust-ref-shipping-1',
            );

            // So a later change to it changes that address, rather than adding it again.
            // Settled first: the save's own refresh is over before the next edit starts.
            await settleEdits();
            shippingOf(result)!.addresses.value[1].fields!.form.value.shippingAddressLine1 =
                'Neude 5';
            await settleEdits();

            const [, second] = mockUpdate.mock.calls[1];
            expect(second.checkout_session.customers![0].shipping_addresses).toEqual([
                {},
                expect.objectContaining({
                    address: expect.objectContaining({ line1: 'Neude 5' }),
                }),
            ]);
        });

        it('offers no more addresses than the session holds', async () => {
            const stored = ['a', 'b', 'c', 'd'].map((reference) =>
                storedAddress(reference, 'CHECKOUT_PAGE'),
            );
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', stored)));
            const result = await loaded();
            const shipping = shippingOf(result)!;

            expect(shipping.canAdd.value).toBe(true);

            shipping.add();
            await flushPromises();

            expect(shipping.addresses.value).toHaveLength(MAX_SHIPPING_ADDRESSES);
            expect(shipping.canAdd.value).toBe(false);
        });

        it('drops the choice of a subscription shipped to an address the buyer removed', async () => {
            const session = shippingSession('EDITABLE', [
                storedAddress('a'),
                storedAddress('b', 'CHECKOUT_PAGE'),
            ]);
            mockGet.mockResolvedValue(portalUrl(session));
            mockUpdate.mockResolvedValue(
                portalUrl(shippingSession('EDITABLE', [storedAddress('a')], { version: 2 })),
            );
            const result = await loaded();
            const shipping = shippingOf(result)!;

            shipping.choices.value[0].reference.value = 'b';
            shipping.remove(shipping.addresses.value[1].key);
            await settleEdits();

            // The address it named is going: sending the choice too would name one that is gone.
            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    customers: [{ shipping_addresses: [{}, null] }],
                },
            });
        });

        it('removes only an address the buyer added on the checkout page', async () => {
            mockGet.mockResolvedValue(
                portalUrl(
                    shippingSession('EDITABLE', [
                        storedAddress('a'),
                        storedAddress('b', 'CHECKOUT_PAGE'),
                    ]),
                ),
            );
            mockUpdate.mockResolvedValue(
                portalUrl(shippingSession('EDITABLE', [storedAddress('a')], { version: 2 })),
            );
            const result = await loaded();
            const shipping = shippingOf(result)!;

            expect(shipping.addresses.value.map(({ canRemove }) => canRemove)).toEqual([
                false,
                true,
            ]);

            shipping.remove(shipping.addresses.value[1].key);
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    customers: [{ shipping_addresses: [{}, null] }],
                },
            });
            expect(shippingOf(result)!.addresses.value).toHaveLength(1);
        });

        it('sends the address a subscription is shipped to once the buyer chooses it', async () => {
            const session = shippingSession('EDITABLE', [storedAddress('a'), storedAddress('b')]);
            mockGet.mockResolvedValue(portalUrl(session));
            mockUpdate.mockResolvedValue(portalUrl({ ...session, version: 2 }));
            const result = await loaded();
            const [choice] = shippingOf(result)!.choices.value;

            expect(choice.title).toBeUndefined();
            choice.reference.value = 'b';
            await settleEdits();

            expect(mockUpdate).toHaveBeenCalledWith(PORTAL_URL_ID, {
                checkout_session: {
                    expected_version: 1,
                    pricing_plan_subscriptions: [{ shipping_address_reference: 'b' }],
                },
            });
        });

        it('asks nothing to be chosen while the customer has one address', async () => {
            mockGet.mockResolvedValue(portalUrl(shippingSession('EDITABLE', [storedAddress('a')])));
            const result = await loaded();

            expect(shippingOf(result)!.choices.value).toEqual([]);
        });

        it('shows what the session still misses before the payment', async () => {
            mockGet.mockResolvedValue(
                portalUrl(
                    shippingSession('EDITABLE', [storedAddress('a'), storedAddress('b')], {
                        missing_fields: [
                            'checkout_session.customers.0.shipping_addresses',
                            'checkout_session.pricing_plan_subscriptions.0.shipping_address_reference',
                        ],
                    }),
                ),
            );
            const result = await loaded();
            const shipping = shippingOf(result)!;

            expect(shipping.isMissing.value).toBe(true);
            expect(shipping.choices.value[0].isMissing.value).toBe(true);
            expect(result.source.canPay!.value).toBe(false);
        });
    });
});
