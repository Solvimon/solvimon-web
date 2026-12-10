<script setup lang="ts">
import {
    Typography,
    formatEnum,
    Chip,
    type ChipIntent,
    PaymentMethod,
    useIntl,
    Section,
} from '@solvimon/solvimon-ui';
import type { Customer, Payment } from '@solvimon/solvimon-types';
import { computed } from 'vue';

const { $t, formatDate } = useIntl();

const props = defineProps<{
    paymentAttempts: Payment[];
    customer: Customer;
}>();

// Reversed in script rather than in CSS, so screen readers meet them in the order they are seen.
const reversedAttempts = computed(() => [...props.paymentAttempts].reverse());

const intentMapping: Record<Payment['result'], ChipIntent> = {
    AUTHORIZED: 'success',
    CANCELLED: 'danger',
    ERROR: 'danger',
    PENDING: 'warning',
    PENDING_REFUND: 'warning',
    PENDING_REVERSE: 'warning',
    REFUNDED: 'warning',
    PARTIALLY_REFUNDED: 'warning',
    CHARGED_BACK: 'warning',
    REFUSED: 'danger',
};
</script>

<template>
    <div class="sv-payment-history">
        <Typography tag="h2" variant="heading-3" class="sv-payment-history__title">{{
            $t({
                defaultMessage: 'Payment history',
                description: 'Title for the payment history block on the invoice details page',
                id: 'sdk.invoice_details.payment_history.title',
            })
        }}</Typography>
        <div class="sv-payment-history__items flex flex-col gap-1">
            <Section
                v-for="paymentAttempt in reversedAttempts"
                :key="paymentAttempt.id"
                class="sv-payment-history__item mt-1 md:mt-2"
            >
                <div class="sv-payment-history__item-header mb-2 flex items-center justify-between">
                    <Typography variant="caps-heading" class="sv-payment-history__item-title"
                        >{{
                            $t({
                                defaultMessage: 'Payment attempt',
                                description: 'Title for the payment attempt block',
                                id: 'sdk.invoice_details.payment_history.payment_attempt',
                            })
                        }}
                    </Typography>
                    <Chip
                        class="sv-payment-history__item-status"
                        :intent="intentMapping[paymentAttempt.result]"
                        >{{ formatEnum(paymentAttempt.result) }}</Chip
                    >
                </div>

                <PaymentMethod
                    v-if="paymentAttempt.payment_method_details"
                    class="sv-payment-history__payment-method"
                    :payment-method="paymentAttempt.payment_method_details"
                >
                    <template #description>
                        {{
                            formatDate({
                                date: paymentAttempt.created_at,
                                format: 'dateTime',
                                offsetType: 'offsetted',
                                timezone: customer.timezone,
                            })
                        }}
                    </template>
                </PaymentMethod>
            </Section>
        </div>
    </div>
</template>
