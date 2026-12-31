import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, ref, h } from 'vue';
import type { Invoice, Payment } from '@solvimon/solvimon-types';
import InvoiceEntry from './Invoice.entry.vue';
import type { SolvimonInvoiceEntryProps } from './Invoice.entry.types';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';
import { EntryProvider } from '@/components/providers';

const {
    mockUseInvoice,
    mockUsePayments,
    mockUseLoadInitialData,
    mockDownloadInvoicePdf,
    mockInvoiceGet,
    mockPaymentsGet,
} = vi.hoisted(() => ({
    mockUseInvoice: vi.fn(),
    mockUsePayments: vi.fn(),
    mockUseLoadInitialData: vi.fn(),
    mockDownloadInvoicePdf: vi.fn(),
    mockInvoiceGet: vi.fn(),
    mockPaymentsGet: vi.fn(),
}));

vi.mock('@/composables/useInvoice', () => ({ useInvoice: mockUseInvoice }));
vi.mock('@/composables/usePayments', () => ({ usePayments: mockUsePayments }));
vi.mock('@/composables/useLoadInitialData', () => ({ useLoadInitialData: mockUseLoadInitialData }));

vi.mock('@/components/providers', async () => {
    const { createProviderMock } = await import('@/test-utils/providerMock');
    return createProviderMock();
});

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    // Stub library bundle components that require deep provider chains or complete invoice data
    return createSolvimonUiMock({
        InvoiceHeader: defineComponent({ template: '<div />' }),
        InvoiceSummary: defineComponent({ template: '<div />' }),
        CustomerBillingInformation: defineComponent({
            props: ['title', 'customer'],
            setup(props) {
                return () => h('div', props.title);
            },
        }),
        PaymentMethod: defineComponent({ template: '<div />' }),
        // ErrorNotification resolves its own IntlProvider internally, which is not mounted here.
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            setup(props) {
                return () => h('div', { class: 'sv-error-notification-stub' }, props.title);
            },
        }),
    });
});

describe('Invoice entry component', () => {
    const invoiceId = 'inv_123' as Invoice['id'];

    const invoice = {
        id: invoiceId,
        invoice_number: 'INV-001',
        invoice_date: '2024-01-15T00:00:00Z',
        customer: {
            id: 'cus_123',
            timezone: 'Europe/Amsterdam',
        },
        invoice_amount_including_tax: {
            currency: 'EUR',
            quantity: '1000',
        },
    } as unknown as Invoice;

    const payments = [
        {
            id: 'pay_123',
            result: 'AUTHORIZED',
            created_at: '2024-01-15T10:00:00Z',
            amount: { quantity: '250.00', currency: 'EUR' },
            payment_method_details: { type: 'CARD' },
        },
    ] as unknown as Payment[];

    const defaultConfiguration: SolvimonInvoiceEntryProps['configuration'] = {
        invoiceId,
        showDownloadButton: true,
        showCustomerBillingInformation: true,
        showPaymentAttempts: true,
    };

    const defaultProps: SolvimonInvoiceEntryProps = {
        environment: 'TEST',
        locale: 'en-US',
        portalObject: createTestPortalObject(),
        configuration: defaultConfiguration,
    };

    const mountComponent = async ({
        withInvoice = true,
        isLoading = false,
        isInvoicePending = false,
        paymentsData = payments,
        configuration = defaultConfiguration,
    }: {
        withInvoice?: boolean;
        isLoading?: boolean;
        isInvoicePending?: boolean;
        paymentsData?: Payment[];
        configuration?: SolvimonInvoiceEntryProps['configuration'];
    } = {}) => {
        mockUseInvoice.mockReturnValue({
            invoice: ref(withInvoice ? invoice : undefined),
            downloadInvoicePdf: mockDownloadInvoicePdf,
            get: mockInvoiceGet,
            isPending: ref(isInvoicePending),
            error: ref(null),
        });

        mockUsePayments.mockReturnValue({
            payments: ref(paymentsData),
            get: mockPaymentsGet,
            isPending: ref(false),
            error: ref(null),
        });

        mockUseLoadInitialData.mockReturnValue({
            isLoading: ref(isLoading),
        });

        const wrapper = mount(InvoiceEntry, {
            props: { ...defaultProps, configuration },
            global: {
                stubs: { teleport: true },
            },
        });

        await flushPromises();
        // PaymentHistoryBlock is loaded lazily, so it is still an unresolved import at this point.
        // Waiting on the import itself keeps the assertions off a race the suite's size decides.
        await vi.dynamicImportSettled();
        await flushPromises();

        return wrapper;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        mockInvoiceGet.mockResolvedValue(invoice);
        mockPaymentsGet.mockResolvedValue(payments);
        mockDownloadInvoicePdf.mockResolvedValue(undefined);
    });

    it('waits for an invoice ID instead of throwing when the configuration has none', async () => {
        const wrapper = await mountComponent({
            configuration: { invoiceId: undefined as unknown as Invoice['id'] },
        });

        expect(wrapper.getComponent(EntryProvider).vm.$attrs['required-configuration']).toEqual({
            invoiceId: undefined,
        });
    });

    it('requests the invoice using the invoice ID from the configuration', async () => {
        await mountComponent();

        expect(mockUseInvoice).toHaveBeenCalledWith({ invoiceId });
    });

    it('fetches the invoice data on mount', async () => {
        await mountComponent();

        expect(mockInvoiceGet).toHaveBeenCalledOnce();
    });

    it('fetches payments for the configured invoice ID on mount', async () => {
        await mountComponent();

        expect(mockPaymentsGet).toHaveBeenCalledWith(invoiceId);
    });

    it('shows a skeleton while the invoice loads, rather than nothing', async () => {
        const wrapper = await mountComponent({ withInvoice: false, isLoading: true });

        expect(wrapper.find('[data-testid="invoice-skeleton"]').exists()).toBe(true);
        expect(wrapper.text()).not.toContain('Invoice details');
    });

    it('keeps the skeleton up while the invoice is still on its way after the payments failed', async () => {
        const wrapper = await mountComponent({ withInvoice: false, isInvoicePending: true });

        expect(wrapper.find('[data-testid="invoice-skeleton"]').exists()).toBe(true);
        expect(wrapper.find('.sv-error-notification-stub').exists()).toBe(false);
    });

    it('says so when the invoice could not be loaded', async () => {
        const wrapper = await mountComponent({ withInvoice: false });

        expect(wrapper.find('[data-testid="invoice-skeleton"]').exists()).toBe(false);
        expect(wrapper.text()).toContain('We could not load this invoice. Please try again.');
    });

    it('loads the other invoice when the configured invoice id changes', async () => {
        const wrapper = await mountComponent();

        await wrapper.setProps({
            configuration: { ...defaultConfiguration, invoiceId: 'inv_456' },
        });
        await flushPromises();

        expect(mockUseInvoice).toHaveBeenLastCalledWith({ invoiceId: 'inv_456' });
        expect(mockPaymentsGet).toHaveBeenLastCalledWith('inv_456');
    });

    it('renders the invoice details section when data is loaded', async () => {
        const wrapper = await mountComponent();

        expect(wrapper.text()).toContain('Invoice details');
        expect(wrapper.text()).toContain('Invoice date');
        expect(wrapper.text()).toContain('15/01/2024');
    });

    it('renders the payment history section when showPaymentAttempts is true and payments exist', async () => {
        const wrapper = await mountComponent();

        expect(wrapper.text()).toContain('Payment history');
        expect(wrapper.text()).toContain('Payment attempt');
    });

    it('hides the payment history section when showPaymentAttempts is false', async () => {
        const wrapper = await mountComponent({
            configuration: { ...defaultConfiguration, showPaymentAttempts: false },
        });

        expect(wrapper.text()).not.toContain('Payment history');
    });

    it('hides the payment history section when there are no payments', async () => {
        const wrapper = await mountComponent({ paymentsData: [] });

        expect(wrapper.text()).not.toContain('Payment history');
    });

    it('renders the customer billing information when showCustomerBillingInformation is true', async () => {
        const wrapper = await mountComponent();

        expect(wrapper.text()).toContain('Your billing information');
    });

    it('hides the customer billing information when showCustomerBillingInformation is false', async () => {
        const wrapper = await mountComponent({
            configuration: { ...defaultConfiguration, showCustomerBillingInformation: false },
        });

        expect(wrapper.text()).not.toContain('Your billing information');
    });

    it('splits the invoice and its aside on their own widths, not a window breakpoint', async () => {
        const wrapper = await mountComponent();

        expect(wrapper.get('.sv-invoice__body').classes()).toContain('flex-wrap');

        const layoutClasses = [
            ...wrapper.get('.sv-invoice__body').classes(),
            ...wrapper.get('.sv-invoice__main').classes(),
            ...wrapper.get('.sv-invoice__aside').classes(),
        ];
        expect(layoutClasses.filter((name) => /^(sm|md|lg|xl|2xl):/.test(name))).toEqual([]);
    });
});
