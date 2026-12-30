<script setup lang="ts">
import {
    Button,
    getCustomerCountry,
    getCustomerName,
    Section,
    useIntl,
} from '@solvimon/solvimon-ui';
import { computed, ref } from 'vue';
import type { Amount } from '@solvimon/solvimon-types';
import type { PaymentMethodFormEmits, PaymentMethodFormProps } from './PaymentMethodForm.types';
import Skeleton from '@/components/shared/Skeleton.vue';
import PaymentIntegrationForm from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.vue';
import PaymentMethodsUnavailableCard from '@/components/payments/PaymentMethodsUnavailableCard/PaymentMethodsUnavailableCard.vue';
import { usePaymentMethodAvailability } from '@/composables/usePaymentMethodAvailability';
import { usePaymentFormHold } from '@/composables/usePaymentFormHold';
import { safeUrlRedirect } from '@/utils/url';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import type {
    AuthorizePaymentIntegrationFormProps,
    PaymentIntegrationFormProps,
    TokenizePaymentIntegrationFormProps,
} from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.types';

const FALLBACK_COUNTRY_CODE = 'NL';
const DEFAULT_AMOUNT: Amount = {
    currency: 'EUR',
    quantity: '0',
};

const props = withDefaults(defineProps<PaymentMethodFormProps>(), {
    isLoading: false,
});

const emit = defineEmits<PaymentMethodFormEmits>();
const { dispatch, componentName } = useHostEvent();

const { $t } = useIntl();

const { availability } = usePaymentMethodAvailability({
    paymentMethodOptions: () => props.paymentMethodOptions,
    hasOptionsHiddenByScope: () => props.hasOptionsHiddenByScope,
    isLoading: () => props.isLoading,
    context: () => ({ invoiceId: props.configuration?.invoiceId }),
});

const paymentIntegrationFormRef = ref<InstanceType<typeof PaymentIntegrationForm>>();
const isPaymentPending = ref(false);
/**
 * Whether the form is through. The gateway swaps its own fields for a confirmation at that point,
 * so what is left below it is a submit button with nothing to submit.
 */
const isCompleted = ref(false);
const { isFormHeld, isFormOutOfReach, isAwaitingCustomer, handleActionRequired, handleSubmitting } =
    usePaymentFormHold(isPaymentPending, isCompleted);

function handleSubmit() {
    // A host can call this while the form is still loading; nothing would end the pending state.
    if (!paymentIntegrationFormRef.value) return;

    isPaymentPending.value = true;
    paymentIntegrationFormRef.value.submit();
}

const submitLabel = computed(() =>
    $t({
        defaultMessage: 'Save payment method',
        description: 'Label of the button that stores the entered payment method',
        id: 'components.payment_method_form.submit_button.label',
    }),
);

// Lets a host submit the form from its own chrome, and mirror the pending state onto its button.
// `isCompleted` is there for the same reason: a host holding its own button has to retire it too.
// `isAwaitingCustomer` is what a host stands back for: the gateway draws its challenge inside this
// form, and a cover or an action over it is one the customer cannot answer.
defineExpose({ submit: handleSubmit, isPaymentPending, isCompleted, isAwaitingCustomer });

function handlePaymentSubmitting() {
    isPaymentPending.value = true;
    handleSubmitting();
}

function handlePaymentSuccess() {
    isPaymentPending.value = false;
    isCompleted.value = true;
    if (configuration.value.mode === 'payment') {
        dispatch('solvimon-payment-succeeded', {
            componentName,
            invoiceId: configuration.value.invoiceId,
        });
    } else {
        dispatch('solvimon-payment-method-added', { componentName });
    }
    emit('success');
}

function handlePaymentFailed(error: unknown) {
    isPaymentPending.value = false;
    emit('failure', error);
}

function handleInvalid() {
    isPaymentPending.value = false;
}

const configuration = computed(() => props.configuration ?? {});
/** The gateway's name for the mode: a payment is authorized, a saved method tokenized. */
const variant = computed(() => (configuration.value.mode === 'payment' ? 'AUTHORIZE' : 'TOKENIZE'));

/**
 * Where the customer goes from the confirmation. Only the host knows — the breadcrumb around this
 * form is theirs — so with nothing configured the form ends on the confirmation and says no more.
 * A host that hides the submit button owns the whole footer, this button included.
 */
const showContinueAction = computed(
    () => isCompleted.value && !props.hideSubmitButton && !!configuration.value.successRedirectUrl,
);

const continueLabel = computed(
    () =>
        configuration.value.successRedirectLabel ??
        $t({
            defaultMessage: 'Continue',
            description:
                'Label of the button that leaves the form once the payment method is stored',
            id: 'components.payment_method_form.continue_button.label',
        }),
);

function handleContinue() {
    const { successRedirectUrl } = configuration.value;
    if (successRedirectUrl) {
        safeUrlRedirect(successRedirectUrl);
    }
}

const countryCode = computed<string>(
    () =>
        configuration.value.countryCode ||
        getCustomerCountry(props.customer) ||
        FALLBACK_COUNTRY_CODE,
);

const paymentIntegrationProps = computed<PaymentIntegrationFormProps>(() => {
    const customerName = getCustomerName(props.customer);

    const commonProps = {
        amount: configuration.value.amount ?? DEFAULT_AMOUNT,
        paymentMethodOptions: props.paymentMethodOptions,
        countryCode: countryCode.value,
        ...(props.customer.email ? { email: props.customer.email } : {}),
        ...(customerName ? { name: customerName } : {}),
        invoiceId: configuration.value.invoiceId,
        // A payment names its customer too, as pay-invoice's does, so a card saved with it is theirs.
        customerId: props.customer.id,
    };

    if (configuration.value.mode === 'payment') {
        const { invoiceId } = configuration.value;

        return {
            ...commonProps,
            variant: 'AUTHORIZE',
            context: { type: 'PAY_INVOICE', pay_invoice: { invoice_id: invoiceId } },
        } satisfies AuthorizePaymentIntegrationFormProps;
    }

    return {
        ...commonProps,
        variant: 'TOKENIZE',
    } satisfies TokenizePaymentIntegrationFormProps;
});
</script>

<template>
    <Skeleton
        v-if="isLoading"
        variant="section"
        class="sv-payment-method-form sv-root sv-component sv-loading min-h-[180px]"
        data-testid="payment-method-form-skeleton"
    />
    <PaymentMethodsUnavailableCard
        v-else-if="availability === 'UNAVAILABLE'"
        class="sv-payment-method-form sv-root sv-component"
        :variant="variant"
    />
    <Section
        v-else
        class="sv-payment-method-form sv-root sv-component"
        no-border
        no-spacing
        content-background="none"
        :title="
            title ??
            $t({
                defaultMessage: 'Available payment methods',
                description: 'Title of the available payment methods form',
                id: 'components.payment_method_form.section_title',
            })
        "
    >
        <div
            :class="{ 'pointer-events-none opacity-60': isFormHeld }"
            :inert="isFormOutOfReach || undefined"
        >
            <PaymentIntegrationForm
                ref="paymentIntegrationFormRef"
                class="sv-payment-method-form__integration"
                v-bind="paymentIntegrationProps"
                @payment-success="handlePaymentSuccess"
                @payment-failed="handlePaymentFailed"
                @invalid="handleInvalid"
                @submitting="handlePaymentSubmitting"
                @action-required="handleActionRequired"
            />
        </div>
        <Button
            v-if="showContinueAction"
            intent="primary"
            class="mt-4 w-full"
            data-testid="payment-method-form-continue"
            @click="handleContinue"
            >{{ continueLabel }}</Button
        >
        <Button
            v-else-if="!hideSubmitButton && !isCompleted"
            intent="primary"
            class="mt-4 w-full"
            :loading="isPaymentPending"
            @click="handleSubmit"
            >{{ submitLabel }}</Button
        >
    </Section>
</template>
