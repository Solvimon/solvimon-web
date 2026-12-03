import type { Amount, Invoice } from '@solvimon/solvimon-types';
import { computed, nextTick, ref } from 'vue';
import { useChargeOnDemandInvoicePreview } from './useChargeOnDemandInvoicePreview';

const { mockPreview } = vi.hoisted(() => ({ mockPreview: vi.fn() }));

vi.mock('@/services/invoices', () => ({
    createInvoicesService: () => ({ previewChargeOnDemandPricingItems: mockPreview }),
}));

const invoice = { id: 'inv_1' } as Invoice;
const amountOf = (quantity: string): Amount => ({ quantity, currency: 'EUR' });

const setup = ({
    scheduleId = 'ppsc_1',
    itemId = 'prii_1',
}: { scheduleId?: string; itemId?: string } = {}) => {
    const amount = ref<Amount>();

    // What the form builds from the entered amount: nothing to charge until one is entered.
    const pricingItems = computed(() =>
        amount.value ? [{ pricing_item_id: itemId, flexible_amount: amount.value }] : undefined,
    );

    return {
        amount,
        ...useChargeOnDemandInvoicePreview({
            pricingPlanScheduleId: ref(scheduleId),
            pricingItems,
        }),
    };
};

describe('useChargeOnDemandInvoicePreview', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mockPreview.mockReset();
        mockPreview.mockResolvedValue(invoice);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('previews the entered amount for the flexible pricing item', async () => {
        const { amount, invoicePreview } = setup();

        amount.value = amountOf('25');
        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenCalledWith({
            pricingPlanScheduleId: 'ppsc_1',
            pricingItems: [{ pricing_item_id: 'prii_1', flexible_amount: amountOf('25') }],
        });
        expect(invoicePreview.value).toEqual(invoice);
    });

    it('previews the items the form starts with', () => {
        useChargeOnDemandInvoicePreview({
            pricingPlanScheduleId: ref('ppsc_1'),
            pricingItems: ref([{ pricing_item_id: 'prii_1', flexible_amount: amountOf('10') }]),
        });

        expect(mockPreview).toHaveBeenCalledWith({
            pricingPlanScheduleId: 'ppsc_1',
            pricingItems: [{ pricing_item_id: 'prii_1', flexible_amount: amountOf('10') }],
        });
    });

    it('asks for the first preview straight away', async () => {
        mockPreview.mockReturnValue(new Promise(() => {}));
        const { amount, isPreviewPending } = setup();

        amount.value = amountOf('25');
        await nextTick();

        expect(mockPreview).toHaveBeenCalledTimes(1);
        expect(isPreviewPending.value).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('waits for typing to settle once there is a preview or a request out', async () => {
        const { amount } = setup();

        amount.value = amountOf('1');
        await nextTick();
        amount.value = amountOf('12');
        await nextTick();
        amount.value = amountOf('125');
        await nextTick();

        expect(mockPreview).toHaveBeenCalledTimes(1);

        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenCalledTimes(2);
        expect(mockPreview).toHaveBeenLastCalledWith(
            expect.objectContaining({
                pricingItems: [{ pricing_item_id: 'prii_1', flexible_amount: amountOf('125') }],
            }),
        );
    });

    it('waits for typing to settle after a failed preview', async () => {
        const { amount } = setup();
        mockPreview.mockRejectedValueOnce(new Error('nope'));
        amount.value = amountOf('9');
        await vi.runAllTimersAsync();
        expect(mockPreview).toHaveBeenCalledTimes(1);

        amount.value = amountOf('1');
        await nextTick();
        amount.value = amountOf('12');
        await nextTick();
        amount.value = amountOf('125');
        await nextTick();

        expect(mockPreview).toHaveBeenCalledTimes(1);

        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenCalledTimes(2);
        expect(mockPreview).toHaveBeenLastCalledWith(
            expect.objectContaining({
                pricingItems: [{ pricing_item_id: 'prii_1', flexible_amount: amountOf('125') }],
            }),
        );
    });

    it('reports the preview as pending while a change waits to be previewed', async () => {
        const { amount, isPreviewPending } = setup();

        amount.value = amountOf('25');
        await vi.runAllTimersAsync();
        expect(isPreviewPending.value).toBe(false);

        amount.value = amountOf('30');
        await nextTick();

        expect(mockPreview).toHaveBeenCalledTimes(1);
        expect(isPreviewPending.value).toBe(true);

        await vi.runAllTimersAsync();

        expect(mockPreview).toHaveBeenCalledTimes(2);
        expect(isPreviewPending.value).toBe(false);
    });

    it('clears the preview when the amount is cleared', async () => {
        const { amount, invoicePreview } = setup();

        amount.value = amountOf('25');
        await vi.runAllTimersAsync();
        expect(invoicePreview.value).toEqual(invoice);

        amount.value = undefined;
        await vi.runAllTimersAsync();

        expect(invoicePreview.value).toBeUndefined();
        expect(mockPreview).toHaveBeenCalledTimes(1);
    });

    it('clears the preview the moment there is nothing to preview', async () => {
        const { amount, invoicePreview, isPreviewPending } = setup();
        amount.value = amountOf('25');
        await vi.runAllTimersAsync();
        expect(invoicePreview.value).toEqual(invoice);

        amount.value = undefined;

        expect(invoicePreview.value).toBeUndefined();
        expect(isPreviewPending.value).toBe(false);
    });

    it('clears a failed preview the moment there is nothing to preview', async () => {
        const { amount, hasPreviewFailed } = setup();
        mockPreview.mockRejectedValueOnce(new Error('nope'));
        amount.value = amountOf('25');
        await vi.runAllTimersAsync();
        expect(hasPreviewFailed.value).toBe(true);

        amount.value = undefined;

        expect(hasPreviewFailed.value).toBe(false);
    });

    it('drops a preview still out when there is nothing to preview any more', async () => {
        let resolve: (value: Invoice) => void = () => {};
        mockPreview.mockImplementationOnce(
            () =>
                new Promise<Invoice>((r) => {
                    resolve = r;
                }),
        );
        const { amount, invoicePreview } = setup();
        amount.value = amountOf('25');
        await nextTick();

        amount.value = undefined;
        resolve(invoice);
        await vi.advanceTimersByTimeAsync(0);

        expect(invoicePreview.value).toBeUndefined();
    });

    it('does not request a preview without a schedule to charge on', async () => {
        const { amount } = setup({ scheduleId: '' });

        amount.value = amountOf('25');
        await vi.runAllTimersAsync();

        expect(mockPreview).not.toHaveBeenCalled();
    });

    it('keeps the newest preview when an earlier request resolves later', async () => {
        const { amount, invoicePreview, loadPreview } = setup();
        const stale = { id: 'inv_stale' } as Invoice;
        const latest = { id: 'inv_latest' } as Invoice;

        let resolveStale: (value: Invoice) => void = () => {};
        mockPreview.mockImplementationOnce(
            () =>
                new Promise<Invoice>((resolve) => {
                    resolveStale = resolve;
                }),
        );
        mockPreview.mockResolvedValueOnce(latest);

        amount.value = amountOf('25');
        const stalePromise = loadPreview();
        amount.value = amountOf('50');
        await loadPreview();

        resolveStale(stale);
        await stalePromise;

        expect(invoicePreview.value).toEqual(latest);
    });

    it('clears the preview and keeps the modal usable when the request fails', async () => {
        const { amount, invoicePreview, isPreviewPending } = setup();

        mockPreview.mockRejectedValueOnce(new Error('nope'));

        amount.value = amountOf('25');
        await vi.runAllTimersAsync();

        expect(invoicePreview.value).toBeUndefined();
        expect(isPreviewPending.value).toBe(false);
    });

    it('reports a failed preview until the next request', async () => {
        const { amount, hasPreviewFailed, loadPreview } = setup();

        mockPreview.mockRejectedValueOnce(new Error('nope'));
        amount.value = amountOf('25');
        await vi.runAllTimersAsync();

        expect(hasPreviewFailed.value).toBe(true);

        const retry = loadPreview();

        expect(hasPreviewFailed.value).toBe(false);

        await retry;

        expect(hasPreviewFailed.value).toBe(false);
    });

    describe('previewError', () => {
        it('holds why the latest preview failed until one succeeds', async () => {
            const { amount, previewError } = setup();
            const first = new Error('first');
            const second = new Error('second');
            mockPreview.mockRejectedValueOnce(first);
            mockPreview.mockResolvedValueOnce(invoice);
            mockPreview.mockRejectedValueOnce(second);

            amount.value = amountOf('25');
            await vi.runAllTimersAsync();
            expect(previewError.value).toBe(first);

            amount.value = amountOf('30');
            await vi.runAllTimersAsync();
            expect(previewError.value).toBeUndefined();

            amount.value = amountOf('35');
            await vi.runAllTimersAsync();
            expect(previewError.value).toBe(second);
        });

        it('keeps the failure while the next preview is out', async () => {
            const { amount, previewError, loadPreview } = setup();
            const failure = new Error('nope');
            mockPreview.mockRejectedValueOnce(failure);
            amount.value = amountOf('25');
            await vi.runAllTimersAsync();

            mockPreview.mockReturnValueOnce(new Promise(() => {}));
            void loadPreview();

            expect(previewError.value).toBe(failure);
        });

        it('clears the failure the moment there is nothing to preview', async () => {
            const { amount, previewError } = setup();
            mockPreview.mockRejectedValueOnce(new Error('nope'));
            amount.value = amountOf('25');
            await vi.runAllTimersAsync();
            expect(previewError.value).toBeDefined();

            amount.value = undefined;

            expect(previewError.value).toBeUndefined();
        });

        it('is not set by an earlier request that fails after a later one succeeded', async () => {
            const { amount, previewError, loadPreview } = setup();
            let rejectStale: (error: unknown) => void = () => {};
            mockPreview.mockImplementationOnce(
                () =>
                    new Promise<Invoice>((_, reject) => {
                        rejectStale = reject;
                    }),
            );
            mockPreview.mockResolvedValueOnce(invoice);

            amount.value = amountOf('25');
            const stalePromise = loadPreview();
            amount.value = amountOf('50');
            await loadPreview();

            rejectStale(new Error('stale'));
            await stalePromise;

            expect(previewError.value).toBeUndefined();
        });
    });
});
