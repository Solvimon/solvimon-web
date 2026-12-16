import type { PaymentMethod } from '@solvimon/solvimon-types';
import { useIntl, type ContextMenuOption, type ContextMenuProps } from '@solvimon/solvimon-ui';
import { usePortalScopes } from '@/composables/usePortalScopes';

export function usePaymentMethodContextMenuOptions({
    onSetDefault,
    onDeleteRequest,
}: {
    onDeleteRequest: (paymentMethod: PaymentMethod) => void;
    onSetDefault: (paymentMethod: PaymentMethod) => void;
}) {
    const { $t } = useIntl();
    const { isGranted } = usePortalScopes();
    // The fields `setDefaultPaymentMethod` and `archivePaymentMethod` send.
    const canSetDefault = isGranted({ action: 'payment_method.edit', field: 'is_default' });
    const canDelete = isGranted({ action: 'payment_method.edit', field: 'status' });

    const getContextMenuItems = (paymentMethod: PaymentMethod): ContextMenuProps['items'] => {
        const items: ContextMenuOption[] = [];

        if (canSetDefault && !paymentMethod.is_default) {
            items.push({
                label: $t({
                    defaultMessage: 'Set as default',
                    id: 'payment_method.context_menu.set_as_default.label',
                    description: 'Context menu option for setting the default payment method',
                }),
                onClick: () => onSetDefault(paymentMethod),
            });
        }

        if (canDelete) {
            items.push({
                label: $t({
                    defaultMessage: 'Delete',
                    id: 'payment_method.context_menu.delete.label',
                    description: 'Context menu option for deleting the payment method',
                }),
                onClick: () => onDeleteRequest(paymentMethod),
            });
        }

        // No menu at all when the scope leaves nothing in it.
        return items.length > 0 ? items : undefined;
    };

    return { getContextMenuItems };
}
