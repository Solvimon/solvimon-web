import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import type { Invoice, PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import PayInvoiceEntryView from './PayInvoice.entry.view.vue';
import { createPaymentMethodOptionEntry } from '@/test-utils/paymentMethodOptionsFixture';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

const {
    mockUseInvoice,
    mockUsePaymentMethodOptions,
    mockGetInvoice,
    mockGetOptions,
    mockUsePaymentMethods,
} = vi.hoisted(() => ({
    mockUseInvoice: vi.fn(),
    mockUsePaymentMethodOptions: vi.fn(),
    mockGetInvoice: vi.fn(),
    mockGetOptions: vi.fn(),
    mockUsePaymentMethods: vi.fn(),
}));

vi.mock('@/composables/usePaymentMethods', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/composables/usePaymentMethods')>()),
    usePaymentMethods: mockUsePaymentMethods,
}));

vi.mock('@/composables/useInvoice', () => ({ useInvoice: mockUseInvoice }));

vi.mock('@/composables/usePaymentMethodOptions', () => ({
    usePaymentMethodOptions: mockUsePaymentMethodOptions,
}));

const { mockGetPayments, denied } = vi.hoisted(() => ({
    mockGetPayments: vi.fn(),
    denied: new Set<string>(),
}));

vi.mock('@/composables/usePayments', () => ({
    usePayments: () => ({ payments: ref([]), get: mockGetPayments.mockResolvedValue([]) }),
}));

vi.mock('@/composables/usePortalScope', () => ({
    usePortalScope: () => ({
        isGranted: ({ action }: { action: string }) => !denied.has(action),
    }),
}));

vi.mock('@/composables/useLoadInitialData', () => ({
    useLoadInitialData: () => ({ isLoading: ref(false) }),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const actual =
        await vi.importActual<typeof import('@solvimon/solvimon-ui')>('@solvimon/solvimon-ui');
    return { ...actual, getCustomerCountry: () => 'NL' };
});

const invoice = {
    id: 'invo_1',
    customer: { id: 'cust_1' },
    open_invoice_amount: { currency: 'EUR', quantity: '99.00' },
    status: 'FINAL',
} as unknown as Invoice;

const options: PaymentMethodOptionsResponse = [
    createPaymentMethodOptionEntry({ paymentAcceptorId: 'paya_1' }),
];

const storedPaymentMethods = [{ id: 'pmet_1', type: 'CARD', status: 'ACTIVE' }];

/** The screen hands its data to the host through a slot; that is what a test reads. */
const mountEntryView = async (loadedInvoice: Invoice = invoice) => {
    mockUseInvoice.mockReturnValue({
        invoice: ref(loadedInvoice),
        get: mockGetInvoice.mockResolvedValue(loadedInvoice),
        downloadInvoicePdf: vi.fn(),
        error: ref(undefined),
    });
    mockUsePaymentMethodOptions.mockReturnValue({
        paymentMethodOptions: ref(options),
        get: mockGetOptions.mockResolvedValue(options),
    });
    mockUsePaymentMethods.mockReturnValue({
        items: ref(storedPaymentMethods),
        error: ref(null),
        fetchAll: vi.fn().mockResolvedValue(undefined),
    });

    const slotProps: Record<string, unknown>[] = [];

    mount(PayInvoiceEntryView, {
        props: {
            portalObject: createTestPortalObject(),
            invoiceId: 'invo_1',
        },
        slots: {
            default: (props: Record<string, unknown>) => {
                slotProps.push(props);
                return 'slot';
            },
        },
    });

    await flushPromises();

    return { latestSlotProps: () => slotProps.at(-1) };
};

describe('PayInvoice.entry.view', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        denied.clear();
    });

    describe("the portal_url's scope", () => {
        it('reads no payment history it may not read', async () => {
            denied.add('payment.view_list');

            await mountEntryView();

            expect(mockGetPayments).not.toHaveBeenCalled();
            expect(mockGetOptions).toHaveBeenCalled();
        });

        it('offers the download only when it may download the invoice', async () => {
            const granted = await mountEntryView();
            denied.add('invoice.download');
            const refused = await mountEntryView();

            expect(granted.latestSlotProps()?.downloadService).toBeTypeOf('function');
            expect(refused.latestSlotProps()?.downloadService).toBeUndefined();
        });

        it('asks for no ways to pay it may not read', async () => {
            denied.add('payment.view_method_options');

            await mountEntryView();

            expect(mockGetOptions).not.toHaveBeenCalled();
            expect(mockGetPayments).toHaveBeenCalledWith('invo_1');
        });
    });

    // Asked of the invoice, so the API answers with the acceptors it can be paid through rather
    // than every acceptor the customer has — paying through one of those fails with a 400 the
    // customer can do nothing about.
    it('asks for the options of the invoice being paid, not of the customer alone', async () => {
        await mountEntryView();

        expect(mockGetOptions).toHaveBeenCalledWith({
            customerId: 'cust_1',
            invoiceId: 'invo_1',
            amount: { currency: 'EUR', quantity: '99.00' },
        });
    });

    it('asks for no options for an invoice the API takes no payment on', async () => {
        await mountEntryView({ ...invoice, type: 'CREDIT' } as Invoice);

        expect(mockGetInvoice).toHaveBeenCalled();
        expect(mockGetOptions).not.toHaveBeenCalled();
    });

    it('offers what came back to pay the invoice with', async () => {
        const { latestSlotProps } = await mountEntryView();

        expect(latestSlotProps()?.paymentMethodOptions).toEqual(options);
    });

    it("offers the portal customer's stored methods too, the default one first", async () => {
        const { latestSlotProps } = await mountEntryView();

        expect(mockUsePaymentMethods).toHaveBeenCalledWith({
            customerId: createTestPortalObject().customer_id,
            order: { orderBy: 'default', orderDirection: 'desc' },
        });
        expect(latestSlotProps()?.paymentMethods).toEqual(storedPaymentMethods);
    });
});
