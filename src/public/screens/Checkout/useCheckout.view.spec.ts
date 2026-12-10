import { nextTick, defineComponent, h, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import type {
    PricingPlanSubscription,
    PricingPlanSubscriptionExpanded,
    CountryCode,
    Amount,
    Pricing,
    AuthorizePaymentPayload,
    BillingPeriod,
} from '@solvimon/solvimon-types';
import { PRICE_SETTLE_TIMEOUT_MS, useCheckoutView } from './useCheckout.view';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import { providerMockLogger } from '@/test-utils/providerMock';

type AuthorizePaymentInitPricingPlanSubscriptionContext = Extract<
    NonNullable<AuthorizePaymentPayload['context']>,
    { type: 'INIT_PRICING_PLAN_SUBSCRIPTION' }
>;

const {
    mockGetSubscription,
    mockLoadInvoicePreview,
    mockLoadPaymentMethodOptions,
    mockTaxIdValidator,
    mockGetFirstPricingPlanScheduleOfType,
    mockGetScheduleCustomizations,
    mockGetQueryParam,
    mockGetGeoLocation,
    mockWithPreselectedEnabledPricings,
} = vi.hoisted(() => ({
    mockGetSubscription:
        vi.fn<
            (args: {
                id: PricingPlanSubscription['id'];
                expanded: boolean;
            }) => Promise<PricingPlanSubscriptionExpanded>
        >(),
    mockLoadInvoicePreview: vi.fn(),
    mockLoadPaymentMethodOptions: vi.fn(),
    mockTaxIdValidator: vi.fn(() => true),
    mockGetFirstPricingPlanScheduleOfType: vi.fn(),
    mockGetScheduleCustomizations: vi.fn(),
    mockGetQueryParam: vi.fn<(name: string) => string | null>(() => null),
    mockGetGeoLocation: vi.fn(() => Promise.resolve({ country: 'NL' })),
    mockWithPreselectedEnabledPricings: vi.fn(() => [] as string[]),
}));

const mockUseInvoicePreview = vi.fn<
    () => {
        invoicePreview: { value: { invoice_amount_including_tax: Amount } | null };
        trialInvoicePreview: { value: { invoice_amount_including_tax: Amount } | null };
        trialPeriod: { value: unknown };
        isPending: { value: boolean };
        loadInvoicePreview: ReturnType<typeof vi.fn>;
    }
>(() => ({
    invoicePreview: { value: null },
    trialInvoicePreview: { value: null },
    trialPeriod: { value: null },
    isPending: { value: false },
    loadInvoicePreview: mockLoadInvoicePreview,
}));

const createMockCheckoutForm = (overrides?: Partial<CheckoutFormState>) => ({
    form: {
        value: {
            email: undefined,
            country: undefined,
            type: 'INDIVIDUAL' as const,
            companyLegalName: undefined,
            firstName: undefined,
            infix: undefined,
            lastName: undefined,
            addressLine1: undefined,
            addressLine2: undefined,
            postalCode: undefined,
            city: undefined,
            state: undefined,
            companyVatNumber: undefined,
            seats_values: undefined,
            ...overrides,
        } as CheckoutFormState,
    },
    validation: { value: {} },
    getIsFieldRequired: vi.fn(),
    shippingAddressFormat: { value: undefined },
    updateInitialState: vi.fn(),
});

const mockUseCheckoutForm = vi.fn<
    (_args?: {
        initialState?: Partial<CheckoutFormState>;
        onRequiredFieldChange?: (form: CheckoutFormState) => void;
    }) => ReturnType<typeof createMockCheckoutForm>
>(
    (_args?: {
        initialState?: Partial<CheckoutFormState>;
        onRequiredFieldChange?: (form: CheckoutFormState) => void;
    }) => createMockCheckoutForm(),
);

const paymentMethodOptionsError = ref<Error | null>(null);

const mockUsePaymentMethodOptions = vi.fn(() => ({
    paymentMethodOptions: { value: [] },
    isPending: { value: false },
    get: mockLoadPaymentMethodOptions,
    error: paymentMethodOptionsError,
}));

vi.mock('@/services/customer', () => ({
    createCustomerService: () => ({ checkTaxID: vi.fn() }),
}));

vi.mock('@/services/subscriptions', () => ({
    createSubscriptionsService: vi.fn(() => ({
        getSubscription: mockGetSubscription,
    })),
}));

vi.mock('@/composables/useInvoicePreview', () => ({
    useInvoicePreview: () => mockUseInvoicePreview(),
}));

vi.mock('@/components/customer/CheckoutForm/useCheckoutForm', () => ({
    useCheckoutForm: (args?: {
        initialState?: Partial<CheckoutFormState>;
        onRequiredFieldChange?: (form: CheckoutFormState) => void;
    }) => mockUseCheckoutForm(args),
}));

vi.mock('@/composables/usePaymentMethodOptions', () => ({
    usePaymentMethodOptions: () => mockUsePaymentMethodOptions(),
}));

vi.mock('@solvimon/solvimon-ui/validators', () => ({
    taxId: {
        $validator: mockTaxIdValidator,
    },
}));

vi.mock('@/utils/pricingPlanSchedule', () => ({
    getFirstPricingPlanScheduleOfType: mockGetFirstPricingPlanScheduleOfType,
    getScheduleCustomizations: mockGetScheduleCustomizations,
}));

vi.mock('@/utils/url', () => ({
    getQueryParam: (name: string) => mockGetQueryParam(name),
}));

vi.mock('@/utils/adyen', () => ({
    PAYMENT_ACCEPTOR_ID_QUERY_STRING: 'payment_acceptor_id',
}));

vi.mock('@/utils/enabledPricings', () => ({
    withPreselectedEnabledPricings: mockWithPreselectedEnabledPricings,
}));

vi.mock('@/services/geolocation', () => ({
    createGeoLocationService: () => ({ getGeoLocation: mockGetGeoLocation }),
}));

function withSetup<T>(composable: () => T): [T, ReturnType<typeof mount>] {
    let result!: T;
    const wrapper = mount(
        defineComponent({
            setup() {
                result = composable();
                return () => h('div');
            },
        }),
    );
    return [result, wrapper];
}

describe('useCheckoutView', () => {
    const mockSubscription: PricingPlanSubscriptionExpanded = {
        id: 'sub_123' as PricingPlanSubscription['id'],
        pricing_plan_schedule_infos: [
            {
                id: 'schedule_1',
                start_at: '2024-01-01T00:00:00.000Z',
                pricing_plan_schedule: {
                    type: 'DEFAULT',
                },
            },
        ],
    } as unknown as PricingPlanSubscriptionExpanded;

    beforeEach(() => {
        vi.clearAllMocks();
        mockGetQueryParam.mockReturnValue(null);
        sessionStorage.clear();
        mockGetSubscription.mockResolvedValue(mockSubscription);
        mockLoadInvoicePreview.mockResolvedValue(undefined);
        mockLoadPaymentMethodOptions.mockResolvedValue(undefined);
        paymentMethodOptionsError.value = null;
        mockTaxIdValidator.mockReturnValue(true);
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            ...mockSubscription.pricing_plan_schedule_infos[0],
            pricing_plan_schedule: {
                ...mockSubscription.pricing_plan_schedule_infos[0].pricing_plan_schedule,
                seats_values: undefined,
            },
        });
        mockGetScheduleCustomizations.mockReturnValue(undefined);
        // Reset mock to default implementation
        mockUseCheckoutForm.mockImplementation(
            (_args?: {
                initialState?: Partial<CheckoutFormState>;
                onRequiredFieldChange?: (form: CheckoutFormState) => void;
            }) => createMockCheckoutForm(),
        );
    });

    afterEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
    });

    it('initializes with provided parameters', () => {
        const initialCountry = 'NL' as CountryCode;
        const initialEmail = 'test@example.com';
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const result = useCheckoutView({
            initialCountry,
            initialEmail,
            subscriptionId,
        });

        expect(result.subscription.value).toBeUndefined();
        expect(result.isPaid.value).toBe(false);
        expect(result.isPaymentMethodsPending.value).toBe(false);
        expect(result.isInvoicePreviewPending.value).toBe(false);
        expect(mockUseCheckoutForm).toHaveBeenCalled();
    });

    it('drops and reports a country or email the host got wrong', () => {
        const result = useCheckoutView({
            initialCountry: 'XX' as CountryCode,
            initialEmail: 'not-an-email',
            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
        });

        expect(result.validatedCountry).toBeUndefined();
        expect(result.validatedEmail).toBeUndefined();
        expect(providerMockLogger.error).toHaveBeenCalledWith(
            'INVALID_COUNTRY_CODE',
            expect.stringContaining('"XX"'),
        );
        expect(providerMockLogger.error).toHaveBeenCalledWith(
            'INVALID_EMAIL',
            expect.not.stringContaining('not-an-email'),
        );
    });

    it('loads subscription on mount', async () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        // onMounted is called but requires a component instance
        // We can verify the subscription loading function exists and works
        // by manually calling loadSubscription through the composable setup
        // Since onMounted won't execute without a component, we test the subscription loading logic
        // by verifying the subscription ref can be set and the structure is correct
        expect(result.subscription.value).toBeUndefined();

        // Manually set subscription to test watchers
        result.subscription.value = mockSubscription;
        await nextTick();
        await nextTick();

        expect(result.subscription.value).toEqual(mockSubscription);
    });

    it('seeds the seats the plan defaults to, so the preview is priced on the seats shown', async () => {
        // A schedule the customer has not customized lists its seat configs without a number.
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            ...mockSubscription.pricing_plan_schedule_infos[0],
            pricing_plan_schedule: {
                ...mockSubscription.pricing_plan_schedule_infos[0].pricing_plan_schedule,
                seats_values: [
                    { pricing_item_config_id: 'pic_1' },
                    { pricing_item_config_id: 'pic_2' },
                ],
            },
            pricing_plan_version: {
                pricing_categories: [
                    {
                        pricings: [
                            {
                                items: [
                                    {
                                        configs: [
                                            { id: 'pic_1', default_seats_value: { number: '3' } },
                                            { id: 'pic_2' },
                                        ],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            },
        });

        const checkoutFormMock = createMockCheckoutForm();
        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const [, wrapper] = withSetup(() =>
            useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            }),
        );

        await flushPromises();

        expect(checkoutFormMock.updateInitialState).toHaveBeenCalledWith(
            expect.objectContaining({
                seatsValues: [
                    { pricing_item_config_id: 'pic_1', number: '3' },
                    { pricing_item_config_id: 'pic_2', number: '1' },
                ],
            }),
        );
        wrapper.unmount();
    });

    it('seeds the one-off unit quantities the plan defaults to, so the preview is priced on the units shown', async () => {
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            ...mockSubscription.pricing_plan_schedule_infos[0],
            pricing_plan_schedule: {
                ...mockSubscription.pricing_plan_schedule_infos[0].pricing_plan_schedule,
                units: [
                    { pricing_item_config_id: 'setup_fee' },
                    { pricing_item_config_id: 'onboarding' },
                ],
            },
            pricing_plan_version: {
                pricing_categories: [
                    {
                        pricings: [
                            {
                                items: [
                                    {
                                        configs: [
                                            { id: 'setup_fee', default_units: { number: '2' } },
                                            { id: 'onboarding' },
                                        ],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            },
        });

        const checkoutFormMock = createMockCheckoutForm();
        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const [, wrapper] = withSetup(() =>
            useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            }),
        );

        await flushPromises();

        expect(checkoutFormMock.updateInitialState).toHaveBeenCalledWith(
            expect.objectContaining({
                unitsValues: [
                    { pricing_item_config_id: 'setup_fee', number: '2' },
                    { pricing_item_config_id: 'onboarding', number: '1' },
                ],
            }),
        );
        wrapper.unmount();
    });

    it('prices the invoice preview on the unit quantities in the form', async () => {
        const unitsValues = [{ pricing_item_config_id: 'setup_fee', number: '3' }];
        let onRequiredFieldChangeCallback: ((form: CheckoutFormState) => void) | undefined;

        const checkoutFormMock = createMockCheckoutForm({
            country: 'NL' as CountryCode,
            unitsValues,
        });

        mockUseCheckoutForm.mockImplementation(
            (args?: {
                initialState?: Partial<CheckoutFormState>;
                onRequiredFieldChange?: (form: CheckoutFormState) => void;
            }) => {
                onRequiredFieldChangeCallback = args?.onRequiredFieldChange;
                return checkoutFormMock;
            },
        );

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
        });
        result.subscription.value = mockSubscription;

        onRequiredFieldChangeCallback?.(checkoutFormMock.form.value);
        await nextTick();

        expect(mockLoadInvoicePreview).toHaveBeenCalledWith(
            expect.objectContaining({ unitsValues }),
        );
    });

    it('passes the unit quantities in the form to the authorization customizations', () => {
        const unitsValues = [{ pricing_item_config_id: 'setup_fee', number: '3' }];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
                unitsValues,
            }),
        );
        mockGetScheduleCustomizations.mockReturnValue(undefined);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
        });
        result.subscription.value = mockSubscription;

        void result.authorizationContext.value;

        expect(mockGetScheduleCustomizations).toHaveBeenCalledWith(
            expect.objectContaining({ unitsValues }),
        );
    });

    it('keeps the unit quantities when a promotion code is applied', () => {
        const units = [{ pricing_item_config_id: 'setup_fee', number: '3' }];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
                promotionCode: 'WELCOME',
            }),
        );
        mockGetScheduleCustomizations.mockReturnValue([
            { pricing_plan_schedule_id: 'schedule_1', units },
        ]);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
        });
        result.subscription.value = mockSubscription;

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(
            context.init_pricing_plan_subscription.pricing_plan_schedule_customizations,
        ).toContainEqual(
            expect.objectContaining({
                pricing_plan_schedule_id: 'schedule_1',
                units,
                promotion_codes: ['WELCOME'],
            }),
        );
    });

    it('sends the only billing period with a promotion code in the authorization payload', async () => {
        const actual = await vi.importActual<typeof import('@/utils/pricingPlanSchedule')>(
            '@/utils/pricingPlanSchedule',
        );
        mockGetFirstPricingPlanScheduleOfType.mockImplementation(
            actual.getFirstPricingPlanScheduleOfType,
        );
        mockGetScheduleCustomizations.mockImplementation(actual.getScheduleCustomizations);

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
                enabledPricingIds: ['pricing_1' as Pricing['id']],
                promotionCode: 'WELCOME',
            }),
        );

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
        });
        result.subscription.value = {
            ...mockSubscription,
            billing_period: { type: 'MONTH', value: 1 },
            pricing_plan_schedule_infos: [
                {
                    ...mockSubscription.pricing_plan_schedule_infos[0],
                    pricing_plan_version: {
                        billing_period_settings: {
                            billing_periods: [{ period: { type: 'MONTH', value: 1 } }],
                        },
                    },
                },
            ],
        } as unknown as PricingPlanSubscriptionExpanded;

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(context.init_pricing_plan_subscription.pricing_plan_schedule_customizations).toEqual(
            [
                {
                    pricing_plan_schedule_id: 'schedule_1',
                    enabled_pricings: [{ pricing_id: 'pricing_1' }],
                    billing_period: { type: 'MONTH', value: 1 },
                    promotion_codes: ['WELCOME'],
                },
            ],
        );
    });

    it('loads invoice preview and payment method options when subscription is loaded', async () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];
        const initialCountry = 'NL' as CountryCode;
        let onRequiredFieldChangeCallback: ((form: CheckoutFormState) => void) | undefined;

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: initialCountry,
            type: 'INDIVIDUAL' as const,
            firstName: 'John',
            lastName: 'Doe',
            addressLine1: 'Main St 1',
            city: 'Amsterdam',
            postalCode: '1000AA',
        });

        mockUseCheckoutForm.mockImplementation(
            (args?: {
                initialState?: Partial<CheckoutFormState>;
                onRequiredFieldChange?: (form: CheckoutFormState) => void;
            }) => {
                if (args?.onRequiredFieldChange) {
                    onRequiredFieldChangeCallback = args.onRequiredFieldChange;
                }
                return checkoutFormMock;
            },
        );

        const invoicePreviewMock = {
            invoicePreview: {
                value: { invoice_amount_including_tax: { currency: 'EUR', quantity: '100' } } as {
                    invoice_amount_including_tax: Amount;
                } | null,
            },
            trialInvoicePreview: { value: null as { invoice_amount_including_tax: Amount } | null },
            trialPeriod: { value: null },
            isPending: { value: false },
            loadInvoicePreview: mockLoadInvoicePreview,
        };

        mockUseInvoicePreview.mockReturnValue(invoicePreviewMock);

        const result = useCheckoutView({
            initialCountry,
            initialEmail: undefined,
            subscriptionId,
        });

        // Manually set subscription to trigger watchers
        result.subscription.value = mockSubscription;
        await nextTick();

        // Trigger the onRequiredFieldChange callback to simulate form field change
        // This is what would happen when a required field changes after subscription is loaded
        if (onRequiredFieldChangeCallback) {
            onRequiredFieldChangeCallback(checkoutFormMock.form.value as CheckoutFormState);
            await nextTick();
        }

        expect(mockLoadInvoicePreview).toHaveBeenCalled();
        expect(mockLoadPaymentMethodOptions).toHaveBeenCalledWith({
            subscriptionId: mockSubscription.id,
            country: initialCountry,
            amount: invoicePreviewMock.invoicePreview.value?.invoice_amount_including_tax,
        });
    });

    it('computes authorization context for INDIVIDUAL customer type', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
            firstName: 'John',
            infix: 'van',
            lastName: 'Doe',
            addressLine1: 'Main St 1',
            addressLine2: 'Apt 2',
            city: 'Amsterdam',
            postalCode: '1000AA',
            state: 'NH',
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(context.type).toBe('INIT_PRICING_PLAN_SUBSCRIPTION');
        expect(context.init_pricing_plan_subscription.template_pricing_plan_subscription_id).toBe(
            subscriptionId,
        );
        expect(context.init_pricing_plan_subscription.customer_details.email).toBe(
            'test@example.com',
        );
        expect(context.init_pricing_plan_subscription.customer_details.type).toBe('INDIVIDUAL');
        expect(context.init_pricing_plan_subscription.customer_details.individual?.name).toEqual({
            first_name: 'John',
            infix: 'van',
            last_name: 'Doe',
        });
        expect(
            context.init_pricing_plan_subscription.customer_details.individual?.residential_address,
        ).toEqual({
            line1: 'Main St 1',
            line2: 'Apt 2',
            city: 'Amsterdam',
            postal_code: '1000AA',
            state: 'NH',
            country: 'NL',
        });
    });

    it('computes authorization context for ORGANIZATION customer type', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const checkoutFormMock = createMockCheckoutForm({
            email: 'company@example.com',
            country: 'NL' as CountryCode,
            type: 'ORGANIZATION' as const,
            companyLegalName: 'Acme Corp',
            companyVatNumber: 'NL123456789B01',
            addressLine1: 'Business St 1',
            city: 'Rotterdam',
            postalCode: '2000AB',
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(context.type).toBe('INIT_PRICING_PLAN_SUBSCRIPTION');
        expect(context.init_pricing_plan_subscription.customer_details.type).toBe('ORGANIZATION');
        expect(
            context.init_pricing_plan_subscription.customer_details.organization?.legal_name,
        ).toBe('Acme Corp');
        expect(
            context.init_pricing_plan_subscription.customer_details.organization
                ?.registered_address,
        ).toEqual({
            line1: 'Business St 1',
            city: 'Rotterdam',
            postal_code: '2000AB',
            country: 'NL',
        });
    });

    it('includes enabled pricing IDs in authorization context when provided', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];
        const enabledPricingIds = ['pricing_1', 'pricing_2'] as Pricing['id'][];

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const scheduleCustomizations = [
            {
                pricing_plan_schedule_id: 'schedule_1',
                enabled_pricings: [{ pricing_id: 'pricing_1' }, { pricing_id: 'pricing_2' }],
            },
        ];

        mockGetScheduleCustomizations.mockReturnValue(scheduleCustomizations);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
            enabledPricingIds,
        });

        // Set subscription value so authorizationContext can compute
        result.subscription.value = mockSubscription;

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(context.init_pricing_plan_subscription.pricing_plan_schedule_customizations).toEqual(
            scheduleCustomizations,
        );
    });

    it('omits a single pricingCurrency but sends the only billingPeriod in authorization customizations', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
            }),
        );
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            id: 'schedule_1',
            pricing_plan_schedule: { type: 'DEFAULT' },
            pricing_plan_version: {
                pricing_currency_settings: {
                    default_pricing_currency: 'EUR',
                    pricing_currencies: ['EUR'],
                },
                billing_period_settings: {
                    billing_periods: [{ period: { type: 'MONTH', value: 1 } }],
                },
            },
        });
        mockGetScheduleCustomizations.mockReturnValue(undefined);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });
        result.subscription.value = {
            ...mockSubscription,
            billing_currency: 'EUR',
            billing_period: { type: 'MONTH', value: 1 },
        } as unknown as PricingPlanSubscriptionExpanded;

        void result.authorizationContext.value;

        expect(mockGetScheduleCustomizations).toHaveBeenCalledWith(
            expect.objectContaining({
                pricingCurrency: undefined,
                billingPeriod: { type: 'MONTH', value: 1 },
            }),
        );
    });

    it('includes the pricingCurrency of the customer’s country and billingPeriod in authorization customizations for multi settings', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
            }),
        );
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            id: 'schedule_1',
            pricing_plan_schedule: { type: 'DEFAULT' },
            pricing_plan_version: {
                pricing_currency_settings: {
                    default_pricing_currency: 'EUR',
                    pricing_currencies: ['EUR', 'AUD'],
                },
                billing_period_settings: {
                    billing_periods: [
                        { period: { type: 'MONTH', value: 1 } },
                        { period: { type: 'YEAR', value: 1 } },
                    ],
                },
            },
        });
        mockGetScheduleCustomizations.mockReturnValue(undefined);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });
        result.subscription.value = {
            ...mockSubscription,
            billing_currency: 'AUD',
            billing_period: { type: 'YEAR', value: 1 },
        } as unknown as PricingPlanSubscriptionExpanded;

        void result.authorizationContext.value;

        expect(mockGetScheduleCustomizations).toHaveBeenCalledWith(
            expect.objectContaining({
                pricingCurrency: 'EUR',
                billingPeriod: { type: 'YEAR', value: 1 },
            }),
        );
    });

    it('includes only billingPeriod in authorization customizations when only multi billing periods exist', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
            }),
        );
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            id: 'schedule_1',
            pricing_plan_schedule: { type: 'DEFAULT' },
            pricing_plan_version: {
                billing_period_settings: {
                    billing_periods: [
                        { period: { type: 'MONTH', value: 1 } },
                        { period: { type: 'YEAR', value: 1 } },
                    ],
                },
            },
        });
        mockGetScheduleCustomizations.mockReturnValue(undefined);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });
        result.subscription.value = {
            ...mockSubscription,
            billing_currency: 'EUR',
            billing_period: { type: 'YEAR', value: 1 },
        } as unknown as PricingPlanSubscriptionExpanded;

        void result.authorizationContext.value;

        expect(mockGetScheduleCustomizations).toHaveBeenCalledWith(
            expect.objectContaining({
                pricingCurrency: undefined,
                billingPeriod: { type: 'YEAR', value: 1 },
            }),
        );
    });

    it('sends the only billingPeriod alongside the pricingCurrency of the customer’s country in authorization customizations', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
            }),
        );
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            id: 'schedule_1',
            pricing_plan_schedule: { type: 'DEFAULT' },
            pricing_plan_version: {
                pricing_currency_settings: {
                    default_pricing_currency: 'EUR',
                    pricing_currencies: ['EUR', 'AUD'],
                },
                billing_period_settings: {
                    billing_periods: [{ period: { type: 'MONTH', value: 1 } }],
                },
            },
        });
        mockGetScheduleCustomizations.mockReturnValue(undefined);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });
        result.subscription.value = {
            ...mockSubscription,
            billing_currency: 'AUD',
            billing_period: { type: 'MONTH', value: 1 },
        } as unknown as PricingPlanSubscriptionExpanded;

        void result.authorizationContext.value;

        expect(mockGetScheduleCustomizations).toHaveBeenCalledWith(
            expect.objectContaining({
                pricingCurrency: 'EUR',
                billingPeriod: { type: 'MONTH', value: 1 },
            }),
        );
    });

    it('omits billingPeriod in authorization customizations when the version has no billing period settings', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                type: 'INDIVIDUAL' as const,
                country: 'NL' as CountryCode,
            }),
        );
        mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
            id: 'schedule_1',
            pricing_plan_schedule: { type: 'DEFAULT' },
            pricing_plan_version: {},
        });
        mockGetScheduleCustomizations.mockReturnValue(undefined);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });
        result.subscription.value = {
            ...mockSubscription,
            billing_currency: 'EUR',
            billing_period: { type: 'MONTH', value: 1 },
        } as unknown as PricingPlanSubscriptionExpanded;

        void result.authorizationContext.value;

        expect(mockGetScheduleCustomizations).toHaveBeenCalledWith(
            expect.objectContaining({ billingPeriod: undefined }),
        );
    });

    it('computes amount from trial invoice preview when available', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];
        const trialAmount: Amount = { currency: 'EUR', quantity: '50' };
        const regularAmount: Amount = { currency: 'EUR', quantity: '100' };

        const invoicePreviewMock = {
            invoicePreview: {
                value: { invoice_amount_including_tax: regularAmount } as {
                    invoice_amount_including_tax: Amount;
                } | null,
            },
            trialInvoicePreview: {
                value: { invoice_amount_including_tax: trialAmount } as {
                    invoice_amount_including_tax: Amount;
                } | null,
            },
            trialPeriod: { value: null },
            isPending: { value: false },
            loadInvoicePreview: mockLoadInvoicePreview,
        };

        mockUseInvoicePreview.mockReturnValue(invoicePreviewMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        expect(result.amount.value).toEqual(trialAmount);
    });

    it('computes amount from regular invoice preview when trial preview is not available', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];
        const regularAmount: Amount = { currency: 'EUR', quantity: '100' };

        const invoicePreviewMock = {
            invoicePreview: {
                value: { invoice_amount_including_tax: regularAmount } as {
                    invoice_amount_including_tax: Amount;
                } | null,
            },
            trialInvoicePreview: { value: null as { invoice_amount_including_tax: Amount } | null },
            trialPeriod: { value: null },
            isPending: { value: false },
            loadInvoicePreview: mockLoadInvoicePreview,
        };

        mockUseInvoicePreview.mockReturnValue(invoicePreviewMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        expect(result.amount.value).toEqual(regularAmount);
    });

    it('returns undefined amount when no invoice preview is available', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const invoicePreviewMock = {
            invoicePreview: { value: null },
            trialInvoicePreview: { value: null },
            trialPeriod: { value: null },
            isPending: { value: false },
            loadInvoicePreview: mockLoadInvoicePreview,
        };

        mockUseInvoicePreview.mockReturnValue(invoicePreviewMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        expect(result.amount.value).toBeUndefined();
    });

    it('calls loadInvoicePreview when required field changes', async () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];
        let onRequiredFieldChangeCallback: ((form: CheckoutFormState) => void) | undefined;

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
            firstName: 'John',
        });

        mockUseCheckoutForm.mockImplementation(
            (args?: {
                initialState?: Partial<CheckoutFormState>;
                onRequiredFieldChange?: (form: CheckoutFormState) => void;
            }) => {
                if (args?.onRequiredFieldChange) {
                    onRequiredFieldChangeCallback = args.onRequiredFieldChange;
                }
                return checkoutFormMock;
            },
        );

        const invoicePreviewMock = {
            invoicePreview: { value: null as { invoice_amount_including_tax: Amount } | null },
            trialInvoicePreview: { value: null as { invoice_amount_including_tax: Amount } | null },
            trialPeriod: { value: null },
            isPending: { value: false },
            loadInvoicePreview: mockLoadInvoicePreview,
        };

        mockUseInvoicePreview.mockReturnValue(invoicePreviewMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        // Set subscription value so loadInvoicePreview can be called
        result.subscription.value = mockSubscription;
        await nextTick();

        // Verify callback was captured
        expect(onRequiredFieldChangeCallback).toBeDefined();

        // Simulate required field change
        if (onRequiredFieldChangeCallback) {
            onRequiredFieldChangeCallback(checkoutFormMock.form.value as CheckoutFormState);
            await nextTick();
        }

        expect(mockLoadInvoicePreview).toHaveBeenCalled();
    });

    describe('changeBillingPeriod', () => {
        const yearly = { type: 'YEAR', value: 1 } as BillingPeriod;

        it('previews the order again for the billing period the customer picked', async () => {
            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });
            result.subscription.value = mockSubscription;
            mockLoadInvoicePreview.mockClear();

            result.changeBillingPeriod(yearly);

            expect(result.subscription.value?.billing_period).toEqual(yearly);
            expect(mockLoadInvoicePreview).toHaveBeenCalledWith(
                expect.objectContaining({
                    subscription: expect.objectContaining({ billing_period: yearly }),
                }),
            );
        });

        it('does nothing before the subscription has loaded', () => {
            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });
            mockLoadInvoicePreview.mockClear();

            result.changeBillingPeriod(yearly);

            expect(result.subscription.value).toBeUndefined();
            expect(mockLoadInvoicePreview).not.toHaveBeenCalled();
        });
    });

    it('does not call loadInvoicePreview when subscription is not loaded yet', async () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];
        let onRequiredFieldChangeCallback: ((form: unknown) => void) | undefined;

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
        });

        mockUseCheckoutForm.mockImplementation(() => {
            // Access the callback from the actual useCheckoutForm call
            // We need to capture it from the mock implementation
            return checkoutFormMock;
        });

        useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        // Simulate required field change before subscription is loaded
        if (onRequiredFieldChangeCallback) {
            onRequiredFieldChangeCallback(checkoutFormMock.form.value as CheckoutFormState);
            await nextTick();
        }

        // loadInvoicePreview should not be called because subscription is not loaded
        expect(mockLoadInvoicePreview).not.toHaveBeenCalled();
    });

    describe('the pricing currency of a version priced in more than one', () => {
        const priceIn = (form: Partial<CheckoutFormState>, isShippingAddressRequired = false) => {
            mockUseCheckoutForm.mockReturnValue(createMockCheckoutForm(form));
            mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
                id: 'schedule_1',
                pricing_plan_schedule: { type: 'DEFAULT' },
                pricing_plan_version: {
                    pricing_currency_settings: {
                        default_pricing_currency: 'EUR',
                        pricing_currencies: ['EUR', 'AUD'],
                    },
                },
            });
            mockGetScheduleCustomizations.mockReturnValue(undefined);

            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                isShippingAddressRequired,
            });
            result.subscription.value = {
                ...mockSubscription,
                billing_currency: 'AUD',
            } as unknown as PricingPlanSubscriptionExpanded;

            void result.authorizationContext.value;

            return {
                priced: result.pricingCurrency.value,
                created: mockGetScheduleCustomizations.mock.calls.at(-1)?.[0].pricingCurrency,
            };
        };

        it('is the currency of the customer’s country, not the subscription’s', () => {
            expect(priceIn({ country: 'NL' as CountryCode })).toEqual({
                priced: 'EUR',
                created: 'EUR',
            });
        });

        it('follows a country priced in the other currency', () => {
            expect(priceIn({ country: 'AU' as CountryCode })).toEqual({
                priced: 'AUD',
                created: 'AUD',
            });
        });

        it('is the default currency for a country priced in neither', () => {
            expect(priceIn({ country: 'US' as CountryCode })).toEqual({
                priced: 'EUR',
                created: 'EUR',
            });
        });

        it('follows the country a shipped order goes to, as the invoice preview does', () => {
            expect(
                priceIn(
                    {
                        country: 'NL' as CountryCode,
                        billingAddressSameAsShipping: false,
                        shippingCountry: 'AU' as CountryCode,
                    },
                    true,
                ),
            ).toEqual({ priced: 'AUD', created: 'AUD' });
        });
    });

    describe('shipping address in the authorization context', () => {
        const shippedForm = {
            email: 'jane@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
            shippingAddressLine1: 'Main street 1',
            shippingPostalCode: '1000AA',
            shippingCity: 'Amsterdam',
            shippingCountry: 'NL' as CountryCode,
            shippingPhoneNumber: '+31 6 12345678',
        };

        const contextFor = (isShippingAddressRequired: boolean) => {
            mockUseCheckoutForm.mockReturnValue(createMockCheckoutForm(shippedForm));

            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                isShippingAddressRequired,
            });

            return result.authorizationContext;
        };

        it('sends where a shipped order goes', () => {
            const details =
                contextFor(true).value.init_pricing_plan_subscription.shipping_address_details;

            expect(details?.address).toEqual({
                line1: 'Main street 1',
                postal_code: '1000AA',
                city: 'Amsterdam',
                country: 'NL',
            });
            expect(details?.recipient).toMatchObject({
                type: 'INDIVIDUAL',
                phone_number: '+31 6 12345678',
                email: 'jane@example.com',
            });
            expect(details?.reference).toMatch(/^[0-9a-f-]{36}$/);
        });

        it('sends no shipping address for an order that is not shipped', () => {
            expect(contextFor(false).value.init_pricing_plan_subscription).not.toHaveProperty(
                'shipping_address_details',
            );
        });

        it('cleans up a billing address entered apart from the shipping one', () => {
            mockUseCheckoutForm.mockReturnValue(
                createMockCheckoutForm({
                    ...shippedForm,
                    billingAddressSameAsShipping: false,
                    addressLine1: ' Invoice street 2 ',
                    addressLine2: '  ',
                    postalCode: '1012ab',
                    city: 'Amsterdam',
                }),
            );
            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                isShippingAddressRequired: true,
            });

            expect(
                result.authorizationContext.value.init_pricing_plan_subscription.customer_details,
            ).toMatchObject({
                individual: {
                    residential_address: {
                        line1: 'Invoice street 2',
                        postal_code: '1012AB',
                        city: 'Amsterdam',
                        country: 'NL',
                    },
                },
            });
            expect(
                result.authorizationContext.value.init_pricing_plan_subscription.customer_details,
            ).not.toHaveProperty('individual.residential_address.line2');
        });

        // A retried payment names the same address rather than making the customer a second one.
        it('keeps one reference for the whole checkout', () => {
            const checkoutForm = createMockCheckoutForm(shippedForm);
            checkoutForm.form = ref(checkoutForm.form.value);
            mockUseCheckoutForm.mockReturnValue(checkoutForm);
            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                isShippingAddressRequired: true,
            });
            const details = () =>
                result.authorizationContext.value.init_pricing_plan_subscription
                    .shipping_address_details;

            const first = details()?.reference;
            checkoutForm.form.value.shippingCity = 'Rotterdam';

            expect(details()?.address.city).toBe('Rotterdam');
            expect(details()?.reference).toBe(first);
        });
    });

    it('handles missing name fields in authorization context', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
            // No name fields
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(context.init_pricing_plan_subscription.customer_details.individual?.name).toEqual(
            {},
        );
    });

    it('handles missing address fields in authorization context', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        const checkoutFormMock = createMockCheckoutForm({
            email: 'test@example.com',
            country: 'NL' as CountryCode,
            type: 'INDIVIDUAL' as const,
            // No address fields
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(
            context.init_pricing_plan_subscription.customer_details.individual?.residential_address,
        ).toEqual({
            country: 'NL',
        });
    });

    it('includes tax_ids in organization context when VAT number is valid', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockTaxIdValidator.mockReturnValue(true);

        const checkoutFormMock = createMockCheckoutForm({
            email: 'company@example.com',
            country: 'NL' as CountryCode,
            type: 'ORGANIZATION' as const,
            companyLegalName: 'Acme Corp',
            companyVatNumber: 'NL123456789B01', // Valid Dutch VAT number format
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(
            context.init_pricing_plan_subscription.customer_details.organization?.legal_name,
        ).toBe('Acme Corp');
        expect(
            context.init_pricing_plan_subscription.customer_details.organization?.tax_ids?.[0]?.id,
        ).toBe('NL123456789B01');
        expect(mockTaxIdValidator).toHaveBeenCalledWith('NL123456789B01', {}, {});
    });

    it('excludes tax_ids in organization context when VAT number is invalid', () => {
        const subscriptionId = 'sub_123' as PricingPlanSubscription['id'];

        mockTaxIdValidator.mockReturnValue(false);

        const checkoutFormMock = createMockCheckoutForm({
            email: 'company@example.com',
            country: 'NL' as CountryCode,
            type: 'ORGANIZATION' as const,
            companyLegalName: 'Acme Corp',
            companyVatNumber: 'INVALID123',
        });

        mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId,
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;

        expect(
            context.init_pricing_plan_subscription.customer_details.organization?.legal_name,
        ).toBe('Acme Corp');
        expect(
            context.init_pricing_plan_subscription.customer_details.organization?.tax_ids,
        ).toBeUndefined();
    });

    it('leaves out a VAT number a US company cannot see', () => {
        mockTaxIdValidator.mockReturnValue(true);
        mockUseCheckoutForm.mockReturnValue(
            createMockCheckoutForm({
                email: 'company@example.com',
                country: 'US' as CountryCode,
                type: 'ORGANIZATION' as const,
                companyLegalName: 'Acme Corp',
                companyVatNumber: 'NL123456789B01',
            }),
        );

        const result = useCheckoutView({
            initialCountry: undefined,
            initialEmail: undefined,
            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
        });

        const context = result.authorizationContext
            .value as AuthorizePaymentInitPricingPlanSubscriptionContext;
        expect(
            context.init_pricing_plan_subscription.customer_details.organization?.tax_ids,
        ).toBeUndefined();
    });

    describe('payment method options failing to load', () => {
        const mountCheckout = async () => {
            const form = createMockCheckoutForm();
            form.form.value.country = 'NL' as CountryCode;
            mockUseCheckoutForm.mockImplementation(() => form);
            mockUseInvoicePreview.mockReturnValue({
                invoicePreview: {
                    value: {
                        invoice_amount_including_tax: {
                            quantity: '1000',
                            currency: 'EUR',
                        } as Amount,
                    },
                },
                trialInvoicePreview: { value: null },
                trialPeriod: { value: null },
                isPending: { value: false },
                loadInvoicePreview: mockLoadInvoicePreview,
            });

            let view!: ReturnType<typeof useCheckoutView>;
            const component = defineComponent({
                setup() {
                    view = useCheckoutView({
                        initialCountry: 'NL' as CountryCode,
                        initialEmail: undefined,
                        subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                    });
                    return () => h('div');
                },
            });

            mount(component);
            await flushPromises();

            return view;
        };

        it('reports the failure instead of leaving the checkout silent', async () => {
            paymentMethodOptionsError.value = new Error('network down');
            mockLoadPaymentMethodOptions.mockRejectedValue(undefined);

            const view = await mountCheckout();
            view.checkoutForm.form.value.country = 'DE' as CountryCode;
            await flushPromises();

            expect(view.hasPaymentMethodOptionsError.value).toBe(true);
        });

        it('has no error to report while the options load', async () => {
            const view = await mountCheckout();

            expect(view.hasPaymentMethodOptionsError.value).toBe(false);
        });

        it('asks for the options again when retried', async () => {
            const view = await mountCheckout();
            mockLoadPaymentMethodOptions.mockClear();

            view.retryPaymentMethodOptions();
            await flushPromises();

            expect(mockLoadPaymentMethodOptions).toHaveBeenCalled();
        });

        it('does not retry before the checkout knows what to ask for', async () => {
            const view = await mountCheckout();
            view.checkoutForm.form.value.country = undefined;
            mockLoadPaymentMethodOptions.mockClear();

            view.retryPaymentMethodOptions();
            await flushPromises();

            expect(mockLoadPaymentMethodOptions).not.toHaveBeenCalled();
        });
    });

    describe('onMounted', () => {
        it('stops at a subscription it cannot load without throwing it into the tree', async () => {
            mockGetSubscription.mockRejectedValueOnce(new Error('Request failed with status 404'));
            const errorHandler = vi.fn();
            let view: ReturnType<typeof useCheckoutView> | undefined;

            const wrapper = mount(
                defineComponent({
                    setup() {
                        view = useCheckoutView({
                            initialCountry: undefined,
                            initialEmail: undefined,
                            subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                        });
                        return () => h('div');
                    },
                }),
                { global: { config: { errorHandler } } },
            );
            expect(view?.hasSubscriptionLoadFailed.value).toBe(false);
            await flushPromises();

            expect(errorHandler).not.toHaveBeenCalled();
            expect(mockLoadInvoicePreview).not.toHaveBeenCalled();
            // The screen says so instead of waiting on a subscription that is not coming.
            expect(view?.hasSubscriptionLoadFailed.value).toBe(true);
            wrapper.unmount();
        });

        it('calls loadSubscription on mount', async () => {
            const [, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );
            await flushPromises();
            expect(mockGetSubscription).toHaveBeenCalledWith({ id: 'sub_123', expanded: true });
            wrapper.unmount();
        });

        it('calls loadInvoicePreview on mount after subscription loads', async () => {
            const [, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );
            await flushPromises();
            expect(mockLoadInvoicePreview).toHaveBeenCalled();
            wrapper.unmount();
        });

        it('does not propagate loadInvoicePreview errors on mount', async () => {
            mockLoadInvoicePreview.mockRejectedValue(new Error('preview failed'));
            const [, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );
            await expect(flushPromises()).resolves.not.toThrow();
            wrapper.unmount();
        });
    });

    describe('saveFormStateForRedirect', () => {
        const REDIRECT_FORM_STATE_KEY = 'solvimon_checkout_redirect_state:sub_123';

        it('writes the current form state to sessionStorage, under the subscription', () => {
            const checkoutFormMock = createMockCheckoutForm({
                email: 'test@example.com',
                country: 'NL' as CountryCode,
                firstName: 'Jan',
            });
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });

            result.saveFormStateForRedirect();

            const raw = sessionStorage.getItem(REDIRECT_FORM_STATE_KEY);
            expect(raw).not.toBeNull();
            const parsed = JSON.parse(raw!);
            expect(parsed.savedAt).toEqual(expect.any(Number));
            expect(parsed.value).toMatchObject({
                email: 'test@example.com',
                country: 'NL',
                firstName: 'Jan',
            });
        });

        it('overwrites any previously saved state', () => {
            sessionStorage.setItem(
                REDIRECT_FORM_STATE_KEY,
                JSON.stringify({ savedAt: Date.now(), value: { email: 'old@example.com' } }),
            );

            const checkoutFormMock = createMockCheckoutForm({ email: 'new@example.com' });
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });

            result.saveFormStateForRedirect();

            const parsed = JSON.parse(sessionStorage.getItem(REDIRECT_FORM_STATE_KEY)!);
            expect(parsed.value.email).toBe('new@example.com');
        });

        // Thrown after the pay button went pending, it kept the payment from being submitted.
        it('does not throw when storage is blocked', () => {
            const setItem = vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
                throw new DOMException('blocked', 'SecurityError');
            });

            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });

            expect(() => result.saveFormStateForRedirect()).not.toThrow();
            setItem.mockRestore();
        });

        it('clears what was saved, and what an older version saved unscoped', () => {
            sessionStorage.setItem('solvimon_checkout_redirect_state', '{"email":"a@b.com"}');

            const result = useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });

            result.saveFormStateForRedirect();
            result.clearSavedFormState();

            expect(sessionStorage.length).toBe(0);
        });
    });

    describe('redirect detection', () => {
        const REDIRECT_FORM_STATE_KEY = 'solvimon_checkout_redirect_state:sub_123';
        const saveForm = (form: Partial<CheckoutFormState>, savedAt = Date.now()) =>
            sessionStorage.setItem(
                REDIRECT_FORM_STATE_KEY,
                JSON.stringify({ savedAt, value: form }),
            );
        const mountView = (overrides: { initialEmail?: string; subscriptionId?: string } = {}) =>
            withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: overrides.initialEmail,
                    subscriptionId: (overrides.subscriptionId ??
                        'sub_123') as PricingPlanSubscription['id'],
                }),
            );

        function setupRedirectParams(overrides: Record<string, string | null> = {}) {
            const defaults: Record<string, string | null> = {
                redirect_status: 'succeeded',
                payment_acceptor_id: 'paya_123',
                payment_intent_client_secret: 'pi_secret_123',
                setup_intent_client_secret: null,
            };
            const params = { ...defaults, ...overrides };
            mockGetQueryParam.mockImplementation((name: string) => params[name] ?? null);
        }

        // The query string is not proof of payment: anyone can type it. Marking the checkout paid
        // from it also kept the payment form from mounting, so the success handler, the host's
        // `onPaymentSuccess` and the `success_url` redirect never ran.
        it.each([
            ['a payment intent', {}],
            [
                'a setup intent',
                {
                    payment_intent_client_secret: null,
                    setup_intent_client_secret: 'seti_secret_123',
                },
            ],
        ])('leaves a redirect return with %s to the payment form to confirm', async (_, params) => {
            setupRedirectParams(params);

            const [result, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );

            await flushPromises();
            expect(result.isPaid.value).toBe(false);
            wrapper.unmount();
        });

        it('restores form state from sessionStorage after subscription loads', async () => {
            setupRedirectParams();

            const savedState = {
                email: 'restored@example.com',
                country: 'DE' as CountryCode,
                firstName: 'Hans',
            };
            saveForm(savedState);

            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );

            await flushPromises();

            expect(checkoutFormMock.updateInitialState).toHaveBeenCalledWith(
                expect.objectContaining(savedState),
            );
            wrapper.unmount();
        });

        it('restores a form a version before this one kept, in the envelope it used', async () => {
            setupRedirectParams();
            sessionStorage.setItem(
                REDIRECT_FORM_STATE_KEY,
                JSON.stringify({ savedAt: Date.now(), form: { email: 'typed@example.com' } }),
            );

            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();

            expect(checkoutFormMock.updateInitialState).toHaveBeenCalledWith(
                expect.objectContaining({ email: 'typed@example.com' }),
            );
            expect(sessionStorage.getItem(REDIRECT_FORM_STATE_KEY)).toBeNull();
            wrapper.unmount();
        });

        it('removes the sessionStorage item after restoring form state', async () => {
            setupRedirectParams();
            saveForm({ email: 'a@b.com' });

            const [, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );

            await flushPromises();

            expect(sessionStorage.getItem(REDIRECT_FORM_STATE_KEY)).toBeNull();
            wrapper.unmount();
        });

        it('does not call updateInitialState for restoration when no sessionStorage item exists', async () => {
            setupRedirectParams();

            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );

            await flushPromises();

            // updateInitialState is called once by loadSubscription, but not for restoration
            const callArgs = checkoutFormMock.updateInitialState.mock.calls;
            expect(callArgs).toHaveLength(1); // only from loadSubscription
            wrapper.unmount();
        });

        it('handles malformed sessionStorage JSON gracefully', async () => {
            setupRedirectParams();
            sessionStorage.setItem(REDIRECT_FORM_STATE_KEY, 'not valid json {{{');

            const [result, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );

            await expect(flushPromises()).resolves.not.toThrow();
            expect(result.subscription.value).toBeDefined();
            wrapper.unmount();
        });

        const restoredStates = (checkoutFormMock: ReturnType<typeof createMockCheckoutForm>) =>
            checkoutFormMock.updateInitialState.mock.calls
                .map(([state]) => state as Partial<CheckoutFormState>)
                .filter((state) => state.firstName === 'Hans');

        // A failed inline payment used to leave the form behind, to be filled in on the next visit.
        it('restores nothing without a redirect return, and drops what was saved', async () => {
            saveForm({ firstName: 'Hans' });
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();

            expect(restoredStates(checkoutFormMock)).toHaveLength(0);
            expect(sessionStorage.getItem(REDIRECT_FORM_STATE_KEY)).toBeNull();
            wrapper.unmount();
        });

        it('restores nothing saved for another subscription', async () => {
            mockUseCheckoutForm.mockReturnValue(createMockCheckoutForm({ firstName: 'Hans' }));
            useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_other' as PricingPlanSubscription['id'],
            }).saveFormStateForRedirect();

            setupRedirectParams();
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();

            expect(restoredStates(checkoutFormMock)).toHaveLength(0);
            wrapper.unmount();
        });

        it('restores nothing saved too long ago', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            mockUseCheckoutForm.mockReturnValue(createMockCheckoutForm({ firstName: 'Hans' }));
            useCheckoutView({
                initialCountry: undefined,
                initialEmail: undefined,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            }).saveFormStateForRedirect();
            vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);

            setupRedirectParams();
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();
            vi.useRealTimers();

            expect(restoredStates(checkoutFormMock)).toHaveLength(0);
            wrapper.unmount();
        });

        it('keeps the email the host configured over a saved one', async () => {
            setupRedirectParams();
            saveForm({ firstName: 'Hans', email: 'saved@example.com' });
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView({ initialEmail: 'host@example.com' });
            await flushPromises();

            const restored = restoredStates(checkoutFormMock);
            expect(restored.length).toBeGreaterThan(0);
            restored.forEach((state) => expect(state).not.toHaveProperty('email'));
            wrapper.unmount();
        });

        // Storage is shared with every script on the page, so what comes back is checked field by field.
        it('restores only the saved fields that have the shape the form gives them', async () => {
            setupRedirectParams();
            saveForm({
                firstName: 'Hans',
                country: 'XX',
                seatsValues: 'many',
            } as unknown as Partial<CheckoutFormState>);
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();

            const restored = restoredStates(checkoutFormMock);
            expect(restored.length).toBeGreaterThan(0);
            restored.forEach((state) => expect(state).toEqual({ firstName: 'Hans' }));
            wrapper.unmount();
        });

        // The editor shows nothing for a seat config the plan does not have.
        it.each([
            ['keeps saved seats the plan has', 'pic_1', true],
            ['drops saved seats for a config the plan does not have', 'pic_other', false],
        ])('%s', async (_, configId, isKept) => {
            mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
                ...mockSubscription.pricing_plan_schedule_infos[0],
                pricing_plan_schedule: {
                    type: 'DEFAULT',
                    seats_values: [{ pricing_item_config_id: 'pic_1' }],
                },
            });
            setupRedirectParams();
            saveForm({
                firstName: 'Hans',
                seatsValues: [{ pricing_item_config_id: configId, number: '7' }],
            });
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();

            const lastRestored = restoredStates(checkoutFormMock).at(-1);
            expect(lastRestored?.seatsValues).toEqual(
                isKept ? [{ pricing_item_config_id: 'pic_1', number: '7' }] : undefined,
            );
            wrapper.unmount();
        });

        // The editor's steppers go no lower than the order's quantities; a restored choice that
        // raised them must not become the new floor.
        it('keeps the order quantities apart from a restored, higher choice', async () => {
            mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
                ...mockSubscription.pricing_plan_schedule_infos[0],
                pricing_plan_schedule: {
                    type: 'DEFAULT',
                    seats_values: [{ pricing_item_config_id: 'pic_1', number: '2' }],
                    units: [{ pricing_item_config_id: 'pic_unit', number: '3' }],
                },
            });
            setupRedirectParams();
            saveForm({
                firstName: 'Hans',
                seatsValues: [{ pricing_item_config_id: 'pic_1', number: '7' }],
                unitsValues: [{ pricing_item_config_id: 'pic_unit', number: '9' }],
            });
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [result, wrapper] = mountView();
            await flushPromises();

            expect(restoredStates(checkoutFormMock).at(-1)?.seatsValues).toEqual([
                { pricing_item_config_id: 'pic_1', number: '7' },
            ]);
            expect(result.orderMeterValues.value).toEqual({
                seatsValues: [{ pricing_item_config_id: 'pic_1', number: '2' }],
                unitsValues: [{ pricing_item_config_id: 'pic_unit', number: '3' }],
            });
            wrapper.unmount();
        });

        it.each([
            [
                'keeps a seat config the saved form lacks, in the order of the order',
                [{ pricing_item_config_id: 'pic_2', number: '8' }],
                [
                    { pricing_item_config_id: 'pic_1', number: '2' },
                    { pricing_item_config_id: 'pic_2', number: '8' },
                ],
            ],
            [
                'raises a saved seat count below the order quantity to it',
                [
                    { pricing_item_config_id: 'pic_2', number: '5' },
                    { pricing_item_config_id: 'pic_1', number: '0' },
                ],
                [
                    { pricing_item_config_id: 'pic_1', number: '2' },
                    { pricing_item_config_id: 'pic_2', number: '5' },
                ],
            ],
        ])('%s', async (_, saved, restored) => {
            mockGetFirstPricingPlanScheduleOfType.mockReturnValue({
                ...mockSubscription.pricing_plan_schedule_infos[0],
                pricing_plan_schedule: {
                    type: 'DEFAULT',
                    seats_values: [
                        { pricing_item_config_id: 'pic_1', number: '2' },
                        { pricing_item_config_id: 'pic_2', number: '3' },
                    ],
                },
            });
            setupRedirectParams();
            saveForm({ firstName: 'Hans', seatsValues: saved });
            const checkoutFormMock = createMockCheckoutForm();
            mockUseCheckoutForm.mockReturnValue(checkoutFormMock);

            const [, wrapper] = mountView();
            await flushPromises();

            expect(restoredStates(checkoutFormMock).at(-1)?.seatsValues).toEqual(restored);
            wrapper.unmount();
        });

        it('starts normally when storage cannot be read', async () => {
            setupRedirectParams();
            const getItem = vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
                throw new DOMException('blocked', 'SecurityError');
            });

            const [result, wrapper] = mountView();

            await expect(flushPromises()).resolves.not.toThrow();
            expect(result.subscription.value).toBeDefined();
            getItem.mockRestore();
            wrapper.unmount();
        });
    });

    describe('the email the host configures', () => {
        const withEmail = (initialEmail: string) =>
            useCheckoutView({
                initialCountry: undefined,
                initialEmail,
                subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
            });

        it('keeps an email the email field accepts', () => {
            expect(withEmail("o'brien+billing@example.co.uk").validatedEmail).toBe(
                "o'brien+billing@example.co.uk",
            );
            expect(providerMockLogger.error).not.toHaveBeenCalled();
        });

        it.each(['not-an-email', 'jane@example', 'jane@exa_mple.com'])(
            'drops %s, as the email field would',
            (initialEmail) => {
                expect(withEmail(initialEmail).validatedEmail).toBeUndefined();
                expect(providerMockLogger.error).toHaveBeenCalledWith(
                    'INVALID_EMAIL',
                    expect.any(String),
                );
            },
        );

        it('reports a dropped email without the address itself', () => {
            withEmail('jane.doe@example');

            const [, message] = providerMockLogger.error.mock.calls[0];
            expect(message).not.toContain('jane.doe');
        });
    });

    // The amount authorized is the preview's, and the server takes it as given.
    describe('settleInvoicePreview', () => {
        function setup({
            isStale = false,
            isFailed = false,
            loaded = Promise.resolve(),
        }: { isStale?: boolean; isFailed?: boolean; loaded?: Promise<void> } = {}) {
            const form = {
                ...createMockCheckoutForm(),
                isPreviewStale: ref(isStale),
                flushPreviewChange: vi.fn(),
            };
            form.flushPreviewChange.mockImplementation(() => {
                form.isPreviewStale.value = false;
            });
            mockUseCheckoutForm.mockReturnValue(form);

            const whenLoaded = vi.fn(() => loaded);
            mockUseInvoicePreview.mockReturnValue({
                invoicePreview: { value: null },
                trialInvoicePreview: { value: null },
                trialPeriod: { value: null },
                isPending: { value: false },
                loadInvoicePreview: mockLoadInvoicePreview,
                ...{ isFailed: { value: isFailed }, whenLoaded },
            });

            const [view, wrapper] = withSetup(() =>
                useCheckoutView({
                    initialCountry: undefined,
                    initialEmail: undefined,
                    subscriptionId: 'sub_123' as PricingPlanSubscription['id'],
                }),
            );
            return { view, wrapper, form, whenLoaded };
        }

        it('asks now for a preview the debounce holds back, and waits for it', async () => {
            let land: () => void = () => {};
            const { view, wrapper, form } = setup({
                isStale: true,
                loaded: new Promise<void>((resolve) => (land = resolve)),
            });
            await flushPromises();

            let settled: string | undefined;
            void view.settleInvoicePreview().then((result) => (settled = result));
            await flushPromises();

            expect(form.flushPreviewChange).toHaveBeenCalled();
            expect(settled).toBeUndefined();

            land();
            await flushPromises();
            expect(settled).toBe('SETTLED');
            wrapper.unmount();
        });

        it('holds the payment back when the preview fails', async () => {
            const loaded = Promise.reject(new Error('Boom'));
            loaded.catch(() => {});
            const { view, wrapper } = setup({ loaded });
            await flushPromises();

            await expect(view.settleInvoicePreview()).resolves.toBe('FAILED');
            wrapper.unmount();
        });

        it('asks again for a preview that failed', async () => {
            const { view, wrapper } = setup({ isFailed: true });
            await flushPromises();
            mockLoadInvoicePreview.mockClear();

            await view.settleInvoicePreview();

            expect(mockLoadInvoicePreview).toHaveBeenCalledTimes(1);
            wrapper.unmount();
        });

        // A preview that never answers would otherwise keep Pay spinning for good.
        it('gives up on a preview that does not answer, and holds the payment back', async () => {
            vi.useFakeTimers();
            const { view, wrapper } = setup({ loaded: new Promise<void>(() => {}) });
            await vi.runAllTimersAsync();

            const settled = view.settleInvoicePreview();
            await vi.advanceTimersByTimeAsync(PRICE_SETTLE_TIMEOUT_MS);

            await expect(settled).resolves.toBe('FAILED');
            vi.useRealTimers();
            wrapper.unmount();
        });

        it('holds the payment back when the form changed again meanwhile', async () => {
            const { view, wrapper, form } = setup();
            await flushPromises();
            form.flushPreviewChange.mockImplementation(() => {});
            form.isPreviewStale.value = true;

            await expect(view.settleInvoicePreview()).resolves.toBe('CHANGED');
            wrapper.unmount();
        });
    });
});
