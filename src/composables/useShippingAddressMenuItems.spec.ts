import { useShippingAddressMenuItems } from './useShippingAddressMenuItems';
import type { ShippingAddress } from '@/types/shippingAddress';

const granted = vi.hoisted(() => new Set<string>());

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

vi.mock('@/composables/usePortalScope', async () => {
    const { isGranted } = await import('@/scopes');
    return {
        usePortalScope: () => ({
            isGranted: (check: Parameters<typeof isGranted>[1]) =>
                isGranted(
                    {
                        shipping_address: {
                            create: granted.has('shipping_address.create') ? {} : undefined,
                            edit: granted.has('shipping_address.edit')
                                ? { fields: ['address.line1'] }
                                : undefined,
                            deprecate: granted.has('shipping_address.deprecate') ? {} : undefined,
                        },
                    },
                    check,
                ),
        }),
    };
});

const address = { id: 'shad_1' } as unknown as ShippingAddress;

const itemsFor = (operations: string[]) => {
    granted.clear();
    operations.forEach((operation) => granted.add(operation));
    const { getMenuItems } = useShippingAddressMenuItems({ onEdit: vi.fn(), onDelete: vi.fn() });
    return getMenuItems(address);
};

describe('useShippingAddressMenuItems', () => {
    it('offers editing and deleting with the scope for both', () => {
        expect(itemsFor(['shipping_address.create', 'shipping_address.deprecate'])).toHaveLength(2);
    });

    it('offers only deleting when it may not store a new address', () => {
        expect(itemsFor(['shipping_address.deprecate'])).toHaveLength(1);
    });

    it('offers nothing when it may only change an address in place', () => {
        expect(itemsFor(['shipping_address.edit'])).toEqual([]);
    });
});
