import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import type { CustomerPortalScope } from '@solvimon/solvimon-types';
import PaymentMethodFormEntry from './PaymentMethodForm.entry.vue';
import type { SolvimonPaymentMethodFormEntryProps } from './PaymentMethodForm.entry.types';
import { isGranted } from '@/scopes';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

vi.mock('@/components/providers', () => ({
    EntryProvider: defineComponent({
        name: 'EntryProviderStub',
        props: ['entry', 'componentName', 'allowedPortalTypes', 'requiredScope'],
        template: '<div />',
    }),
}));

const isShown = (
    scope: CustomerPortalScope,
    configuration?: SolvimonPaymentMethodFormEntryProps['configuration'],
) => {
    const wrapper = mount(PaymentMethodFormEntry, {
        props: { environment: 'TEST', portalObject: createTestPortalObject(), configuration },
    });
    return isGranted(
        scope,
        wrapper.findComponent({ name: 'EntryProviderStub' }).props('requiredScope'),
    );
};

const customer = { view: {} };
const view_method_options = {};

describe('PaymentMethodForm entry', () => {
    it('needs the customer, the options and the grant to store a method to add one', () => {
        const payment = { view_method_options };
        const payment_method = { tokenize: {} };

        expect(isShown({ customer, payment, payment_method })).toBe(true);
        expect(isShown({ payment, payment_method })).toBe(false);
        expect(isShown({ customer, payment })).toBe(false);
    });

    it('needs the grant to pay an invoice, and none to store a method, to take a payment', () => {
        const paying = {
            mode: 'payment',
            invoiceId: 'inv_1',
            amount: { currency: 'EUR', quantity: '10' },
        } as const;

        expect(
            isShown(
                {
                    customer,
                    payment: {
                        view_method_options,
                        authorize: { context_types: ['PAY_INVOICE'] },
                    },
                },
                paying,
            ),
        ).toBe(true);
        expect(
            isShown(
                {
                    customer,
                    payment: { view_method_options },
                    payment_method: { tokenize: {} },
                },
                paying,
            ),
        ).toBe(false);
    });
});
