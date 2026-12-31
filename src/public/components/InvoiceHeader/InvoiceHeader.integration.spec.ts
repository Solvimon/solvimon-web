import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import type { Plugin } from 'vue';
import type { Invoice, Payment } from '@solvimon/solvimon-types';
import InvoiceHeaderEntry from './InvoiceHeader.entry.vue';
import type { SolvimonInvoiceHeaderEntryProps } from './InvoiceHeader.entry.types';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';
import { createPortalScopePlugin } from '@/test-utils/portalScopePlugin';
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
    return createSolvimonUiMock({
        InvoiceHeader: defineComponent({
            name: 'InvoiceHeaderStub',
            props: { showDownloadButton: Boolean },
            template: '<div data-testid="invoice-header-stub" />',
        }),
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

describe('InvoiceHeader entry component', () => {
    const invoiceId = 'inv_123' as Invoice['id'];

    const invoice = {
        id: invoiceId,
        invoice_number: 'INV-001',
        invoice_date: '2024-01-15T00:00:00Z',
        customer: { id: 'cus_123', timezone: 'Europe/Amsterdam' },
        invoice_amount_including_tax: { currency: 'EUR', quantity: '1000' },
    } as unknown as Invoice;

    const payments = [
        {
            id: 'pay_123',
            result: 'AUTHORIZED',
            created_at: '2024-01-15T10:00:00Z',
            payment_method_details: { type: 'CARD' },
        },
    ] as unknown as Payment[];

    const defaultConfiguration: SolvimonInvoiceHeaderEntryProps['configuration'] = {
        invoiceId,
    };

    const defaultProps: SolvimonInvoiceHeaderEntryProps = {
        environment: 'TEST',
        locale: 'en-US',
        portalObject: createTestPortalObject(),
        configuration: defaultConfiguration,
    };

    const mountComponent = async ({
        withInvoice = true,
        invoiceOverrides = {},
        isLoading = false,
        isInvoicePending = false,
        paymentsData = payments,
        configuration = defaultConfiguration,
        plugins = [],
    }: {
        withInvoice?: boolean;
        invoiceOverrides?: Record<string, unknown>;
        isLoading?: boolean;
        isInvoicePending?: boolean;
        paymentsData?: Payment[];
        configuration?: SolvimonInvoiceHeaderEntryProps['configuration'];
        plugins?: Plugin[];
    } = {}) => {
        mockUseInvoice.mockReturnValue({
            invoice: ref(withInvoice ? { ...invoice, ...invoiceOverrides } : undefined),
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

        const wrapper = mount(InvoiceHeaderEntry, {
            props: { ...defaultProps, configuration },
            global: { stubs: { teleport: true }, plugins },
        });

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

    it('offers the download only when the scope grants it', async () => {
        const isOffered = async (...plugins: Plugin[]) =>
            (await mountComponent({ plugins }))
                .findComponent({ name: 'InvoiceHeaderStub' })
                .props('showDownloadButton');

        expect(await isOffered()).toBe(true);
        expect(
            await isOffered(createPortalScopePlugin({ invoice: { view: {}, download: {} } })),
        ).toBe(true);
        expect(await isOffered(createPortalScopePlugin({ invoice: { view: {} } }))).toBe(false);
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
        expect(wrapper.find('[data-testid="invoice-header-stub"]').exists()).toBe(false);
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

    it('renders the invoice header when data is loaded', async () => {
        const wrapper = await mountComponent();

        expect(wrapper.find('[data-testid="invoice-header-stub"]').exists()).toBe(true);
    });

    it.each([
        ['an invoice the API makes the PDF of', { type: 'STANDARD' }, true],
        [
            'an external invoice with its original file',
            { type: 'EXTERNAL', external: { document_id: 'docu_1' } },
            true,
        ],
        ['an external invoice without a file', { type: 'EXTERNAL', external: {} }, false],
        ['an external credit note without a file', { type: 'EXTERNAL_CREDIT' }, false],
    ])('offers the download of %s: %s', async (_, invoiceOverrides, isOffered) => {
        const wrapper = await mountComponent({ invoiceOverrides });

        expect(
            wrapper.getComponent({ name: 'InvoiceHeaderStub' }).props('showDownloadButton'),
        ).toBe(isOffered);
    });

    it('offers no download when the host turned the button off, file or not', async () => {
        const wrapper = await mountComponent({
            invoiceOverrides: { type: 'EXTERNAL', external: { document_id: 'docu_1' } },
            configuration: { ...defaultConfiguration, showDownloadButton: false },
        });

        expect(
            wrapper.getComponent({ name: 'InvoiceHeaderStub' }).props('showDownloadButton'),
        ).toBe(false);
    });
});
