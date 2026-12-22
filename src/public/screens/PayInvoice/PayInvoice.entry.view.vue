<script setup lang="ts">
import { getCustomerCountry } from '@solvimon/solvimon-ui';
import { computed } from 'vue';
import type { SolvimonPayInvoiceEntryProps } from './PayInvoice.entry.types';
import { usePortalScopes } from '@/composables/usePortalScopes';
import { useLoadInitialData } from '@/composables/useLoadInitialData';
import { useInvoice } from '@/composables/useInvoice';
import { usePayments } from '@/composables/usePayments';
import { usePaymentMethodOptions } from '@/composables/usePaymentMethodOptions';
import { DEFAULT_PAYMENT_METHOD_FIRST, usePaymentMethods } from '@/composables/usePaymentMethods';
import { isInvoicePayable } from '@/utils/invoiceState';

const props = defineProps<
    Pick<SolvimonPayInvoiceEntryProps, 'portalObject'> & { invoiceId: string }
>();

// Payment history and the ways to pay are each optional to the screen; the scope may withhold them.
const { isGranted } = usePortalScopes();
const mayReadPayments = isGranted({ action: 'payment.view_list' });
const mayReadPaymentMethodOptions = isGranted({ action: 'payment.view_method_options' });

const {
    invoice,
    get: getInvoice,
    downloadInvoicePdf,
    error,
} = useInvoice({ invoiceId: props.invoiceId });
const { payments, get: getPayments } = usePayments();
const { paymentMethodOptions, get: getPaymentMethodOptions } = usePaymentMethodOptions();
const {
    items: paymentMethods,
    error: paymentMethodsError,
    fetchAll: getPaymentMethods,
} = usePaymentMethods({
    customerId: props.portalObject.customer_id,
    order: DEFAULT_PAYMENT_METHOD_FIRST,
});

const getInvoiceAndPaymentMethodOptions = async () => {
    const invoice = await getInvoice();
    // The screen offers no payment on an invoice the API takes none for.
    if (!isInvoicePayable(invoice) || !mayReadPaymentMethodOptions) return;

    await getPaymentMethodOptions({
        customerId: invoice.customer.id,
        invoiceId: invoice.id,
        amount: invoice.open_invoice_amount,
    });
};

const { isLoading } = useLoadInitialData(
    'pay-invoice',
    getInvoiceAndPaymentMethodOptions(),
    mayReadPayments ? getPayments(props.invoiceId) : Promise.resolve(),
    getPaymentMethods(),
);

const refresh = () =>
    Promise.allSettled([getInvoice(), mayReadPayments ? getPayments(props.invoiceId) : undefined]);

const countryCode = computed(() =>
    invoice.value?.customer ? getCustomerCountry(invoice.value.customer) : undefined,
);
</script>

<template>
    <slot
        name="default"
        :invoice="invoice"
        :is-loading="isLoading"
        :amount="invoice?.open_invoice_amount"
        :country-code="countryCode"
        :payment-method-options="paymentMethodOptions"
        :payment-methods="paymentMethods"
        :has-payment-methods-error="Boolean(paymentMethodsError)"
        :payment-attempts="payments"
        :download-service="downloadInvoicePdf"
        :refresh="refresh"
        :error="error"
    />
</template>
