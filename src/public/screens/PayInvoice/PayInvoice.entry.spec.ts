import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import type { PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import PayInvoiceEntry from './PayInvoice.entry.vue';
import type { InvoicePortalUrl } from '@/types/portalObject';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

vi.mock('./PayInvoice.entry.view.vue', () => ({
    default: defineComponent({
        name: 'PayInvoiceEntryViewStub',
        props: ['invoiceId', 'portalObject'],
        setup: () => () => h('div'),
    }),
}));

const invoicePortalUrl = (
    type: 'PAY_INVOICE' | 'INVOICE',
): PayInvoicePortalUrl | InvoicePortalUrl => ({
    object_type: 'PORTAL_URL',
    id: 'purl_pay',
    type,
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
    describe.each(['PAY_INVOICE', 'INVOICE'] as const)('with an %s portal_url', (type) => {
        it('pays the invoice the portal_url is for, without configuration', () => {
            const wrapper = mount(PayInvoiceEntry, {
                props: { environment: 'TEST', portalObject: invoicePortalUrl(type) },
            });

            expect(invoiceIdOf(wrapper)).toBe('invo_own');
        });

        it('pays its own invoice whatever the configuration names', () => {
            const wrapper = mount(PayInvoiceEntry, {
                props: {
                    environment: 'TEST',
                    portalObject: invoicePortalUrl(type),
                    configuration: { invoiceId: 'invo_other' },
                },
            });

            expect(invoiceIdOf(wrapper)).toBe('invo_own');
        });

        it('renders no invoice instead of throwing for a portal object without one', () => {
            const { invoice: _invoice, ...trimmed } = invoicePortalUrl(type);

            const wrapper = mount(PayInvoiceEntry, {
                props: { environment: 'TEST', portalObject: trimmed as PayInvoicePortalUrl },
            });

            expect(wrapper.findComponent({ name: 'PayInvoiceEntryViewStub' }).exists()).toBe(false);
        });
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
