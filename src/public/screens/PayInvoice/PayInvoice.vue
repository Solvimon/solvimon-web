<script setup lang="ts">
import {
    Checkbox,
    DividerText,
    ErrorNotification,
    formatAmount,
    Icon,
    InvoiceHeader,
    Section,
    Typography,
    useIntl,
} from '@solvimon/solvimon-ui';
import { computed, ref, watch } from 'vue';
import type { PaymentMethod } from '@solvimon/solvimon-types';
import type { PayInvoiceProps } from './PayInvoice.types';
import {
    getChargeableStoredPaymentMethods,
    getInvoiceNotPayableReason,
    getPreselectedPaymentMethodId,
    getStoredPaymentMethodLabel,
} from './PayInvoice.lib';
import PayInvoiceDownloadButton from './PayInvoiceDownloadButton.vue';
import { ContentWithAsideLayout } from '@/layouts';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import PaymentIntegrationForm from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.vue';
import Skeleton from '@/components/shared/Skeleton.vue';
import PaymentFeedbackCard from '@/components/payments/PaymentFeedbackCard/PaymentFeedbackCard.vue';
import type { SelectedPaymentMethod } from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.types';
import PayButton from '@/components/payments/PayButton/PayButton.vue';
import PaymentMethodsUnavailableCard from '@/components/payments/PaymentMethodsUnavailableCard/PaymentMethodsUnavailableCard.vue';
import PaymentMethodsLoadFailedNotice from '@/components/payments/PaymentMethodsLoadFailedNotice.vue';
import { usePaymentMethodAvailability } from '@/composables/usePaymentMethodAvailability';
import { usePaymentFormHold } from '@/composables/usePaymentFormHold';
import { useStoredPaymentMethodPayment } from '@/composables/useStoredPaymentMethodPayment';
import PaymentMethodSelector from '@/components/payments/PaymentMethodSelector/PaymentMethodSelector.vue';
import InvoiceOrderSummary from '@/components/invoices/InvoiceOrderSummary/InvoiceOrderSummary.vue';
import SecurePaymentsKPI from '@/components/payments/SecurePaymentsKPI/SecurePaymentsKPI.vue';
import PaymentErrorCard from '@/components/payments/PaymentErrorCard/PaymentErrorCard.vue';
import { createPaymentFailureError } from '@/utils/paymentFailure';
import type { SdkError } from '@/types/errors';
import { isInvoiceDownloadable, isInvoicePaid, isInvoicePayable } from '@/utils/invoiceState';

const { $t } = useIntl();

const props = withDefaults(defineProps<PayInvoiceProps>(), {
    paymentAttempts: () => [],
    paymentMethods: () => [],
});

/** The API refuses a payment on a draft, a credit or external invoice, or one with nothing left open. */
const isPayable = computed(() => !!props.invoice && isInvoicePayable(props.invoice));

const { availability } = usePaymentMethodAvailability({
    paymentMethodOptions: () => props.paymentMethodOptions,
    hasOptionsHiddenByScope: () => props.hasOptionsHiddenByScope,
    // No options are fetched for an invoice that takes no payment, so none are reported missing.
    isLoading: () => props.isLoading || !isPayable.value,
    context: () => ({ invoiceId: props.invoice?.id }),
});

const selectedPaymentMethod = ref<SelectedPaymentMethod>();
const storePaymentMethod = ref(true);
const paymentIntegrationFormRef = ref<InstanceType<typeof PaymentIntegrationForm>>();
const isPaymentPending = ref(false);
/** Known from the payment itself, before a refetched invoice can say so. */
const isPaid = ref(false);
const { isFormHeld, isFormOutOfReach, handleActionRequired, handleSubmitting } = usePaymentFormHold(
    isPaymentPending,
    isPaid,
);

/** The gateway has taken over: the payment is on its way and the form goes back under the hold. */
const handlePaymentSubmitting = () => {
    isPaymentPending.value = true;
    handleSubmitting();
};

const notPayableMessage = computed(() => {
    if (!props.invoice || isPayable.value) return undefined;

    switch (getInvoiceNotPayableReason(props.invoice)) {
        case 'CREDIT':
            return {
                title: $t({
                    id: 'pay_invoice.not_payable.credit.title',
                    defaultMessage: 'This is a credit note',
                    description: 'Title shown on the pay invoice screen for a credit note',
                }),
                description: $t({
                    id: 'pay_invoice.not_payable.credit.description',
                    defaultMessage: 'A credit note has nothing to pay.',
                    description: 'Body text shown on the pay invoice screen for a credit note',
                }),
            };
        case 'EXTERNAL':
            return {
                title: $t({
                    id: 'pay_invoice.not_payable.external.title',
                    defaultMessage: 'This invoice cannot be paid here',
                    description:
                        'Title shown on the pay invoice screen for an invoice that was sent from the seller’s previous billing system',
                }),
                description: $t({
                    id: 'pay_invoice.not_payable.external.description',
                    defaultMessage: 'It was sent from another billing system.',
                    description:
                        'Body text shown on the pay invoice screen for an invoice that was sent from the seller’s previous billing system',
                }),
            };
        case 'NOT_ISSUED':
            return {
                title: $t({
                    id: 'pay_invoice.not_payable.not_issued.title',
                    defaultMessage: 'This invoice cannot be paid yet',
                    description:
                        'Title shown on the pay invoice screen for an invoice that has not been issued yet',
                }),
                description: $t({
                    id: 'pay_invoice.not_payable.not_issued.description',
                    defaultMessage: 'It can be paid once it has been issued.',
                    description:
                        'Body text shown on the pay invoice screen for an invoice that has not been issued yet',
                }),
            };
        case 'NOTHING_OPEN':
            return {
                title: $t({
                    id: 'pay_invoice.not_payable.nothing_open.title',
                    defaultMessage: 'Nothing left to pay',
                    description:
                        'Title shown on the pay invoice screen for an issued invoice with no amount left open',
                }),
                description: $t({
                    id: 'pay_invoice.not_payable.nothing_open.description',
                    defaultMessage: 'This invoice has no amount left open.',
                    description:
                        'Body text shown on the pay invoice screen for an issued invoice with no amount left open',
                }),
            };
        default:
            return {
                title: $t({
                    id: 'pay_invoice.not_payable.closed.title',
                    defaultMessage: 'This invoice cannot be paid',
                    description:
                        'Title shown on the pay invoice screen for a voided or archived invoice',
                }),
                description: $t({
                    id: 'pay_invoice.not_payable.closed.description',
                    defaultMessage: 'It is no longer open for payment.',
                    description:
                        'Body text shown on the pay invoice screen for a voided or archived invoice',
                }),
            };
    }
});
/** The payment may still go through, so paying again could charge the customer twice. */
const isPaymentUnconfirmed = ref(false);

const storedPaymentMethods = computed(() =>
    getChargeableStoredPaymentMethods(props.paymentMethods, props.paymentMethodOptions ?? []),
);

const selectedStoredPaymentMethodId = ref<PaymentMethod['id']>();

watch(
    storedPaymentMethods,
    (stored) => {
        if (selectedStoredPaymentMethodId.value) return;

        selectedStoredPaymentMethodId.value = getPreselectedPaymentMethodId(
            stored.map(({ paymentMethod }) => paymentMethod),
        );
    },
    { immediate: true },
);

const selectedStoredPaymentMethod = computed(() =>
    storedPaymentMethods.value.find(
        ({ paymentMethod }) => paymentMethod.id === selectedStoredPaymentMethodId.value,
    ),
);

/** Only a method the customer picks in the form takes over from the stored one. */
const handleFormSelect = (payload: SelectedPaymentMethod) => {
    selectedPaymentMethod.value = payload;
    if (!payload.isAutomatic) selectedStoredPaymentMethodId.value = undefined;
};

const storedPaymentMethodsTitle = computed(() =>
    $t({
        id: 'pay_invoice.stored_payment_methods.title',
        defaultMessage: 'Your payment methods',
        description:
            'Section title above the payment methods the customer stored before, on the pay invoice screen',
    }),
);

const { charge: chargeStoredPaymentMethod } = useStoredPaymentMethodPayment();
const storedPaymentError = ref(false);
/**
 * A stored charge whose answer never arrived may still go through, so nothing is left on screen to
 * pay with — the form included, which could otherwise take a second payment by itself.
 */
const storedPaymentUnconfirmed = ref<SdkError>();

const payWithStoredPaymentMethod = async () => {
    const stored = selectedStoredPaymentMethod.value;
    if (!stored || !props.invoice || !props.amount) return;

    isPaymentPending.value = true;
    storedPaymentError.value = false;

    const outcome = await chargeStoredPaymentMethod(
        {
            paymentAcceptorId: stored.paymentAcceptorId,
            customerId: props.invoice.customer.id,
            paymentMethodId: stored.paymentMethod.id,
            invoiceId: props.invoice.id,
            amount: props.amount,
        },
        // The API refuses an acceptor the invoice does not have, so a refusal shows the mismatch.
        {
            invoicePaymentAcceptorIds: props.invoice.payment_acceptor_ids,
            offeredPaymentAcceptorIds: [
                ...new Set(
                    props.paymentMethodOptions?.map(({ payment_acceptor }) => payment_acceptor?.id),
                ),
            ],
        },
    );

    if (outcome === 'SUCCEEDED') {
        handlePaymentSuccess();
        return;
    }

    if (outcome === 'UNCONFIRMED') {
        isPaymentPending.value = false;
        isPaymentUnconfirmed.value = true;
        storedPaymentUnconfirmed.value = createPaymentFailureError({
            code: 'PAYMENT_OUTCOME_UNCONFIRMED',
            message: 'The charge to the stored payment method could not be confirmed',
        });
        return;
    }

    // A charge turned down because the invoice was paid elsewhere then reads as paid.
    await props.refresh?.();
    isPaymentPending.value = false;
    storedPaymentError.value = true;
};

function handleSubmit() {
    if (selectedStoredPaymentMethod.value) {
        void payWithStoredPaymentMethod();
        return;
    }

    if (!paymentIntegrationFormRef.value) {
        throw new Error('payment integration form not found');
    }

    isPaymentPending.value = true;
    paymentIntegrationFormRef.value.submit();
}

const canPay = computed(
    () =>
        Boolean(selectedStoredPaymentMethod.value || selectedPaymentMethod.value) &&
        !isPaymentPending.value &&
        !isPaymentUnconfirmed.value,
);

const { dispatch, componentName } = useHostEvent();

const handlePaymentSuccess = () => {
    isPaid.value = true;
    isPaymentPending.value = false;
    void props.refresh?.();
    dispatch('solvimon-payment-succeeded', {
        componentName,
        invoiceId: props.configuration.invoiceId,
    });
};

const handlePaymentNotSubmitted = () => {
    isPaymentPending.value = false;
};

const handlePaymentFailed = (error?: { code?: string }) => {
    isPaymentPending.value = false;

    if (error?.code === 'PAYMENT_OUTCOME_UNCONFIRMED') {
        isPaymentUnconfirmed.value = true;
    }
};
</script>

<template>
    <ContentWithAsideLayout>
        <template #header>
            <Skeleton class="min-h-[52px] w-96">
                <InvoiceHeader
                    v-if="invoice"
                    :invoice="invoice"
                    :payment-attempts="paymentAttempts"
                    :download-service="async () => downloadService?.(invoice!)"
                    :show-download-button="
                        Boolean(downloadService) && isInvoiceDownloadable(invoice)
                    "
                />
            </Skeleton>
        </template>
        <template #content>
            <!-- loading data -->
            <Skeleton v-if="isLoading" variant="section" class="min-h-[300px]" />

            <!-- invoice fully paid -->
            <PaymentFeedbackCard
                v-if="invoice && (isPaid || isInvoicePaid(invoice))"
                status="success"
                :title="
                    $t({
                        id: 'pay_invoice.paid.title',
                        defaultMessage: 'Thank you for your payment!',
                        description: 'Title shown when the invoice has already been paid',
                    })
                "
                class="mt-8"
            >
                <Typography variant="body-sm" class="mt-1">
                    <Icon icon="check" />{{ formatAmount(invoice.tax_summary.total_amount) }}
                </Typography>
            </PaymentFeedbackCard>

            <!-- error -->
            <PaymentFeedbackCard
                v-else-if="error && !invoice"
                status="error"
                :title="
                    $t({
                        id: 'pay_invoice.error.title',
                        defaultMessage: 'Something went wrong',
                        description: 'Title shown when the invoice payment fails to load',
                    })
                "
            >
                <Typography variant="body-sm" class="mt-1">
                    {{
                        $t({
                            id: 'pay_invoice.error.description',
                            defaultMessage: 'Please try again or contact support.',
                            description: 'Body text shown when the invoice payment fails to load',
                        })
                    }}
                </Typography>
            </PaymentFeedbackCard>

            <!-- invoice the API takes no payment on -->
            <PaymentFeedbackCard
                v-else-if="!isLoading && notPayableMessage"
                status="info"
                :title="notPayableMessage.title"
                class="sv-pay-invoice__not-payable"
                data-testid="invoice-not-payable"
            >
                <div class="flex flex-col items-center gap-4">
                    <Typography variant="body-xs" color="subtle" class="mt-3">
                        {{ notPayableMessage.description }}
                    </Typography>
                    <PayInvoiceDownloadButton
                        v-if="downloadService && invoice && isInvoiceDownloadable(invoice)"
                        @click="() => downloadService?.(invoice!)"
                    />
                </div>
            </PaymentFeedbackCard>

            <!-- payment method form -->
            <template v-else-if="!isLoading && countryCode && amount && invoice">
                <PaymentErrorCard
                    v-if="availability === 'READY' && storedPaymentUnconfirmed"
                    class="sv-pay-invoice__stored-payment-unconfirmed"
                    :error="storedPaymentUnconfirmed"
                />

                <div v-else-if="availability === 'READY'" class="grid grid-cols-1 gap-6">
                    <!-- Told they have none, typing a card in again is the obvious next step. The
                         form below still pays the invoice, with a method they may already have. -->
                    <PaymentMethodsLoadFailedNotice
                        v-if="hasPaymentMethodsError && !storedPaymentMethods.length"
                        class="sv-pay-invoice__stored-payment-methods-error"
                    />

                    <template v-if="storedPaymentMethods.length">
                        <Section
                            class="sv-pay-invoice__stored-payment-methods"
                            :title="storedPaymentMethodsTitle"
                            content-background="none"
                            no-border
                            no-spacing
                        >
                            <div role="group" :aria-label="storedPaymentMethodsTitle">
                                <PaymentMethodSelector
                                    v-model="selectedStoredPaymentMethodId"
                                    :payment-methods="
                                        storedPaymentMethods.map(
                                            ({ paymentMethod }) => paymentMethod,
                                        )
                                    "
                                    :show-add-option="false"
                                    :disabled="isPaymentPending || isFormHeld"
                                />
                            </div>
                        </Section>

                        <ErrorNotification
                            v-if="storedPaymentError"
                            class="sv-pay-invoice__stored-payment-error sv-error"
                            :title="
                                $t({
                                    id: 'pay_invoice.stored_payment_method.failed',
                                    defaultMessage:
                                        'The payment did not go through. Try again or use another payment method.',
                                    description:
                                        'Shown when charging the invoice to a stored payment method fails',
                                })
                            "
                        />

                        <DividerText
                            :text="
                                $t({
                                    id: 'pay_invoice.stored_payment_methods.divider_text',
                                    defaultMessage: 'or',
                                    description:
                                        'Between the stored payment methods and the form to pay with a new one',
                                })
                            "
                            text-position="center"
                        />
                    </template>

                    <Section
                        :title="
                            storedPaymentMethods.length
                                ? $t({
                                      id: 'pay_invoice.new_payment_method.title',
                                      defaultMessage: 'Pay with a new payment method',
                                      description:
                                          'Section title for the payment form below the stored payment methods, on the pay invoice screen',
                                  })
                                : $t({
                                      id: 'pay_invoice.payment_methods.title',
                                      defaultMessage: 'Payment methods',
                                      description:
                                          'Section title for the payment method selector on the pay invoice screen',
                                  })
                        "
                        content-background="none"
                        no-border
                        no-spacing
                    >
                        <div
                            :class="{ 'pointer-events-none opacity-60': isFormHeld }"
                            :inert="isFormOutOfReach || undefined"
                        >
                            <PaymentIntegrationForm
                                ref="paymentIntegrationFormRef"
                                :amount="amount"
                                :country-code="countryCode"
                                :context="{
                                    type: 'PAY_INVOICE',
                                    pay_invoice: { invoice_id: invoice.id },
                                }"
                                :customer-id="invoice.customer.id"
                                :store-payment-method="storePaymentMethod"
                                :invoice-id="invoice.id"
                                :payment-method-options="paymentMethodOptions ?? []"
                                :open-first-payment-method="!storedPaymentMethods.length"
                                variant="AUTHORIZE"
                                :billing-entity-name="invoice?.billing_entity?.legal_name"
                                @payment-success="handlePaymentSuccess"
                                @payment-failed="handlePaymentFailed"
                                @invalid="handlePaymentNotSubmitted"
                                @submitting="handlePaymentSubmitting"
                                @action-required="handleActionRequired"
                                @select="handleFormSelect"
                            />
                            <div class="mt-4">
                                <Checkbox
                                    id="pay-invoice-store-payment-method"
                                    v-model="storePaymentMethod"
                                    :label="
                                        $t({
                                            id: 'pay_invoice.store_payment_method.label',
                                            defaultMessage:
                                                'Save this payment method for future payments',
                                            description:
                                                'Label of the checkbox that stores the payment method while paying an invoice',
                                        })
                                    "
                                />
                            </div>
                        </div>
                    </Section>
                </div>

                <!-- nothing the customer can pay with -->
                <PaymentMethodsUnavailableCard
                    v-else
                    variant="AUTHORIZE"
                    :seller-name="invoice.billing_entity?.legal_name"
                >
                    <PayInvoiceDownloadButton
                        v-if="downloadService"
                        @click="() => downloadService?.(invoice!)"
                    />
                </PaymentMethodsUnavailableCard>
            </template>
        </template>
        <template #aside>
            <Skeleton variant="section" class="min-h-[200px]">
                <InvoiceOrderSummary
                    v-if="invoice"
                    :invoice="invoice"
                    :is-paid="isPaid || isInvoicePaid(invoice)"
                />
            </Skeleton>

            <div
                v-if="isPayable && !isPaid && availability === 'READY'"
                class="flex flex-col gap-2"
            >
                <PayButton
                    :disabled="!canPay"
                    :loading="isPaymentPending"
                    :amount="amount"
                    :payment-method="
                        selectedStoredPaymentMethod ? undefined : selectedPaymentMethod
                    "
                    :payment-method-label="
                        selectedStoredPaymentMethod &&
                        getStoredPaymentMethodLabel(selectedStoredPaymentMethod.paymentMethod)
                    "
                    @click="handleSubmit"
                />

                <SecurePaymentsKPI
                    class="sv-pay-invoice__kpi"
                    :payment-method-options="paymentMethodOptions ?? []"
                />
            </div>
        </template>
    </ContentWithAsideLayout>
</template>
