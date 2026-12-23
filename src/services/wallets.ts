import type { Customer, CustomerWalletBalancesResponse } from '@solvimon/solvimon-types';
import { withExpand } from '@solvimon/solvimon-ui';
import { createRequestService } from './requests';
import { buildUrl } from './requests.lib';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';
import { EXPAND_ALL } from '@/constants';

interface WalletsService {
    getCustomerWalletBalances: (
        customerId: Customer['id'],
    ) => Promise<CustomerWalletBalancesResponse>;
}

export function createWalletsService(): WalletsService {
    const request = createRequestService();
    const config = useConfig();

    async function getCustomerWalletBalances(
        customerId: Customer['id'],
    ): Promise<CustomerWalletBalancesResponse> {
        return request<CustomerWalletBalancesResponse>({
            operation: 'customer.view_wallet_balances',
            url: buildUrl(
                config.apiUrls.config,
                'portal',
                'customers',
                customerId,
                'wallets',
                'balance',
            ),
            query: withExpand({ expandParams: EXPAND_ALL }),
            options: {
                method: 'POST',
                // Every screen that reads the balances draws the block's own failure and keeps it
                // out of the load, so a host alerting on error level would be paged for something
                // the customer has already been told.
                isExpectedFailure: true,
            },
            data: {},
        });
    }

    return {
        getCustomerWalletBalances,
    };
}
