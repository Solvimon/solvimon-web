import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import type { CustomerPortalScope } from '@solvimon/solvimon-types';
import PaymentHistoryEntry from './PaymentHistory.entry.vue';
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
    const wrapper = mount(PaymentHistoryEntry, {
        props: {
            environment: 'TEST',
            portalObject: createTestPortalObject(),
            configuration: { invoiceId: 'inv_1' },
        },
    });
    return isGranted(
        scope,
        wrapper.findComponent({ name: 'EntryProviderStub' }).props('requiredScope'),
    );
};

describe('PaymentHistory entry', () => {
    it('needs both the payments and the invoice they are for', () => {
        expect(isShown({ payment: { view_list: {} }, invoice: { view: {} } })).toBe(true);
        expect(isShown({ payment: { view_list: {} } })).toBe(false);
        expect(isShown({ invoice: { view: {} } })).toBe(false);
    });
});
