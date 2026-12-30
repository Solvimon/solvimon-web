<script setup lang="ts">
import type { SolvimonPayInvoiceEntryProps } from './PayInvoice.entry.types';
import PayInvoice from './PayInvoice.vue';
import PayInvoiceEntryView from './PayInvoice.entry.view.vue';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('pay-invoice');

defineProps<SolvimonPayInvoiceEntryProps>();

const payInvoiceScope = ACTION_REQUEST_SCOPE_CHECKS['pay-invoice'];
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="payInvoiceScope"
        :required-configuration="{ invoiceId: configuration?.invoiceId }"
    >
        <PayInvoiceEntryView :key="configuration.invoiceId" v-bind="$props">
            <template
                #default="{
                    invoice,
                    isLoading,
                    amount,
                    countryCode,
                    paymentMethodOptions,
                    hasOptionsHiddenByScope,
                    paymentMethods,
                    hasPaymentMethodsError,
                    paymentAttempts,
                    downloadService,
                    refresh,
                    error,
                }"
            >
                <PayInvoice
                    :is-loading="isLoading"
                    :invoice="invoice"
                    :amount="amount"
                    :country-code="countryCode"
                    :payment-method-options="paymentMethodOptions"
                    :has-options-hidden-by-scope="hasOptionsHiddenByScope"
                    :payment-methods="paymentMethods"
                    :has-payment-methods-error="hasPaymentMethodsError"
                    :configuration="configuration"
                    :payment-attempts="paymentAttempts ?? []"
                    :download-service="downloadService"
                    :refresh="refresh"
                    :error="error"
                />
            </template>
        </PayInvoiceEntryView>
    </EntryProvider>
</template>
