import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import type { CustomerPortalScope } from '@solvimon/solvimon-types';
import CustomerPaymentAcceptorsEntry from './CustomerPaymentAcceptors.entry.vue';
import { isGranted } from '@/scopes';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

vi.mock('@/components/providers', () => ({
    EntryProvider: defineComponent({
        name: 'EntryProviderStub',
        props: ['entry', 'componentName', 'allowedPortalTypes', 'requiredScope'],
        template: '<div />',
    }),
}));

const isShown = (scope: CustomerPortalScope) => {
    const wrapper = mount(CustomerPaymentAcceptorsEntry, {
        props: { environment: 'TEST', portalObject: createTestPortalObject() },
    });
    return isGranted(
        scope,
        wrapper.findComponent({ name: 'EntryProviderStub' }).props('requiredScope'),
    );
};

describe('CustomerPaymentAcceptors entry', () => {
    it('needs the acceptors and the customer, whose role says whether they are paid into', () => {
        expect(isShown({ payment_acceptor: { view_list: {} }, customer: { view: {} } })).toBe(true);
        expect(isShown({ payment_acceptor: { view_list: {} } })).toBe(false);
    });
});
