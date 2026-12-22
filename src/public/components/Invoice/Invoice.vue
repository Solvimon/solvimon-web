<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import { CustomerBillingInformation, useIntl } from '@solvimon/solvimon-ui';
import type { InvoiceProps } from './Invoice.types';
import InvoiceHeader from '@/public/components/InvoiceHeader/InvoiceHeader.vue';
import InvoiceBlock from '@/components/invoices/invoiceDetails/InvoiceBlock.vue';
import InvoiceDetailsBlock from '@/components/invoices/invoiceDetails/InvoiceDetailsBlock.vue';

const PaymentHistoryBlock = defineAsyncComponent(
    () => import('@/components/invoices/invoiceDetails/PaymentHistoryBlock.vue'),
);

defineProps<InvoiceProps>();

const { $t } = useIntl();
</script>

<template>
    <div class="sv-invoice sv-root sv-component">
        <InvoiceHeader
            class="sv-invoice__header mb-6"
            :invoice="invoice"
            :payments="payments"
            :invoice-download-service="invoiceDownloadService"
            :configuration="configuration"
        />

        <!--
            The columns wrap on their own widths instead of a breakpoint: this renders in a shadow
            root inside whatever box the host gives it, which is often far narrower than the window,
            and a media query there would measure a width the component does not have. The two bases
            add up to where `lg:` used to split them, so the invoice is never narrower side by side
            than it was, and it takes all the space beyond that.
        -->
        <div class="sv-invoice__body flex flex-wrap gap-x-6 gap-y-3">
            <InvoiceBlock
                v-if="invoice"
                class="sv-invoice__main min-w-0 grow-[999] basis-[44rem]"
                :invoice="invoice"
            />

            <div class="sv-invoice__aside flex min-w-0 grow basis-72 flex-col gap-6">
                <InvoiceDetailsBlock class="sv-invoice__details" :invoice="invoice" />
                <PaymentHistoryBlock
                    v-if="configuration?.showPaymentAttempts && payments?.length"
                    class="sv-invoice__payment-history"
                    :payment-attempts="payments"
                    :customer="invoice.customer"
                />
                <CustomerBillingInformation
                    v-if="configuration.showCustomerBillingInformation"
                    class="sv-invoice__billing-information"
                    :customer="invoice.customer"
                    :title="
                        $t({
                            defaultMessage: 'Your billing information',
                            description:
                                'Title for the billing information on the detailed invoice view',
                            id: 'sdk.invoice_details.customer_billing_information.title',
                        })
                    "
                />
            </div>
        </div>
    </div>
</template>
