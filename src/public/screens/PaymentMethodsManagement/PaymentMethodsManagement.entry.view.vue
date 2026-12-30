<script setup lang="ts">
import type { SolvimonPaymentMethodsManagementEntryProps } from './PaymentMethodsManagement.entry.types';
import { useCustomer } from '@/composables/useCustomer';
import { usePaymentMethods } from '@/composables/usePaymentMethods';
import { usePaymentMethodOptions } from '@/composables/usePaymentMethodOptions';
import { useLoadInitialData } from '@/composables/useLoadInitialData';

const props = defineProps<SolvimonPaymentMethodsManagementEntryProps>();

const customerId = props.portalObject.customer_id;

const { customer, get: fetchCustomer } = useCustomer({ customerId });

const {
    items: paymentMethods,
    error: paymentMethodsError,
    fetchInitial: loadPaymentMethods,
} = usePaymentMethods({ customerId });

const {
    paymentMethodOptions,
    hasOptionsHiddenByScope,
    get: fetchPaymentMethodOptions,
} = usePaymentMethodOptions();

const { isLoading } = useLoadInitialData(
    'payment-methods-management',
    fetchCustomer.execute(),
    loadPaymentMethods(),
    fetchPaymentMethodOptions({ customerId }),
);
</script>

<template>
    <slot
        name="default"
        :customer="customer"
        :payment-methods="paymentMethods"
        :has-payment-methods-error="Boolean(paymentMethodsError)"
        :payment-method-options="paymentMethodOptions"
        :has-options-hidden-by-scope="hasOptionsHiddenByScope"
        :is-loading="isLoading"
        :refresh-payment-methods="loadPaymentMethods"
    />
</template>
