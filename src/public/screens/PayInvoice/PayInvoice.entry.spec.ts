import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import type { PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import PayInvoiceEntry from './PayInvoice.entry.vue';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

vi.mock('./PayInvoice.entry.view.vue', () => ({
    default: defineComponent({
        name: 'PayInvoiceEntryViewStub',
        props: ['invoiceId', 'portalObject'],
        setup: () => () => h('div'),
    }),
}));

const payInvoicePortalUrl = (): PayInvoicePortalUrl => ({
    object_type: 'PORTAL_URL',
    id: 'purl_pay',
    type: 'PAY_INVOICE',
    status: 'PUBLISHED',
    created_at: '2026-12-01T00:00:00Z',
    embedded: false,
    token: 'token',
    url: 'https://portal.example/pay',
    customer_id: 'cust_1',
    invoice: { id: 'invo_own' },
});

const invoiceIdOf = (wrapper: ReturnType<typeof mount>) =>
    wrapper.findComponent({ name: 'PayInvoiceEntryViewStub' }).props('invoiceId');

describe('PayInvoice entry', () => {
    it('pays the invoice a PAY_INVOICE portal_url is for, without configuration', () => {
        const wrapper = mount(PayInvoiceEntry, {
            props: { environment: 'TEST', portalObject: payInvoicePortalUrl() },
        });

        expect(invoiceIdOf(wrapper)).toBe('invo_own');
    });

    it('pays its own invoice whatever the configuration names', () => {
        const wrapper = mount(PayInvoiceEntry, {
            props: {
                environment: 'TEST',
                portalObject: payInvoicePortalUrl(),
                configuration: { invoiceId: 'invo_other' },
            },
        });

        expect(invoiceIdOf(wrapper)).toBe('invo_own');
    });

    it('pays the configured invoice for a CUSTOMER portal_url', () => {
        const wrapper = mount(PayInvoiceEntry, {
            props: {
                environment: 'TEST',
                portalObject: createTestPortalObject(),
                configuration: { invoiceId: 'invo_1' },
            },
        });

        expect(invoiceIdOf(wrapper)).toBe('invo_1');
    });
});
