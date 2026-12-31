<script setup lang="ts">
import { computed } from 'vue';
import type { SolvimonPayInvoiceEntryProps } from './PayInvoice.entry.types';
import PayInvoice from './PayInvoice.vue';
import PayInvoiceEntryView from './PayInvoice.entry.view.vue';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('pay-invoice');

const props = defineProps<SolvimonPayInvoiceEntryProps>();

const invoiceId = computed(() =>
    props.portalObject?.type === 'PAY_INVOICE' || props.portalObject?.type === 'INVOICE'
        ? props.portalObject.invoice?.id
        : props.configuration?.invoiceId,
);

const payInvoiceScope = ACTION_REQUEST_SCOPE_CHECKS['pay-invoice'];
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER', 'INVOICE', 'PAY_INVOICE']"
        :required-scope="payInvoiceScope"
        :required-configuration="{ invoiceId }"
    >
        <PayInvoiceEntryView
            v-if="invoiceId"
            :key="invoiceId"
            :invoice-id="invoiceId"
            :portal-object="portalObject"
        >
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
                    :configuration="{ ...configuration, invoiceId }"
                    :payment-attempts="paymentAttempts ?? []"
                    :download-service="downloadService"
                    :refresh="refresh"
                    :error="error"
                />
            </template>
        </PayInvoiceEntryView>
    </EntryProvider>
</template>
