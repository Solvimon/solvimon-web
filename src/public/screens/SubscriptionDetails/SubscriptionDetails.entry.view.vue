<script setup lang="ts">
import { computed } from 'vue';
import { ApiStatus } from '@solvimon/solvimon-types';
import type { SolvimonSubscriptionDetailsEntryProps } from './SubscriptionDetails.entry.types';
import { useSubscription } from '@/composables/useSubscription';
import { useCustomer } from '@/composables/useCustomer';
import { usePaymentMethods } from '@/composables/usePaymentMethods';
import { useCustomerWalletBalances } from '@/composables/useCustomerWalletBalances';
import { recoverable, useLoadInitialData } from '@/composables/useLoadInitialData';
import { useChargeableOnDemandItems } from '@/composables/useChargeableOnDemandItems';
import { useLogger } from '@/components/providers';
import { getSchedulesWithPlanData } from '@/utils/pricingPlanScheduleOverrides';
import { withTopUpWalletsFromPlan } from '@/public/components/CustomerWalletBalances/CustomerWalletBalances.lib';

const props = defineProps<SolvimonSubscriptionDetailsEntryProps>();

const customerId = props.portalObject.customer_id;

const {
    subscription,
    get: fetchSubscription,
    error,
} = useSubscription({ subscriptionId: props.configuration.subscriptionId });

const logger = useLogger();

/** A failed reload keeps the subscription already on screen; only a failed first load replaces it. */
const loadError = computed(() => (subscription.value ? null : error.value));

const refreshSubscription = () =>
    fetchSubscription().catch((refreshError: unknown) => {
        logger.error(
            'SUBSCRIPTION_LOAD_FAILED',
            'Failed to reload the subscription after it changed',
            {},
            refreshError,
        );
    });

const { customer, get: fetchCustomer } = useCustomer({ customerId });

const {
    items: paymentMethods,
    error: paymentMethodsError,
    fetchAll: fetchPaymentMethods,
} = usePaymentMethods({ customerId });

const {
    walletBalances,
    apiStatus: walletBalancesApiStatus,
    fetch: fetchWalletBalances,
} = useCustomerWalletBalances({ customerId });

const { isLoading } = useLoadInitialData(
    'subscription-details',
    fetchSubscription(),
    fetchCustomer.execute(),
    fetchPaymentMethods(),
    recoverable(fetchWalletBalances()),
);

const {
    items: onDemandItems,
    scheduleId: onDemandScheduleId,
    response: onDemandResponse,
} = useChargeableOnDemandItems({
    subscription,
});

const schedulesData = computed(() =>
    subscription.value ? getSchedulesWithPlanData(subscription.value) : [],
);

const walletBalanceItems = computed(() =>
    withTopUpWalletsFromPlan(
        walletBalances.value?.wallet_balances ?? [],
        onDemandResponse.value,
        subscription.value?.billing_currency,
    ),
);

const hasWalletBalancesError = computed(() => walletBalancesApiStatus.value === ApiStatus.Failed);

/**
 * Handed to the screen, which fires it at an event and forgets it. The failure is kept in
 * `apiStatus` for the screen to show, and reported by the request service; the rejection itself
 * would otherwise reach the host's page, where nothing of the SDK can answer for it.
 */
const refreshWalletBalances = () => fetchWalletBalances().catch(() => {});
</script>

<template>
    <slot
        name="default"
        :subscription="subscription"
        :schedules-data="schedulesData"
        :customer="customer"
        :payment-methods="paymentMethods"
        :has-payment-methods-error="Boolean(paymentMethodsError)"
        :wallet-balances="walletBalanceItems"
        :on-demand-items="onDemandItems"
        :on-demand-schedule-id="onDemandScheduleId"
        :has-wallet-balances-error="hasWalletBalancesError"
        :is-loading="isLoading"
        :error="loadError"
        :refresh-wallet-balances="refreshWalletBalances"
        :refresh-payment-methods="fetchPaymentMethods"
        :refresh-subscription="refreshSubscription"
    />
</template>
