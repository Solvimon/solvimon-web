<script setup lang="ts">
import { InvoiceSummary, InfoBlock, useIntl, Section } from '@solvimon/solvimon-ui';
import type { Invoice } from '@solvimon/solvimon-types';
import { computed } from 'vue';
import InvoiceCreditsBreakdown from './InvoiceCreditsBreakdown.vue';
import { useViewport } from '@/composables/useViewport';
import { isInvoiceDownloadable, withInvoiceTimezone } from '@/utils/invoiceState';

const props = defineProps<{
    invoice: Invoice;
}>();

const datedInvoice = computed(() => withInvoiceTimezone(props.invoice));

const { $t } = useIntl();

const { isMobileViewport: isSmallScreen } = useViewport();
</script>

<template>
    <Section
        class="sv-invoice__summary"
        :title="
            $t({
                defaultMessage: 'Invoice',
                description: 'Title for the invoice block on the invoice details page',
                id: 'sdk.invoice_details.invoice.title',
            })
        "
    >
        <div class="sv-invoice__summary-body" :class="{ 'p-6 pt-2': !isSmallScreen }">
            <InfoBlock
                v-if="isSmallScreen && isInvoiceDownloadable(invoice)"
                variant="info"
                has-icon
                class="sv-invoice__download-hint justify-center border-gray-100 bg-gray-50 font-semibold text-gray-800"
                >{{
                    $t({
                        defaultMessage: 'Download the PDF for a full breakdown',
                        description: 'Download the PDF for a full breakdown',
                        id: 'sdk.invoice_details.invoice.download_pdf',
                    })
                }}</InfoBlock
            >
            <InvoiceSummary
                class="sv-invoice__summary-content"
                :invoice="datedInvoice"
                :is-expandable="!isSmallScreen"
            >
                <template #logo> <slot name="logo" /> </template
            ></InvoiceSummary>
            <InvoiceCreditsBreakdown
                class="sv-invoice__credits-breakdown"
                :invoice="invoice"
            /></div
    ></Section>
</template>
