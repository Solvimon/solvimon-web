import { mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import type { Invoice } from '@solvimon/solvimon-types';
import InvoiceBlock from './InvoiceBlock.vue';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        InvoiceSummary: defineComponent({
            name: 'InvoiceSummaryStub',
            props: { invoice: { type: Object, required: true } },
            setup: () => () => h('div', { class: 'invoice-summary-stub' }),
        }),
    });
});

describe('InvoiceBlock', () => {
    const invoice = {
        id: 'inv_1',
        timezone: 'UTC',
        customer: { id: 'cus_1', name: 'Ada', timezone: 'Europe/Amsterdam' },
        periods: [],
    } as unknown as Invoice;

    it("has the summary date the invoice's lines in the invoice's own timezone", () => {
        const wrapper = mount(InvoiceBlock, { props: { invoice } });

        const passed = wrapper.getComponent({ name: 'InvoiceSummaryStub' }).props('invoice');
        expect(passed.customer).toEqual({ id: 'cus_1', name: 'Ada', timezone: 'UTC' });
        expect(invoice.customer.timezone).toBe('Europe/Amsterdam');
    });

    const mentionsDownload = (overrides: Record<string, unknown>, isNarrow = true) =>
        mount(InvoiceBlock, {
            props: { invoice: { ...invoice, ...overrides } as Invoice },
            global: {
                provide: {
                    [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                        hostWidth: { observe: () => ref(isNarrow) },
                    },
                },
            },
        })
            .text()
            .includes('Download the PDF for a full breakdown');

    it.each([
        ['an invoice the API makes the PDF of', { type: 'STANDARD' }, true],
        [
            'an external invoice with its original file',
            { type: 'EXTERNAL', external: { document_id: 'docu_1' } },
            true,
        ],
        ['an external invoice without a file', { type: 'EXTERNAL', external: {} }, false],
        ['an external credit note without a file', { type: 'EXTERNAL_CREDIT' }, false],
    ])('points to the PDF in a narrow container for %s: %s', (_, overrides, isMentioned) => {
        expect(mentionsDownload(overrides)).toBe(isMentioned);
    });

    it('does not point to the PDF where the breakdown itself fits', () => {
        expect(mentionsDownload({ type: 'STANDARD' }, false)).toBe(false);
    });
});
