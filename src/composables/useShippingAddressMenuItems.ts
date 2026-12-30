import { useIntl, type ContextMenuOption } from '@solvimon/solvimon-ui';
import type { ShippingAddress } from '@/types/shippingAddress';
import { usePortalScope } from '@/composables/usePortalScope';
import { EDIT_SHIPPING_ADDRESS_SCOPE_CHECK } from '@/scopes/portalScopeChecks';

/** What can be done with a shipping address, the same wherever its menu is. */
export function useShippingAddressMenuItems({
    onEdit,
    onDelete,
}: {
    onEdit: (address: ShippingAddress) => void;
    onDelete: (address: ShippingAddress) => void;
}) {
    const { $t } = useIntl();
    const { isGranted } = usePortalScope();
    const canEdit = isGranted(EDIT_SHIPPING_ADDRESS_SCOPE_CHECK);
    const canDelete = isGranted({ action: 'shipping_address.deprecate' });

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
