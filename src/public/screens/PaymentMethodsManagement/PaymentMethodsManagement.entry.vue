<script setup lang="ts">
import type { SolvimonPaymentMethodsManagementEntryProps } from './PaymentMethodsManagement.entry.types';
import PaymentMethodsManagement from './PaymentMethodsManagement.vue';
import PaymentMethodsManagementEntryView from './PaymentMethodsManagement.entry.view.vue';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';
import LoadFailedNotice from '@/components/shared/LoadFailedNotice.vue';

const componentName = getComponentName('payment-methods-management');

defineProps<SolvimonPaymentMethodsManagementEntryProps>();

const paymentMethodsScope = ACTION_REQUEST_SCOPE_CHECKS['view-all-payment-methods'];
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="paymentMethodsScope"
    >
        <PaymentMethodsManagementEntryView v-bind="$props">
            <template
                #default="{
                    customer,
                    paymentMethods,
                    hasPaymentMethodsError,
                    paymentMethodOptions,
                    hasOptionsHiddenByScope,
                    isLoading,
                    refreshPaymentMethods,
                }"
            >
                <!-- The screen manages the customer's methods, so it has nothing to show without them. -->
                <LoadFailedNotice
                    v-if="!isLoading && !customer"
                    class="sv-payment-methods-management"
                />
                <PaymentMethodsManagement
                    v-else-if="customer"
                    :is-loading="isLoading"
                    :payment-methods="paymentMethods"
                    :has-payment-methods-error="hasPaymentMethodsError"
                    :payment-method-options="paymentMethodOptions"
                    :has-options-hidden-by-scope="hasOptionsHiddenByScope"
                    :customer="customer"
                    @set-default="refreshPaymentMethods"
                    @delete="refreshPaymentMethods"
                    @added="refreshPaymentMethods"
                />
            </template>
        </PaymentMethodsManagementEntryView>
    </EntryProvider>
</template>
