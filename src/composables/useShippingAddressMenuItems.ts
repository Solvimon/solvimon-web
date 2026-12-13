import { useIntl, type ContextMenuOption } from '@solvimon/solvimon-ui';
import type { ShippingAddress } from '@/types/shippingAddress';
import { usePortalScopes } from '@/composables/usePortalScopes';

/** What can be done with a shipping address, the same wherever its menu is. */
export function useShippingAddressMenuItems({
    onEdit,
    onDelete,
}: {
    onEdit: (address: ShippingAddress) => void;
    onDelete: (address: ShippingAddress) => void;
}) {
    const { $t } = useIntl();
    const { allows } = usePortalScopes();
    // An edit stores the new address and retires the old one, so orders keep the one they shipped to.
    const canEdit = allows(['shipping_address.create', 'shipping_address.deprecate']);
    const canDelete = allows('shipping_address.deprecate');

    const getMenuItems = (address: ShippingAddress): ContextMenuOption[] => [
        ...(canEdit
            ? [
                  {
                      label: $t({
                          defaultMessage: 'Edit',
                          id: 'shipping_address.context_menu.edit.label',
                          description:
                              'Menu option that opens the form to change a shipping address',
                      }),
                      onClick: () => onEdit(address),
                  },
              ]
            : []),
        ...(canDelete
            ? [
                  {
                      label: $t({
                          defaultMessage: 'Delete',
                          id: 'shipping_address.context_menu.delete.label',
                          description: 'Menu option that deletes a shipping address',
                      }),
                      onClick: () => onDelete(address),
                  },
              ]
            : []),
    ];

    return { getMenuItems };
}
