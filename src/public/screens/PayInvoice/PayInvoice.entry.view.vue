<script setup lang="ts">
import { getCustomerCountry } from '@solvimon/solvimon-ui';
import { computed } from 'vue';
import type { SolvimonPayInvoiceEntryProps } from './PayInvoice.entry.types';
import { usePortalScope } from '@/composables/usePortalScope';
import { useLoadInitialData } from '@/composables/useLoadInitialData';
import { useInvoice } from '@/composables/useInvoice';
import { usePayments } from '@/composables/usePayments';
import { usePaymentMethodOptions } from '@/composables/usePaymentMethodOptions';
import { DEFAULT_PAYMENT_METHOD_FIRST, usePaymentMethods } from '@/composables/usePaymentMethods';
import { isInvoicePayable } from '@/utils/invoiceState';

const props = defineProps<
    Pick<SolvimonPayInvoiceEntryProps, 'portalObject'> & { invoiceId: string }
>();

const mayDownload = usePortalScope().isGranted({ action: 'invoice.download' });

const {
    invoice,
    get: getInvoice,
    downloadInvoicePdf,
    error,
} = useInvoice({ invoiceId: props.invoiceId });
const { payments, get: getPayments } = usePayments();
const {
    paymentMethodOptions,
    hasOptionsHiddenByScope,
    get: getPaymentMethodOptions,
} = usePaymentMethodOptions();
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
    if (!isInvoicePayable(invoice)) return;

    await getPaymentMethodOptions({
        customerId: invoice.customer.id,
        invoiceId: invoice.id,
        amount: invoice.open_invoice_amount,
    });
};

const { isLoading } = useLoadInitialData(
    'pay-invoice',
    getInvoiceAndPaymentMethodOptions(),
    getPayments(props.invoiceId),
    getPaymentMethods(),
);

const refresh = () => Promise.allSettled([getInvoice(), getPayments(props.invoiceId)]);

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
        :has-options-hidden-by-scope="hasOptionsHiddenByScope"
        :payment-methods="paymentMethods"
        :has-payment-methods-error="Boolean(paymentMethodsError)"
        :payment-attempts="payments"
        :download-service="mayDownload ? downloadInvoicePdf : undefined"
        :refresh="refresh"
        :error="error"
    />
</template>
