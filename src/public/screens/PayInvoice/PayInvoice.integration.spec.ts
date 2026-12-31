import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, nextTick, ref } from 'vue';
import type { Invoice, PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import PayInvoice from './PayInvoice.vue';
import { ApiError } from '@/services/apiError';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';
import {
    createPaymentMethodOptionEntry,
    createPaymentMethodOptionsResponseWithoutOptions,
} from '@/test-utils/paymentMethodOptionsFixture';

// ─── Adyen SDK mocks ──────────────────────────────────────────────────────────

const { mockAdyenCheckout, MockDropIn } = vi.hoisted(() => {
    const mockDropInInstance = {
        unmount: vi.fn(),
        submit: vi.fn(),
        handleAction: vi.fn(),
    };
    const MockDropIn = vi.fn().mockImplementation((_checkoutInstance, _config) => ({
        mount: vi.fn().mockReturnValue(mockDropInInstance),
    }));
    const mockAdyenCheckout = vi.fn().mockImplementation((_config) => Promise.resolve({}));
    return { mockAdyenCheckout, MockDropIn };
});

vi.mock('@adyen/adyen-web', () => ({
    AdyenCheckout: mockAdyenCheckout,
    Dropin: MockDropIn,
    Card: vi.fn(),
    Bancontact: vi.fn(),
    Ach: vi.fn(),
    AmazonPay: vi.fn(),
    ApplePay: vi.fn(),
    BcmcMobile: vi.fn(),
    BacsDirectDebit: vi.fn(),
    CashAppPay: vi.fn(),
    EPS: vi.fn(),
    GooglePay: vi.fn(),
    Klarna: vi.fn(),
    PayByBank: vi.fn(),
    PayPal: vi.fn(),
    SepaDirectDebit: vi.fn(),
    Trustly: vi.fn(),
    Twint: vi.fn(),
    PayByBankUS: vi.fn(),
    Redirect: vi.fn(),
}));

vi.mock('@adyen/adyen-web/styles/adyen.css?inline', () => ({ default: '' }));

// ─── Service mocks ────────────────────────────────────────────────────────────

const mockAuthorizePayment = vi.fn();
const mockGetPaymentDetails = vi.fn();
const mockChargeStoredPaymentMethod = vi.fn();
const mockTokenizePaymentMethod = vi.fn();

vi.mock('@/services/payments', () => ({
    createPaymentsService: () => ({
        authorizePayment: mockAuthorizePayment,
        getPaymentDetails: mockGetPaymentDetails,
        chargeStoredPaymentMethod: mockChargeStoredPaymentMethod,
    }),
}));

vi.mock('@/services/paymentMethods', () => ({
    createPaymentMethodsService: () => ({
        tokenizePaymentMethod: mockTokenizePaymentMethod,
    }),
}));

// ─── Provider mocks ───────────────────────────────────────────────────────────

const mockLogger = {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    capture: vi.fn(),
};

vi.mock('@/components/providers', () => ({
    useLogger: () => mockLogger,
}));

vi.mock(
    '@/components/providers/ExperimentalFeatureProvider/composables/useExperimentalFeature',
    () => ({ useExperimentalFeature: () => ref(null) }),
);

// Its own spec covers what it renders.
vi.mock('@/components/invoices/InvoiceOrderSummary/InvoiceOrderSummary.vue', () => ({
    default: defineComponent({
        name: 'InvoiceOrderSummary',
        props: { invoice: Object, isPaid: Boolean },
        template: '<div data-testid="invoice-summary" />',
    }),
}));

// ─── UI library mock ──────────────────────────────────────────────────────────

vi.mock('@solvimon/solvimon-ui', async () => {
    const actual =
        await vi.importActual<typeof import('@solvimon/solvimon-ui')>('@solvimon/solvimon-ui');
    const { mockUseIntl } = await import('@/test-utils/useIntlMock');
    return {
        ...actual,
        useIntl: () => ({ ...mockUseIntl(), locale: 'en-US' }),
        formatAmount: (amount: { currency: string; quantity: string }) =>
            `${amount.currency} ${amount.quantity}`,
        InvoiceHeader: defineComponent({
            name: 'InvoiceHeader',
            props: { showDownloadButton: Boolean },
            template: '<div data-testid="invoice-header" />',
        }),
        InvoiceSummary: defineComponent({
            name: 'InvoiceSummary',
            template: '<div data-testid="invoice-summary" />',
        }),
        ErrorNotification: defineComponent({
            name: 'ErrorNotification',
            props: { title: String },
            template: '<div role="alert">{{ title }}</div>',
        }),
        PaymentMethod: defineComponent({
            name: 'PaymentMethod',
            props: { paymentMethod: Object },
            template: '<div data-testid="stored-payment-method" />',
        }),
    };
});

// ─── Test fixtures ────────────────────────────────────────────────────────────

const mockPaymentMethodOptions: PaymentMethodOptionsResponse = [
    createPaymentMethodOptionEntry({ paymentAcceptorId: 'pa_123' }),
];

const paymentMethodOptionsWithoutOptions = createPaymentMethodOptionsResponseWithoutOptions({
    paymentAcceptorId: 'pa_123',
});

const mockInvoice = {
    id: 'inv_123',
    invoice_number: 'INV-001',
    billing_entity: { legal_name: 'AIAIAI B.V.' },
    customer: {
        id: 'cus_123',
        email: 'customer@example.com',
        reference: 'CUS-001',
        type: 'INDIVIDUAL',
        individual: { registered_address: { country: 'NL' } },
    },
    open_invoice_amount: { currency: 'EUR', quantity: '99.00' },
    tax_summary: {
        total_amount: { currency: 'EUR', quantity: '99.00' },
        base_amount: { currency: 'EUR', quantity: '81.82' },
        tax_amount: { currency: 'EUR', quantity: '17.18' },
        country_code: 'NL',
    },
    paid: false,
    status: 'FINAL',
} as unknown as Invoice;

const amount = { currency: 'EUR', quantity: '99.00' };

// ─── Helpers ──────────────────────────────────────────────────────────────────

beforeAll(async () => {
    await import('@/components/payments/PaymentIntegrationFormAdyen/PaymentIntegrationFormAdyen.vue');
});

async function waitForAdyenMount() {
    await flushPromises();
    await nextTick();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Drives the drop-in's submit the way Adyen does once the customer has pressed pay. */
async function submitThroughDropIn() {
    const [checkoutConfig] = mockAdyenCheckout.mock.calls[0];

    await checkoutConfig.onSubmit(
        {
            data: {
                paymentMethod: { type: 'scheme' },
                riskData: {},
                browserInfo: {},
            },
        },
        {},
        { resolve: vi.fn(), reject: vi.fn() },
    );
    await flushPromises();
}

/** Hears the `solvimon-payment-succeeded` of every mounted screen. */
const paymentSucceeded = vi.fn();

const mountComponent = (props: Record<string, unknown> = {}) => {
    const host = document.createElement('div');
    host.addEventListener('solvimon-payment-succeeded', (event) => paymentSucceeded(event.detail));

    return mount(PayInvoice, {
        props: {
            isLoading: false,
            invoice: mockInvoice,
            amount,
            countryCode: 'NL',
            paymentMethodOptions: mockPaymentMethodOptions,
            configuration: { invoiceId: 'inv_123' },
            handleSuccessRedirect: vi.fn(),
            ...props,
        },
        global: {
            stubs: { teleport: true },
            provide: {
                [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                    hostRef: ref(host),
                    customElementName: 'solvimon-pay-invoice',
                },
            },
        },
    });
};

const challenge = {
    status: 'ACTION_REQUIRED',
    action: {
        payment_gateway_variant: 'ADYEN',
        method: 'GET',
        url: 'https://adyen.test/3ds',
        data: {},
        adyen: {
            result_code: 'ChallengeShopper',
            action_type: 'threeDS2',
            payment_method_type: 'scheme',
        },
    },
};

type Handlers = {
    onSubmit: (state: unknown, component: unknown, actions: unknown) => Promise<void> | void;
    onPaymentFailed: (data: unknown) => void;
    onError: (data: unknown) => void;
};

const handlersOf = (index: number) => mockAdyenCheckout.mock.calls[index]![0] as Handlers;

async function submitThrough(index: number) {
    await handlersOf(index).onSubmit(
        { data: { paymentMethod: { type: 'scheme' }, riskData: {}, browserInfo: {} } },
        {},
        { resolve: vi.fn(), reject: vi.fn() },
    );
    await flushPromises();
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('PayInvoice', () => {
    beforeEach(async () => {
        await waitForAdyenMount();

        vi.clearAllMocks();
    });

    it('shows only skeletons while loading', () => {
        const wrapper = mountComponent({ isLoading: true, invoice: undefined });

        expect(wrapper.find('[data-testid="invoice-summary"]').exists()).toBe(false);
        expect(wrapper.text()).toBe('');
    });

    it('shows a success card when the invoice is already paid', () => {
        const paidInvoice = { ...mockInvoice, paid: true } as unknown as Invoice;
        const wrapper = mountComponent({ invoice: paidInvoice });

        expect(wrapper.text()).toContain('Thank you for your payment!');
        expect(wrapper.text()).toContain('EUR 99.00');
    });

    it.each(['PAID', 'OVERPAID'])(
        'shows a success card and no pay button for payment status %s while paid is still false',
        (paymentStatus) => {
            const invoice = {
                ...mockInvoice,
                paid: false,
                payment_status: paymentStatus,
            } as unknown as Invoice;
            const wrapper = mountComponent({ invoice });

            expect(wrapper.text()).toContain('Thank you for your payment!');
            expect(wrapper.findComponent({ name: 'PayButton' }).exists()).toBe(false);
        },
    );

    it.each([
        ['a draft', { status: 'DRAFT' }, 'It can be paid once it has been issued.'],
        ['a credit invoice', { type: 'CREDIT' }, 'A credit note has nothing to pay.'],
        [
            'an invoice with nothing left open',
            { open_invoice_amount: { currency: 'EUR', quantity: '0.00' } },
            'This invoice has no amount left open.',
        ],
        ['a voided invoice', { status: 'VOID' }, 'It is no longer open for payment.'],
        [
            'an external invoice',
            { type: 'EXTERNAL', payment_status: 'UNPAID' },
            'It was sent from another billing system.',
        ],
        [
            'a partly paid external invoice',
            {
                type: 'EXTERNAL',
                payment_status: 'PARTIALLY_PAID',
                open_invoice_amount: { currency: 'EUR', quantity: '40.00' },
            },
            'It was sent from another billing system.',
        ],
        [
            'an external credit note',
            {
                type: 'EXTERNAL_CREDIT',
                open_invoice_amount: { currency: 'EUR', quantity: '-60.50' },
            },
            'A credit note has nothing to pay.',
        ],
    ])('says why %s cannot be paid instead of offering a payment', async (_, change, reason) => {
        const wrapper = mountComponent({
            invoice: { ...mockInvoice, ...change } as unknown as Invoice,
        });
        await flushPromises();

        expect(wrapper.get('[data-testid="invoice-not-payable"]').text()).toContain(reason);
        expect(wrapper.findComponent({ name: 'PaymentIntegrationForm' }).exists()).toBe(false);
        expect(wrapper.findComponent({ name: 'PayButton' }).exists()).toBe(false);
    });

    it.each([
        ['a voided invoice', { status: 'VOID' }, true],
        [
            'an external invoice with its original file',
            { type: 'EXTERNAL', external: { document_id: 'docu_1' } },
            true,
        ],
        ['an external invoice without a file', { type: 'EXTERNAL', external: {} }, false],
        [
            'an external credit note with its original file',
            { type: 'EXTERNAL_CREDIT', external: { document_id: 'docu_1' } },
            true,
        ],
        ['an external credit note without a file', { type: 'EXTERNAL_CREDIT' }, false],
    ])('offers the download of %s: %s', async (_, change, isOffered) => {
        const wrapper = mountComponent({
            invoice: { ...mockInvoice, ...change } as unknown as Invoice,
            downloadService: vi.fn(),
        });
        await flushPromises();

        expect(
            wrapper.get('[data-testid="invoice-not-payable"]').text().includes('Download invoice'),
        ).toBe(isOffered);
        expect(wrapper.getComponent({ name: 'InvoiceHeader' }).props('showDownloadButton')).toBe(
            isOffered,
        );
    });

    it('shows an error card when the invoice fails to load', () => {
        const wrapper = mountComponent({ invoice: undefined, error: new Error('Network error') });

        expect(wrapper.text()).toContain('Something went wrong');
    });

    it('mounts the Adyen drop-in when all required data is available', async () => {
        mountComponent();
        await waitForAdyenMount();

        expect(mockAdyenCheckout).toHaveBeenCalledOnce();
        expect(MockDropIn).toHaveBeenCalledOnce();
    });

    it('does not mount the Adyen drop-in when the invoice is missing', async () => {
        mountComponent({ invoice: undefined });
        await waitForAdyenMount();

        expect(MockDropIn).not.toHaveBeenCalled();
    });

    it('does not mount the Adyen drop-in when countryCode is missing', async () => {
        mountComponent({ countryCode: undefined });
        await waitForAdyenMount();

        expect(MockDropIn).not.toHaveBeenCalled();
    });

    it('says how payments are secured under the pay button, as the checkout does', () => {
        const wrapper = mountComponent();
        const kpi = wrapper.findComponent({ name: 'SecurePaymentsKPI' });

        expect(kpi.exists()).toBe(true);
        expect(kpi.props('paymentMethodOptions')).toEqual(mockPaymentMethodOptions);
    });

    it('renders the invoice summary when an invoice is provided', () => {
        const wrapper = mountComponent();

        expect(wrapper.find('[data-testid="invoice-summary"]').exists()).toBe(true);
    });

    it('renders the pay button as disabled when no payment method is selected', () => {
        const wrapper = mountComponent();

        expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    });

    it('enables the pay button after the drop-in emits a payment method selection', async () => {
        const wrapper = mountComponent();
        await waitForAdyenMount();

        const [, dropInConfig] = MockDropIn.mock.calls[0];
        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await nextTick();

        expect(wrapper.find('button').attributes('disabled')).toBeUndefined();
    });

    it('shows the unavailable state for an entry whose integration names no gateway', async () => {
        const optionsWithNoVariant = [
            {
                ...mockPaymentMethodOptions[0],
                integration: {
                    ...mockPaymentMethodOptions[0].integration,
                    payment_gateway: undefined,
                },
            },
        ];
        const wrapper = mountComponent({ paymentMethodOptions: optionsWithNoVariant });
        await waitForAdyenMount();

        expect(wrapper.find('[data-testid="payment-methods-unavailable"]').exists()).toBe(true);
        expect(MockDropIn).not.toHaveBeenCalled();
    });

    describe('when the options entry arrives without its options array', () => {
        const mountWithoutOptions = (props: Record<string, unknown> = {}) =>
            mountComponent({ paymentMethodOptions: paymentMethodOptionsWithoutOptions, ...props });

        it('never mounts a drop-in that would have no payment methods in it', async () => {
            mountWithoutOptions();
            await waitForAdyenMount();

            expect(MockDropIn).not.toHaveBeenCalled();
            expect(mockAdyenCheckout).not.toHaveBeenCalled();
        });

        it('says the invoice cannot be paid online instead of leaving the region blank', async () => {
            const wrapper = mountWithoutOptions();
            await waitForAdyenMount();

            expect(wrapper.find('[data-testid="payment-methods-unavailable"]').exists()).toBe(true);
            expect(wrapper.text()).toContain('This invoice cannot be paid online');
            expect(wrapper.text()).not.toContain('Payment methods');
        });

        it('names the seller and offers the invoice download, and never a retry', async () => {
            const wrapper = mountWithoutOptions({ downloadService: vi.fn() });
            await waitForAdyenMount();

            expect(wrapper.text()).toContain('AIAIAI B.V.');
            expect(wrapper.text()).toContain('Download invoice');
            expect(wrapper.text()).not.toContain('Try again');
        });

        it('keeps the header, without a download, when there is no download service', async () => {
            const wrapper = mountWithoutOptions();
            await waitForAdyenMount();

            const header = wrapper.findComponent({ name: 'InvoiceHeader' });
            expect(header.exists()).toBe(true);
            expect(header.props('showDownloadButton')).toBe(false);
            expect(wrapper.text()).not.toContain('Download invoice');
        });

        it('downloads the invoice when that is pressed', async () => {
            const downloadService = vi.fn().mockResolvedValue(undefined);
            const wrapper = mountWithoutOptions({ downloadService });
            await waitForAdyenMount();

            await wrapper
                .get('[data-testid="payment-methods-unavailable"] button')
                .trigger('click');

            expect(downloadService).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'inv_123', invoice_number: 'INV-001' }),
            );
        });

        it('drops the pay button, which could only ever have been dead', async () => {
            const wrapper = mountWithoutOptions();
            await waitForAdyenMount();

            expect(wrapper.findComponent({ name: 'PayButton' }).exists()).toBe(false);
        });

        it('reports it grouped by payment acceptor, with the ids needed to chase it', async () => {
            mountWithoutOptions();
            await waitForAdyenMount();

            expect(mockLogger.error).toHaveBeenCalledWith(
                'NO_PAYMENT_METHODS_AVAILABLE',
                expect.any(String),
                expect.objectContaining({
                    fingerprint: ['NO_PAYMENT_METHODS_AVAILABLE', 'pa_123'],
                    paymentAcceptorIds: ['pa_123'],
                    integrationIds: ['int_123'],
                    invoiceId: 'inv_123',
                }),
            );
        });
    });

    it('warns of the scope, and reports no error, when it hides every option', async () => {
        mountComponent({ paymentMethodOptions: [], hasOptionsHiddenByScope: true });
        await flushPromises();

        expect(mockLogger.error).not.toHaveBeenCalled();
        expect(mockLogger.warn).toHaveBeenCalledExactlyOnceWith(
            'PORTAL_SCOPE_DENIED',
            expect.any(String),
            { invoiceId: 'inv_123' },
        );
    });

    it('reports no missing payment methods for an invoice the API takes no payment on', async () => {
        mountComponent({
            invoice: { ...mockInvoice, type: 'CREDIT' } as unknown as Invoice,
            paymentMethodOptions: [],
        });
        await flushPromises();

        expect(mockLogger.error).not.toHaveBeenCalled();
    });

    it('shows the loading skeleton rather than the unavailable state while options are still out', async () => {
        const wrapper = mountComponent({
            isLoading: true,
            paymentMethodOptions: [],
        });
        await waitForAdyenMount();

        expect(wrapper.find('[data-testid="payment-methods-unavailable"]').exists()).toBe(false);
        expect(mockLogger.error).not.toHaveBeenCalled();
    });

    describe('storing the payment method', () => {
        const STORE_CHECKBOX = '#pay-invoice-store-payment-method';

        beforeEach(() => {
            mockAuthorizePayment.mockResolvedValue({
                status: 'SUCCESS',
                payment: { result: 'AUTHORIZED' },
            });
        });

        it('offers to save the payment method, ticked, alongside the drop-in', async () => {
            const wrapper = mountComponent();
            await waitForAdyenMount();

            expect(wrapper.text()).toContain('Save this payment method for future payments');
            expect((wrapper.get(STORE_CHECKBOX).element as HTMLInputElement).checked).toBe(true);
        });

        it('pays and stores the method in the one call while the box stays ticked', async () => {
            mountComponent();
            await waitForAdyenMount();

            await submitThroughDropIn();

            expect(mockAuthorizePayment).toHaveBeenCalledTimes(1);
            expect(mockAuthorizePayment).toHaveBeenCalledWith(
                expect.objectContaining({
                    adyen: expect.objectContaining({ store_payment_method: true }),
                }),
            );
        });

        it('pays without storing the method once the box is unticked', async () => {
            const wrapper = mountComponent();
            await waitForAdyenMount();

            await wrapper.get(STORE_CHECKBOX).setValue(false);
            await submitThroughDropIn();

            expect(mockAuthorizePayment).toHaveBeenCalledTimes(1);
            expect(mockAuthorizePayment).toHaveBeenCalledWith(
                expect.objectContaining({
                    adyen: expect.objectContaining({ store_payment_method: false }),
                }),
            );
        });
    });

    it('tells the host the invoice is paid when the Adyen drop-in completes a payment', async () => {
        mountComponent();
        await waitForAdyenMount();

        const [checkoutConfig] = mockAdyenCheckout.mock.calls[0];
        checkoutConfig.onPaymentCompleted({}, { unmount: vi.fn() });
        await nextTick();

        expect(paymentSucceeded).toHaveBeenCalledExactlyOnceWith({
            componentName: 'solvimon-pay-invoice',
            invoiceId: 'inv_123',
        });
    });

    // A redirect return emitted success without the screen noticing, so "Pay" stayed enabled on an
    // invoice the customer had just paid.
    it('stops offering payment and reloads the invoice once a payment succeeds', async () => {
        const refresh = vi.fn().mockResolvedValue(undefined);
        const wrapper = mountComponent({ refresh });
        await waitForAdyenMount();

        const [checkoutConfig] = mockAdyenCheckout.mock.calls[0];
        checkoutConfig.onPaymentCompleted({}, { unmount: vi.fn() });
        await flushPromises();

        expect(refresh).toHaveBeenCalledOnce();
        expect(wrapper.text()).toContain('Thank you for your payment!');
        expect(wrapper.findComponent({ name: 'PayButton' }).exists()).toBe(false);
    });

    it('keeps the pay button off while the outcome of a payment is unconfirmed', async () => {
        mockAuthorizePayment.mockRejectedValue(new TypeError('Failed to fetch'));
        const wrapper = mountComponent();
        await waitForAdyenMount();

        const [, dropInConfig] = MockDropIn.mock.calls[0];
        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await submitThroughDropIn();

        expect(wrapper.text()).toContain('Payment not confirmed yet');
        expect(
            wrapper.findComponent({ name: 'PayButton' }).find('button').attributes('disabled'),
        ).toBeDefined();
    });

    describe('returning from an Adyen redirect', () => {
        beforeEach(() => {
            window.history.replaceState(
                {},
                '',
                '/?redirectResult=res_1&payment_acceptor_id=pa_123',
            );
        });

        afterEach(() => {
            window.history.replaceState({}, '', '/');
        });

        it('settles a successful return once and stops offering payment', async () => {
            mockGetPaymentDetails.mockResolvedValue({ payment_status: 'SUCCESS' });
            const refresh = vi.fn().mockResolvedValue(undefined);

            const wrapper = mountComponent({ refresh });
            await waitForAdyenMount();

            expect(paymentSucceeded).toHaveBeenCalledExactlyOnceWith({
                componentName: 'solvimon-pay-invoice',
                invoiceId: 'inv_123',
            });
            expect(refresh).toHaveBeenCalledOnce();
            expect(MockDropIn).not.toHaveBeenCalled();
            expect(wrapper.text()).toContain('Thank you for your payment!');
            expect(wrapper.findComponent({ name: 'PayButton' }).exists()).toBe(false);
        });

        it('keeps reading as paid when the reloaded invoice has not caught up yet', async () => {
            mockGetPaymentDetails.mockResolvedValue({ payment_status: 'SUCCESS' });
            const wrapper = mountComponent({ refresh: vi.fn().mockResolvedValue(undefined) });
            await waitForAdyenMount();

            await wrapper.setProps({ invoice: { ...mockInvoice } });
            await flushPromises();

            expect(wrapper.text()).toContain('Thank you for your payment!');
            expect(wrapper.findComponent({ name: 'PayButton' }).exists()).toBe(false);
        });

        // PayInvoice says nothing itself on a failure; the form's card is all the customer gets.
        it('tells the customer a refused return did not go through', async () => {
            mockGetPaymentDetails.mockResolvedValue({ payment_status: 'REFUSED' });
            const wrapper = mountComponent();
            await waitForAdyenMount();

            expect(MockDropIn).toHaveBeenCalledOnce();
            expect(wrapper.text()).toContain('Payment failed');
        });
    });

    // Enter in a card field pays without the button, which then stayed live for a second payment.
    it('holds the pay button while a payment the drop-in started is on its way', async () => {
        mockAuthorizePayment.mockReturnValue(new Promise(() => {}));
        const wrapper = mountComponent();
        await waitForAdyenMount();

        const [, dropInConfig] = MockDropIn.mock.calls[0];
        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await submitThroughDropIn();

        expect(
            wrapper.findComponent({ name: 'PayButton' }).find('button').attributes('disabled'),
        ).toBeDefined();
    });

    // Adyen draws a 3DS challenge inside the form; held, the customer could not click it.
    it('leaves the form within reach while the customer completes a challenge', async () => {
        mockAuthorizePayment.mockResolvedValue({
            status: 'ACTION_REQUIRED',
            action: {
                payment_gateway_variant: 'ADYEN',
                method: 'GET',
                url: 'https://adyen.test/3ds',
                data: {},
                adyen: {
                    result_code: 'ChallengeShopper',
                    action_type: 'threeDS2',
                    payment_method_type: 'scheme',
                },
            },
        });
        const wrapper = mountComponent();
        await waitForAdyenMount();

        const [, dropInConfig] = MockDropIn.mock.calls[0];
        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await wrapper.findComponent({ name: 'PayButton' }).find('button').trigger('click');
        await submitThroughDropIn();

        expect(wrapper.find('.pointer-events-none').exists()).toBe(false);
        expect(
            wrapper.findComponent({ name: 'PayButton' }).find('button').attributes('disabled'),
        ).toBeDefined();
    });
});

describe('PayInvoice around a 3DS challenge', () => {
    const isHeld = (wrapper: ReturnType<typeof mountComponent>) =>
        wrapper.find('.pointer-events-none').exists();
    const payButton = (wrapper: ReturnType<typeof mountComponent>) =>
        wrapper.findComponent({ name: 'PayButton' }).find('button');

    async function intoChallenge() {
        mockAuthorizePayment.mockResolvedValueOnce(challenge);
        const wrapper = mountComponent();
        await waitForAdyenMount();
        const [, dropInConfig] = MockDropIn.mock.calls[0];
        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await payButton(wrapper).trigger('click');
        await submitThrough(0);
        expect(isHeld(wrapper)).toBe(false);
        expect(payButton(wrapper).attributes('disabled')).toBeDefined();
        return wrapper;
    }

    beforeEach(async () => {
        await waitForAdyenMount();
        vi.clearAllMocks();
        // A form per acceptor builds its own drop-in, which an arrow implementation cannot be.
        // `setStatus` is what a submit turned down by another form calls.
        MockDropIn.mockImplementation(function Dropin() {
            const dropIn = { unmount: vi.fn(), submit: vi.fn(), setStatus: vi.fn() };
            return { mount: vi.fn().mockReturnValue(dropIn) };
        });
    });

    it.each([
        ['a refused challenge', () => handlersOf(0).onPaymentFailed({ resultCode: 'Refused' })],
        ['a closed wallet sheet', () => handlersOf(0).onError({ name: 'CANCEL' })],
    ])('holds the form again for the next payment after %s', async (_, end) => {
        const wrapper = await intoChallenge();

        end();
        await flushPromises();
        expect(isHeld(wrapper)).toBe(false);
        expect(payButton(wrapper).attributes('disabled')).toBeUndefined();

        mockAuthorizePayment.mockReturnValueOnce(new Promise(() => {}));
        await payButton(wrapper).trigger('click');
        await submitThrough(0);

        expect(isHeld(wrapper)).toBe(true);
    });

    it('holds nothing open after an unconfirmed challenge, and leaves pay off', async () => {
        mockGetPaymentDetails.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const wrapper = await intoChallenge();
        const { onAdditionalDetails } = handlersOf(0) as unknown as {
            onAdditionalDetails: (s: unknown, c: unknown, a: unknown) => void;
        };

        onAdditionalDetails(
            { data: { details: { threeDSResult: 'x' } } },
            {},
            { resolve: vi.fn() },
        );
        await flushPromises();

        expect(isHeld(wrapper)).toBe(false);
        expect(payButton(wrapper).attributes('disabled')).toBeDefined();
    });

    it('takes no second payment from Enter in the same drop-in during the challenge', async () => {
        await intoChallenge();

        await submitThrough(0);

        expect(mockAuthorizePayment).toHaveBeenCalledTimes(1);
    });

    // Released for the challenge, the wrapper also releases every other gateway form inside it.
    // A second Adyen acceptor's own submit (Enter in its card fields, its PayPal button) passes its
    // own in-flight guard, and the screen's validation does not look at pending.
    it('takes no payment from another acceptor while a challenge is up', async () => {
        mockAuthorizePayment.mockResolvedValueOnce(challenge);
        mockAuthorizePayment.mockReturnValueOnce(new Promise(() => {}));
        const acceptor = (id: string) =>
            createPaymentMethodOptionEntry({ paymentAcceptorId: id, integrationId: `int_${id}` });
        const wrapper = mountComponent({ paymentMethodOptions: [acceptor('pa_1')] });
        await waitForAdyenMount();
        // Added once the first is built: two forms importing the mocked SDK at once never settle.
        await wrapper.setProps({ paymentMethodOptions: [acceptor('pa_1'), acceptor('pa_2')] });
        await waitForAdyenMount();
        expect(mockAdyenCheckout).toHaveBeenCalledTimes(2);
        const [, dropInConfig] = MockDropIn.mock.calls[0];
        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await payButton(wrapper).trigger('click');
        const [first] = mockAdyenCheckout.mock.calls.map(([config]) => config as Handlers);
        await first!.onSubmit(
            { data: { paymentMethod: { type: 'scheme' }, riskData: {}, browserInfo: {} } },
            {},
            { resolve: vi.fn(), reject: vi.fn() },
        );
        await flushPromises();
        expect(isHeld(wrapper)).toBe(false);

        await submitThrough(1);

        expect(mockAuthorizePayment).toHaveBeenCalledTimes(1);
    });
});

describe('PayInvoice with stored payment methods', () => {
    const storedCard = (overrides: Record<string, unknown> = {}) => ({
        id: 'pmet_4242',
        type: 'CARD',
        status: 'ACTIVE',
        is_default: false,
        customer_id: 'cus_123',
        integration_id: 'int_123',
        card: { brand: 'VISA', last_four_digits: '4242' },
        ...overrides,
    });

    const payButton = (wrapper: ReturnType<typeof mountComponent>) =>
        wrapper.findComponent({ name: 'PayButton' });

    const storedSelector = (wrapper: ReturnType<typeof mountComponent>) =>
        wrapper.findComponent({ name: 'PaymentMethodSelector' });

    beforeEach(async () => {
        await waitForAdyenMount();
        vi.clearAllMocks();
        mockChargeStoredPaymentMethod.mockResolvedValue({
            status: 'SUCCESS',
            payment: { result: 'AUTHORIZED' },
        });
    });

    it('lists the stored methods above an "or" and the form to pay with a new one', () => {
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });

        expect(wrapper.text()).toContain('Your payment methods');
        expect(wrapper.text()).toContain('or');
        expect(wrapper.text()).toContain('Pay with a new payment method');
        expect(storedSelector(wrapper).props('paymentMethods')).toHaveLength(1);
    });

    it('offers only the methods stored on a gateway this invoice can be paid through', () => {
        const wrapper = mountComponent({
            paymentMethods: [
                storedCard(),
                storedCard({ id: 'pmet_stripe', integration_id: 'int_stripe' }),
            ],
        });

        expect(
            storedSelector(wrapper)
                .props('paymentMethods')
                .map(({ id }: { id: string }) => id),
        ).toEqual(['pmet_4242']);
    });

    it('keeps the screen as it was for a customer with nothing stored', async () => {
        const wrapper = mountComponent({ paymentMethods: [] });
        await waitForAdyenMount();

        expect(wrapper.text()).not.toContain('Your payment methods');
        expect(MockDropIn.mock.calls[0]![1].openFirstPaymentMethod).toBe(true);
    });

    it('opens on the default method, so paying is one click', () => {
        const wrapper = mountComponent({
            paymentMethods: [storedCard(), storedCard({ id: 'pmet_1111', is_default: true })],
        });

        expect(storedSelector(wrapper).props('modelValue')).toBe('pmet_1111');
        expect(payButton(wrapper).props('disabled')).toBe(false);
    });

    it('opens on the first stored method when none is the default', () => {
        const wrapper = mountComponent({
            paymentMethods: [storedCard(), storedCard({ id: 'pmet_1111' })],
        });

        expect(storedSelector(wrapper).props('modelValue')).toBe('pmet_4242');
    });

    it('opens on the only stored method, and names it on the pay button', () => {
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });

        expect(storedSelector(wrapper).props('modelValue')).toBe('pmet_4242');
        expect(payButton(wrapper).text()).toBe('Pay EUR 99.00 with Visa •••• 4242');
    });

    it('leaves the drop-in closed, so it cannot take the selection over', async () => {
        mountComponent({ paymentMethods: [storedCard()] });
        await waitForAdyenMount();

        expect(MockDropIn.mock.calls[0]![1].openFirstPaymentMethod).toBe(false);
    });

    it('charges the invoice to the selected stored method', async () => {
        const refresh = vi.fn().mockResolvedValue(undefined);
        const wrapper = mountComponent({ paymentMethods: [storedCard()], refresh });

        await payButton(wrapper).trigger('click');
        await flushPromises();

        expect(mockChargeStoredPaymentMethod).toHaveBeenCalledWith({
            paymentAcceptorId: 'pa_123',
            customerId: 'cus_123',
            paymentMethodId: 'pmet_4242',
            invoiceId: 'inv_123',
            amount,
        });
        expect(mockAuthorizePayment).not.toHaveBeenCalled();
        expect(paymentSucceeded).toHaveBeenCalledExactlyOnceWith({
            componentName: 'solvimon-pay-invoice',
            invoiceId: 'inv_123',
        });
        expect(refresh).toHaveBeenCalledOnce();
        expect(wrapper.text()).toContain('Thank you for your payment!');
    });

    it('logs which acceptors the invoice has and which were offered when a charge fails', async () => {
        const declined = new ApiError({ statusCode: 400 });
        mockChargeStoredPaymentMethod.mockRejectedValue(declined);
        const wrapper = mountComponent({
            paymentMethods: [storedCard()],
            invoice: { ...mockInvoice, payment_acceptor_ids: ['pa_other'] },
        });

        await payButton(wrapper).trigger('click');
        await flushPromises();

        expect(mockLogger.error).toHaveBeenCalledWith(
            'PAYMENT_AUTHORIZATION_FAILED',
            expect.any(String),
            expect.objectContaining({
                paymentAcceptorId: 'pa_123',
                invoicePaymentAcceptorIds: ['pa_other'],
                offeredPaymentAcceptorIds: ['pa_123'],
            }),
            declined,
        );
    });

    it('says so when the charge fails, and lets the customer try again', async () => {
        mockChargeStoredPaymentMethod.mockRejectedValue(new ApiError({ statusCode: 400 }));
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });

        await payButton(wrapper).trigger('click');
        await flushPromises();

        expect(wrapper.find('.sv-pay-invoice__stored-payment-error').exists()).toBe(true);
        expect(payButton(wrapper).props('disabled')).toBe(false);
    });

    it('reads as paid when the charge is turned down because the invoice was paid elsewhere', async () => {
        mockChargeStoredPaymentMethod.mockRejectedValue(
            new ApiError({ statusCode: 422, message: 'Invoice invo_123 has already been paid' }),
        );
        const refresh = vi.fn().mockResolvedValue(undefined);
        const wrapper = mountComponent({ paymentMethods: [storedCard()], refresh });

        await payButton(wrapper).trigger('click');
        await flushPromises();
        expect(refresh).toHaveBeenCalledOnce();

        await wrapper.setProps({ invoice: { ...wrapper.props('invoice')!, paid: true } });

        expect(wrapper.findComponent({ name: 'PaymentFeedbackCard' }).props('status')).toBe(
            'success',
        );
        expect(storedSelector(wrapper).exists()).toBe(false);
    });

    it('reads as paid from the payment status when the deprecated paid flag still says false', async () => {
        mockChargeStoredPaymentMethod.mockRejectedValue(
            new ApiError({ statusCode: 422, message: 'Invoice invo_123 has already been paid' }),
        );
        const wrapper = mountComponent({
            paymentMethods: [storedCard()],
            refresh: vi.fn().mockResolvedValue(undefined),
        });

        await payButton(wrapper).trigger('click');
        await flushPromises();
        await wrapper.setProps({
            invoice: { ...wrapper.props('invoice')!, paid: false, payment_status: 'PAID' },
        });

        expect(wrapper.findComponent({ name: 'PaymentFeedbackCard' }).props('status')).toBe(
            'success',
        );
        expect(storedSelector(wrapper).exists()).toBe(false);
    });

    it('says nothing about a decline until the reloaded invoice can tell it was paid elsewhere', async () => {
        mockChargeStoredPaymentMethod.mockRejectedValue(new ApiError({ statusCode: 422 }));
        const wrapper = mountComponent({
            paymentMethods: [storedCard()],
            refresh: () => new Promise(() => {}),
        });

        await payButton(wrapper).trigger('click');
        await flushPromises();

        expect(wrapper.find('.sv-pay-invoice__stored-payment-error').exists()).toBe(false);
    });

    it('keeps the payment methods on screen when reloading the invoice after a decline fails', async () => {
        mockChargeStoredPaymentMethod.mockRejectedValue(new ApiError({ statusCode: 400 }));
        const wrapper = mountComponent({
            paymentMethods: [storedCard()],
            refresh: vi.fn().mockResolvedValue(undefined),
        });

        await payButton(wrapper).trigger('click');
        await flushPromises();
        await wrapper.setProps({ error: new Error('Network error') });

        expect(wrapper.text()).not.toContain('Something went wrong');
        expect(wrapper.find('.sv-pay-invoice__stored-payment-error').exists()).toBe(true);
        expect(payButton(wrapper).props('disabled')).toBe(false);
    });

    it('leaves nothing to pay with while a stored charge may still go through', async () => {
        mockChargeStoredPaymentMethod.mockRejectedValue(new ApiError({ statusCode: 503 }));
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });

        await payButton(wrapper).trigger('click');
        await flushPromises();

        const card = wrapper.findComponent({ name: 'PaymentErrorCard' });
        expect(card.props('error')).toMatchObject({ code: 'PAYMENT_OUTCOME_UNCONFIRMED' });
        expect(storedSelector(wrapper).exists()).toBe(false);
        expect(wrapper.findComponent({ name: 'PaymentIntegrationForm' }).exists()).toBe(false);
        expect(payButton(wrapper).props('disabled')).toBe(true);
    });

    it('names the stored methods for assistive technology', () => {
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });

        expect(
            wrapper
                .find('.sv-pay-invoice__stored-payment-methods [role="group"]')
                .attributes('aria-label'),
        ).toBe('Your payment methods');
    });

    it('takes no second payment while the first one is out', async () => {
        mockChargeStoredPaymentMethod.mockReturnValue(new Promise(() => {}));
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });

        await payButton(wrapper).trigger('click');
        await payButton(wrapper).trigger('click');
        await flushPromises();

        expect(mockChargeStoredPaymentMethod).toHaveBeenCalledTimes(1);
        expect(payButton(wrapper).props('disabled')).toBe(true);
        // Out of reach of the keyboard too, not only of the pointer.
        expect(wrapper.find('[inert]').exists()).toBe(true);
    });

    it('pays with the form instead once the customer picks a new method there', async () => {
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });
        await waitForAdyenMount();
        const [, dropInConfig] = MockDropIn.mock.calls[0]!;

        dropInConfig.onSelect({ props: { type: 'scheme' } });
        await nextTick();

        expect(storedSelector(wrapper).props('modelValue')).toBeUndefined();
        expect(payButton(wrapper).text()).toBe('Pay EUR 99.00 with Credit Card');
    });

    it('keeps the stored method selected through what a form selects on its own', async () => {
        const wrapper = mountComponent({ paymentMethods: [storedCard()] });
        await waitForAdyenMount();

        wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('select', {
            paymentGatewayVariant: 'STRIPE',
            paymentMethodType: 'card',
            isAutomatic: true,
        });
        await nextTick();

        expect(storedSelector(wrapper).props('modelValue')).toBe('pmet_4242');
    });
});
