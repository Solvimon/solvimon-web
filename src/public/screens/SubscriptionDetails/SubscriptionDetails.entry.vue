<script setup lang="ts">
import type { SolvimonSubscriptionDetailsEntryProps } from './SubscriptionDetails.entry.types';
import SubscriptionDetails from './SubscriptionDetails.vue';
import SubscriptionDetailsEntryView from './SubscriptionDetails.entry.view.vue';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('subscription-details');

defineProps<SolvimonSubscriptionDetailsEntryProps>();
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="{ action: 'pricing_plan_subscription.view' }"
        :required-configuration="{ subscriptionId: configuration?.subscriptionId }"
    >
        <SubscriptionDetailsEntryView :key="configuration.subscriptionId" v-bind="$props">
            <template
                #default="{
                    subscription,
                    schedulesData,
                    customer,
                    paymentMethods,
                    hasPaymentMethodsError,
                    walletBalances,
                    onDemandItems,
                    onDemandScheduleId,
                    hasWalletBalancesError,
                    isLoading,
                    error,
                    refreshWalletBalances,
                    refreshPaymentMethods,
                    refreshSubscription,
                }"
            >
                <SubscriptionDetails
                    :subscription="subscription"
                    :schedules-data="schedulesData"
                    :customer="customer"
                    :avatar="branding?.emblem?.public_url ?? undefined"
                    :show-view-invoice-button="configuration.showViewInvoiceButton"
                    :payment-acceptors="configuration.paymentAcceptors"
                    :payment-methods="paymentMethods"
                    :has-payment-methods-error="hasPaymentMethodsError"
                    :wallet-balances="walletBalances"
                    :on-demand-items="onDemandItems"
                    :on-demand-schedule-id="onDemandScheduleId"
                    :has-wallet-balances-error="hasWalletBalancesError"
                    :is-loading="isLoading"
                    :error="error"
                    @top-up-charged="refreshWalletBalances"
                    @auto-top-up-saved="refreshWalletBalances"
                    @auto-top-up-cancelled="refreshWalletBalances"
                    @payment-method-stored="refreshPaymentMethods"
                    @subscription-changed="refreshSubscription"
                />
            </template>
        </SubscriptionDetailsEntryView>
    </EntryProvider>
</template>
