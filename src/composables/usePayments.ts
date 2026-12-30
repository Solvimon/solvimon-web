import type { Invoice } from '@solvimon/solvimon-types';
import { createPaymentsService } from '@/services/payments';
import { usePortalScope } from '@/composables/usePortalScope';
import { useService } from '@/composables/useService';

export function usePayments() {
    const { getPayments } = createPaymentsService();
    const isAllowed = usePortalScope().isGranted({ action: 'payment.view_list' });
    const { data, execute, error, apiStatus, isPending } = useService({
        service: getPayments,
        isCollection: true,
    });

    const get = async (invoiceId: Invoice['id']): Promise<void> => {
        if (isAllowed) await execute(invoiceId);
    };

    return { payments: data, get, error, apiStatus, isPending };
}
