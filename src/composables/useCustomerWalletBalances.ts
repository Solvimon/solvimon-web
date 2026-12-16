import type { Customer, CustomerWalletBalancesResponse } from '@solvimon/solvimon-types';
import { computed } from 'vue';
import { createWalletsService } from '@/services/wallets';
import { useService } from '@/composables/useService';
import { usePortalScopes } from '@/composables/usePortalScopes';

export function useCustomerWalletBalances({ customerId }: { customerId: Customer['id'] }) {
    const { getCustomerWalletBalances } = createWalletsService();

    const isAllowed = usePortalScopes().isGranted({ action: 'customer.view_wallet_balances' });
    const { data, execute, apiStatus, error, isPending } = useService({
        service: async () => (isAllowed ? getCustomerWalletBalances(customerId) : undefined),
    });

    const walletBalances = computed<CustomerWalletBalancesResponse | null>(
        () => data.value ?? null,
    );

    return { walletBalances, apiStatus, error, fetch: execute, isPending, isAllowed };
}
