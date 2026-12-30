import { useIntl, type ContextMenuOption } from '@solvimon/solvimon-ui';
import type { PaymentAcceptor } from '@solvimon/solvimon-types';
import { usePortalScope } from '@/composables/usePortalScope';
import {
    DELETE_PAYMENT_ACCEPTOR_SCOPE_CHECK,
    EDIT_PAYMENT_ACCEPTOR_SCOPE_CHECK,
} from '@/scopes/portalScopeChecks';

/** What can be done with a payment acceptor, the same wherever its menu is. */
export function usePaymentAcceptorMenuItems({
    onEdit,
    onDelete,
}: {
    onEdit: (paymentAcceptor: PaymentAcceptor) => void;
    onDelete: (paymentAcceptor: PaymentAcceptor) => void;
}) {
    const { $t } = useIntl();
    const { isGranted } = usePortalScope();
    const canEdit = isGranted(EDIT_PAYMENT_ACCEPTOR_SCOPE_CHECK);
    const canDelete = isGranted(DELETE_PAYMENT_ACCEPTOR_SCOPE_CHECK);

    const getMenuItems = (paymentAcceptor: PaymentAcceptor): ContextMenuOption[] => [
        ...(canEdit
            ? [
                  {
                      label: $t({
                          defaultMessage: 'Edit',
                          id: 'payment_acceptor.context_menu.edit.label',
                          description: 'Menu option that opens the form to change a bank account',
                      }),
                      onClick: () => onEdit(paymentAcceptor),
                  },
              ]
            : []),
        ...(canDelete
            ? [
                  {
                      label: $t({
                          defaultMessage: 'Delete',
                          id: 'payment_acceptor.context_menu.delete.label',
                          description: 'Menu option that deletes a bank account',
                      }),
                      onClick: () => onDelete(paymentAcceptor),
                  },
              ]
            : []),
    ];

    return { getMenuItems };
}
