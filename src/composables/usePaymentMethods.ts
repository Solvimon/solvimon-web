import type { PaymentMethod } from '@solvimon/solvimon-types';
import { useIncrementalLoading } from './useIncrementalLoading';
import { createPaymentMethodsService } from '@/services/paymentMethods';
import { usePortalScopes } from '@/composables/usePortalScopes';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';

export interface PaymentMethodsOrder {
    orderBy: 'created_at' | 'status' | 'type' | 'default';
    orderDirection: 'asc' | 'desc';
}

/** The customer's default method first, as the API sorts it. */
export const DEFAULT_PAYMENT_METHOD_FIRST: PaymentMethodsOrder = {
    orderBy: 'default',
    orderDirection: 'desc',
};

export function usePaymentMethods({
    customerId,
    pageSize = 15,
    order,
}: {
    customerId: string;
    pageSize?: number;
    order?: PaymentMethodsOrder;
}) {
    const { getPaymentMethods } = createPaymentMethodsService();
    const logger = useLogger();

    const service = async (page: number) =>
        getPaymentMethods({
            customerId,
            pagination: { page, pageSize, ...order },
        });

    const methods = useIncrementalLoading<PaymentMethod>({
        id: 'payment-methods',
        service,
        isAllowed: usePortalScopes().isGranted({ action: 'payment_method.view_list' }),
        // Named here for every screen that reads the methods, rather than left to the list's
        // unnamed report or named again by each of them.
        reportsFailuresItself: true,
    });

    /** The list keeps its own rejection, so a failed load resolves and only `error` says so. */
    const reporting =
        <T>(fetch: () => Promise<T>) =>
        async () => {
            const result = await fetch();

            if (methods.error.value) {
                logger.error(
                    'PAYMENT_METHODS_LOAD_FAILED',
                    'Failed to load the stored payment methods',
                    { customerId },
                    methods.error.value,
                );
            }

            return result;
        };

    return {
        ...methods,
        fetchInitial: reporting(methods.fetchInitial),
        fetchMore: reporting(methods.fetchMore),
        fetchAll: reporting(methods.fetchAll),
    };
}
