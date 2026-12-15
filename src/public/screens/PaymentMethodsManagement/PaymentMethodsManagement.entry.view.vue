<script setup lang="ts">
import type { SolvimonPaymentMethodsManagementEntryProps } from './PaymentMethodsManagement.entry.types';
import { useCustomer } from '@/composables/useCustomer';
import { usePaymentMethods } from '@/composables/usePaymentMethods';
import { usePaymentMethodOptions } from '@/composables/usePaymentMethodOptions';
import { useLoadInitialData } from '@/composables/useLoadInitialData';
import { useLogger } from '@/components/providers';

const props = defineProps<SolvimonPaymentMethodsManagementEntryProps>();

const customerId = props.portalObject.customer_id;

const { customer, get: fetchCustomer } = useCustomer({ customerId });

const {
    items: paymentMethods,
    error: paymentMethodsError,
    fetchInitial,
} = usePaymentMethods({
    // This screen names the failure `PAYMENT_METHODS_LOAD_FAILED` below, for any load that fails.
    // Without this the host would also hear the list's own unnamed report for the same one.
    customerId,
    reportsFailuresItself: true,
});

const { paymentMethodOptions, get: fetchPaymentMethodOptions } = usePaymentMethodOptions();

const logger = useLogger();

/**
 * The list keeps its own rejection, so the load resolves either way and nothing above it reports
 * the failure. The screen says so to the customer; this is what says so to the host, under a code
 * of its own rather than the request service's generic one.
 */
const loadPaymentMethods = () =>
    fetchInitial().then(() => {
        if (!paymentMethodsError.value) return;

        logger.error(
            'PAYMENT_METHODS_LOAD_FAILED',
            'Failed to load the stored payment methods',
            { customerId },
            paymentMethodsError.value,
        );
    });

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
        :is-loading="isLoading"
        :refresh-payment-methods="loadPaymentMethods"
    />
</template>
