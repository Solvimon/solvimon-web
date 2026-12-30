<script setup lang="ts">
import PaymentHistory from './PaymentHistory.vue';
import PaymentHistoryEntryView from './PaymentHistory.entry.view.vue';
import type { SolvimonPaymentHistoryEntryProps } from './PaymentHistory.entry.types';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('payment-history');

defineProps<SolvimonPaymentHistoryEntryProps>();
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="{ all: [{ action: 'invoice.view' }, { action: 'payment.view_list' }] }"
        :required-configuration="{ invoiceId: configuration?.invoiceId }"
    >
        <PaymentHistoryEntryView :key="configuration.invoiceId" v-bind="$props">
            <template #default="{ invoice, paymentAttempts }">
                <PaymentHistory
                    v-if="invoice && paymentAttempts"
                    :customer="invoice.customer"
                    :payment-attempts="paymentAttempts"
                />
            </template>
        </PaymentHistoryEntryView>
    </EntryProvider>
</template>
