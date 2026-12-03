import type { Invoice } from '@solvimon/solvimon-types';
import { defineComponent } from 'vue';
import { mount } from '@vue/test-utils';
import TopUpInvoicePreview from './TopUpInvoicePreview.vue';
import { ApiError } from '@/services/apiError';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const { mockPreview } = vi.hoisted(() => ({ mockPreview: vi.fn() }));

vi.mock('@/services/invoices', () => ({
    createInvoicesService: () => ({ previewChargeOnDemandPricingItems: mockPreview }),
}));

// The real Skeleton is kept, so what stands in for the preview while it loads is exercised. Only the
// preview itself is stubbed: it renders a whole invoice, none of which this component drives.
vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        InvoicePreview: defineComponent({
            name: 'InvoicePreviewStub',
            props: ['invoice', 'isCustomerFacing'],
            template: '<div data-testid="invoice-preview" />',
        }),
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            template: '<div data-testid="preview-error">{{ title }}</div>',
        }),
    });
});

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const INVOICE = { id: 'inv_1' } as Invoice;

const PRICING_ITEMS = [
    { pricing_item_id: 'prii_1', flexible_amount: { quantity: '25.00', currency: 'EUR' } },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const mountPreview = (props: Record<string, unknown> = {}) =>
    mount(TopUpInvoicePreview, {
        props: { pricingPlanScheduleId: 'ppsc_1', pricingItems: PRICING_ITEMS, ...props },
    });

const skeleton = (wrapper: ReturnType<typeof mountPreview>) =>
    wrapper.find('[data-testid="top-up-invoice-preview-skeleton"]');

const preview = (wrapper: ReturnType<typeof mountPreview>) =>
    wrapper.find('[data-testid="invoice-preview"]');

// ─── Specs ────────────────────────────────────────────────────────────────────

describe('TopUpInvoicePreview', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mockPreview.mockReset();
        mockPreview.mockResolvedValue(INVOICE);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('prices what is being charged on the schedule it is billed on', async () => {
        mountPreview();
        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenCalledWith({
            pricingPlanScheduleId: 'ppsc_1',
            pricingItems: PRICING_ITEMS,
        });
    });

    it('shows the preview once it lands, under what it is', async () => {
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        expect(preview(wrapper).exists()).toBe(true);
        expect(wrapper.text()).toContain('You will pay');
        expect(wrapper.findComponent({ name: 'InvoicePreviewStub' }).props('invoice')).toEqual(
            INVOICE,
        );
    });

    // Holding the height a preview needs is what stops the modal jumping as the request lands.
    it('holds the height a preview will need while the request is out', () => {
        mockPreview.mockReturnValue(new Promise(() => {}));
        const wrapper = mountPreview();

        expect(skeleton(wrapper).classes()).toContain('h-[152px]');
        expect(preview(wrapper).exists()).toBe(false);
    });

    it('steps aside once the preview has something to show', async () => {
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        expect(skeleton(wrapper).exists()).toBe(false);
    });

    // A top-up with no amount entered yet has nothing to price — but the total is still going to land
    // here, so the space it needs is held rather than opening up under the customer once it does.
    it('holds the space while there is nothing to charge, without asking for anything', async () => {
        const wrapper = mountPreview({ pricingItems: undefined });
        await vi.runAllTimersAsync();

        expect(mockPreview).not.toHaveBeenCalled();
        expect(skeleton(wrapper).exists()).toBe(true);
        expect(preview(wrapper).exists()).toBe(false);
    });

    it('reprices as what is being charged changes', async () => {
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        await wrapper.setProps({
            pricingItems: [
                {
                    pricing_item_id: 'prii_1',
                    flexible_amount: { quantity: '50.00', currency: 'EUR' },
                },
            ],
        });
        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenLastCalledWith({
            pricingPlanScheduleId: 'ppsc_1',
            pricingItems: [
                {
                    pricing_item_id: 'prii_1',
                    flexible_amount: { quantity: '50.00', currency: 'EUR' },
                },
            ],
        });
    });
});

describe('TopUpInvoicePreview — a preview that fails or goes stale', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mockPreview.mockReset();
        mockPreview.mockResolvedValue(INVOICE);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const error = (wrapper: ReturnType<typeof mountPreview>) =>
        wrapper.find('[data-testid="preview-error"]');

    const total = (wrapper: ReturnType<typeof mountPreview>) =>
        wrapper.find('[data-testid="top-up-invoice-preview"]');

    it('says the total could not be calculated rather than loading forever', async () => {
        mockPreview.mockRejectedValue(new Error('nope'));
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        expect(error(wrapper).text()).toContain('Unable to calculate the total');
        expect(skeleton(wrapper).exists()).toBe(false);
    });

    it('tries again once what is being charged changes', async () => {
        mockPreview.mockRejectedValueOnce(new Error('nope'));
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        await wrapper.setProps({
            pricingItems: [
                {
                    pricing_item_id: 'prii_1',
                    flexible_amount: { quantity: '50.00', currency: 'EUR' },
                },
            ],
        });
        await vi.runAllTimersAsync();

        expect(error(wrapper).exists()).toBe(false);
        expect(preview(wrapper).exists()).toBe(true);
    });

    it('marks the last total as out of date while a change is repriced', async () => {
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        await wrapper.setProps({
            pricingItems: [
                {
                    pricing_item_id: 'prii_1',
                    flexible_amount: { quantity: '50.00', currency: 'EUR' },
                },
            ],
        });

        expect(total(wrapper).classes()).toContain('opacity-60');
        expect(total(wrapper).attributes('aria-busy')).toBe('true');

        await vi.runAllTimersAsync();

        expect(total(wrapper).classes()).not.toContain('opacity-60');
    });
});

describe('TopUpInvoicePreview — a wallet the API will not top up', () => {
    const NOT_ACTIVE = "This wallet isn't active, so it can't be topped up.";

    const refusal = new ApiError({
        statusCode: 400,
        errorCode: 'INVALID_FIELD',
        field: 'pricing_items.0.pricing_item_id',
        message:
            'pricing item prii_1 funds BALANCE wallet wall_1 of customer cust_1, which is INACTIVE, not ACTIVE: activate the wallet first',
    });

    const fiftyEuros = [
        { pricing_item_id: 'prii_1', flexible_amount: { quantity: '50.00', currency: 'EUR' } },
    ];

    beforeEach(() => {
        vi.useFakeTimers();
        mockPreview.mockReset();
        mockPreview.mockResolvedValue(INVOICE);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const error = (wrapper: ReturnType<typeof mountPreview>) =>
        wrapper.find('[data-testid="preview-error"]');

    it('says the wallet cannot be topped up in place of the total', async () => {
        mockPreview.mockRejectedValue(refusal);
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        expect(error(wrapper).text()).toBe(NOT_ACTIVE);
        expect(wrapper.vm.isRefused).toBe(true);
    });

    it('keeps saying so while what is being charged is repriced', async () => {
        mockPreview.mockRejectedValueOnce(refusal);
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();
        mockPreview.mockReturnValue(new Promise(() => {}));

        await wrapper.setProps({ pricingItems: fiftyEuros });
        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenCalledTimes(2);
        expect(error(wrapper).text()).toBe(NOT_ACTIVE);
        expect(wrapper.vm.isRefused).toBe(true);
    });

    it('shows the total once a preview comes back priced', async () => {
        mockPreview.mockRejectedValueOnce(refusal);
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        await wrapper.setProps({ pricingItems: fiftyEuros });
        await vi.runAllTimersAsync();

        expect(error(wrapper).exists()).toBe(false);
        expect(preview(wrapper).exists()).toBe(true);
        expect(wrapper.vm.isRefused).toBe(false);
    });

    it('forgets the refusal once there is nothing to charge', async () => {
        mockPreview.mockRejectedValueOnce(refusal);
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        await wrapper.setProps({ pricingItems: undefined });

        expect(error(wrapper).exists()).toBe(false);
        expect(wrapper.vm.isRefused).toBe(false);
    });

    it.each([
        ['the API fails', new ApiError({ statusCode: 500 })],
        [
            'the API refuses the amount',
            new ApiError({ statusCode: 400, field: 'pricing_items.0.flexible_amount' }),
        ],
    ])('says the total could not be calculated when %s', async (_, failure) => {
        mockPreview.mockRejectedValue(failure);
        const wrapper = mountPreview();
        await vi.runAllTimersAsync();

        expect(error(wrapper).text()).toBe('Unable to calculate the total. Please try again.');
        expect(wrapper.vm.isRefused).toBe(false);
    });
});
