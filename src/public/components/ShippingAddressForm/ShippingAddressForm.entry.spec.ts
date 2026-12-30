import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import type { CustomerPortalScope, ShippingAddressScope } from '@solvimon/solvimon-types';
import ShippingAddressFormEntry from './ShippingAddressForm.entry.vue';
import { isGranted } from '@/scopes';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

vi.mock('./ShippingAddressForm.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./ShippingAddressForm.entry.view.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/providers', () => ({
    EntryProvider: defineComponent({
        name: 'EntryProviderStub',
        props: ['entry', 'componentName', 'allowedPortalTypes', 'requiredScope'],
        template: '<div />',
    }),
}));

const isShown = (scope: CustomerPortalScope, shippingAddressId?: string) => {
    const wrapper = mount(ShippingAddressFormEntry, {
        props: {
            environment: 'TEST',
            portalObject: createTestPortalObject(),
            ...(shippingAddressId && { configuration: { shippingAddressId } }),
        },
    });
    return isGranted(
        scope,
        wrapper.findComponent({ name: 'EntryProviderStub' }).props('requiredScope'),
    );
};

const withAddresses = (shipping_address: ShippingAddressScope): CustomerPortalScope => ({
    customer: { view: {} },
    shipping_address,
});

describe('ShippingAddressForm entry', () => {
    it('needs the customer and the grant to create an address to add one', () => {
        expect(isShown(withAddresses({ create: {} }))).toBe(true);
        expect(isShown(withAddresses({ view_list: {}, deprecate: {} }))).toBe(false);
        expect(isShown({ shipping_address: { create: {} } })).toBe(false);
    });

    it('needs to find, replace and retire an address to edit one', () => {
        expect(isShown(withAddresses({ create: {}, deprecate: {}, view_list: {} }), 'shad_1')).toBe(
            true,
        );
        expect(isShown(withAddresses({ create: {}, deprecate: {} }), 'shad_1')).toBe(false);
        expect(isShown(withAddresses({ create: {}, view_list: {} }), 'shad_1')).toBe(false);
    });
});
