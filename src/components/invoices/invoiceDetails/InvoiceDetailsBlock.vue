<script setup lang="ts">
import { Amount as AmountDisplay, Section, Typography, useIntl } from '@solvimon/solvimon-ui';
import type { Invoice } from '@solvimon/solvimon-types';
import { getInvoiceTimezone } from '@/utils/invoiceState';

defineProps<{
    invoice: Invoice;
}>();

const { $t, formatDate } = useIntl();
</script>

<template>
    <Section
        class="sv-invoice-details"
        :title="
            $t({
                defaultMessage: 'Invoice details',
                description: 'Title for the invoice details block on the invoice overview page',
                id: 'sdk.invoice_details.invoice_details_block.title',
            })
        "
    >
        <div v-if="invoice" class="sv-invoice-details__body flex flex-col gap-2">
            <div class="sv-invoice-details__row">
                <Typography variant="caps-heading" class="sv-invoice-details__label">
                    {{
                        $t({
                            defaultMessage: 'Invoice date',
                            description:
                                'Title for the invoice date in invoice details block on the invoice overview page',
                            id: 'sdk.invoice_details.invoice_details_block.invoice_date',
                        })
                    }}
                </Typography>
                <Typography
                    v-if="invoice.invoice_date"
                    variant="body-xs"
                    class="sv-invoice-details__value"
                    >{{
                        formatDate({
                            date: invoice.invoice_date,
                            format: 'date',
                            timezone: getInvoiceTimezone(invoice),
                            offsetType: 'offsetted',
                        })
                    }}</Typography
                >
            </div>
            <div class="sv-invoice-details__row">
                <Typography variant="caps-heading" class="sv-invoice-details__label">
                    {{
                        $t({
                            defaultMessage: 'Due date',
                            description:
                                'Title for the due date in invoice details block on the invoice overview page',
                            id: 'sdk.invoice_details.invoice_details_block.due_date',
                        })
                    }}
                </Typography>
                <Typography
                    v-if="invoice.due_date"
                    variant="body-xs"
                    class="sv-invoice-details__value"
                    >{{
                        formatDate({
                            date: invoice.due_date,
                            format: 'date',
                            timezone: getInvoiceTimezone(invoice),
                            offsetType: 'offsetted',
                        })
                    }}</Typography
                >
            </div>
            <template v-if="invoice.payment_status === 'PARTIALLY_PAID'">
                <div
                    v-if="invoice.paid_invoice_amount"
                    class="sv-invoice-details__row sv-invoice-details__paid"
                >
                    <Typography variant="caps-heading" class="sv-invoice-details__label">
                        {{
                            $t({
                                defaultMessage: 'Already paid',
                                description:
                                    'Title for what has been paid so far on a partly paid invoice in the invoice details block on the invoice overview page',
                                id: 'sdk.invoice_details.invoice_details_block.already_paid',
                            })
                        }}
                    </Typography>
                    <Typography variant="body-xs" class="sv-invoice-details__value">
                        <AmountDisplay :value="invoice.paid_invoice_amount" />
                    </Typography>
                </div>
                <div
                    v-if="invoice.open_invoice_amount"
                    class="sv-invoice-details__row sv-invoice-details__due"
                >
                    <Typography variant="caps-heading" class="sv-invoice-details__label">
                        {{
                            $t({
                                defaultMessage: 'Amount due',
                                description:
                                    'Title for what is still to be paid on a partly paid invoice in the invoice details block on the invoice overview page',
                                id: 'sdk.invoice_details.invoice_details_block.amount_due',
                            })
                        }}
                    </Typography>
                    <Typography variant="body-xs" class="sv-invoice-details__value">
                        <AmountDisplay :value="invoice.open_invoice_amount" />
                    </Typography>
                </div>
            </template>
        </div>
    </Section>
</template>
