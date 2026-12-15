import type { PaymentMethod } from '@solvimon/solvimon-types';
import { useIncrementalLoading } from './useIncrementalLoading';
import { createPaymentMethodsService } from '@/services/paymentMethods';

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
    reportsFailuresItself,
}: {
    customerId: string;
    pageSize?: number;
    order?: PaymentMethodsOrder;
    /** Passed on: a caller that names the failure itself does not want it named twice. */
    reportsFailuresItself?: boolean;
}) {
    const { getPaymentMethods } = createPaymentMethodsService();

    const service = async (page: number) =>
        getPaymentMethods({
            customerId,
            pagination: { page, pageSize, ...order },
        });

    return useIncrementalLoading<PaymentMethod>({
        id: 'payment-methods',
        service,
        reportsFailuresItself,
    });
}
