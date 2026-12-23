<script setup lang="ts">
import { computed } from 'vue';
import type { SolvimonInvoiceEntryProps } from './Invoice.entry.types';
import Invoice from './Invoice.vue';
import InvoiceEntryView from '@/components/invoices/InvoiceEntryView.vue';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('invoice');

const props = defineProps<SolvimonInvoiceEntryProps>();

const resolvedProps = computed<SolvimonInvoiceEntryProps>(() => ({
    ...props,
    configuration: {
        showCustomerBillingInformation: true,
        showDownloadButton: true,
        showPaymentAttempts: true,
        ...props.configuration,
    },
}));
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="{ action: 'invoice.view' }"
        :required-configuration="{ invoiceId: configuration?.invoiceId }"
    >
        <InvoiceEntryView
            :key="resolvedProps.configuration.invoiceId"
            :invoice-id="resolvedProps.configuration.invoiceId"
        >
            <template #default="{ invoice, payments, invoiceDownloadService }">
                <Invoice
                    v-if="invoice"
                    :invoice="invoice"
                    :invoice-download-service="invoiceDownloadService"
                    :payments="payments.payments.value"
                    :configuration="resolvedProps.configuration"
                />
            </template>
        </InvoiceEntryView>
    </EntryProvider>
</template>
