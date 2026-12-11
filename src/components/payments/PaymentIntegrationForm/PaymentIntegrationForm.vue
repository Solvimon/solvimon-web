<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { FormMessage, useIntl } from '@solvimon/solvimon-ui';
import type {
    PaymentGatewayVariant,
    PaymentMethodOptionResponseEntry,
} from '@solvimon/solvimon-types';
import type {
    PaymentIntegrationFormEmits,
    PaymentIntegrationFormProps,
    SelectedPaymentMethod,
} from './PaymentIntegrationForm.types';
import {
    isAdyenPaymentIntegration,
    isSelectedIntegration,
    isStripePaymentIntegration,
} from './PaymentIntegrationForm.lib';
import {
    loadAdyenPaymentIntegrationForm,
    loadStripePaymentIntegrationForm,
} from './paymentIntegrationFormLoaders';
import type { SdkError as PaymentError } from '@/types/errors';

const PaymentIntegrationFormStripe = defineAsyncComponent(loadStripePaymentIntegrationForm);
const PaymentIntegrationFormAdyen = defineAsyncComponent(loadAdyenPaymentIntegrationForm);

const props = withDefaults(defineProps<PaymentIntegrationFormProps>(), {
    storePaymentMethod: undefined,
    openFirstPaymentMethod: true,
});
const emit = defineEmits<PaymentIntegrationFormEmits>();
defineExpose({ submit });

const { $t } = useIntl();

/**
 * One form per thing that can be paid with, and never two that cannot be told apart: the identity
 * below is what the hold-off, the validators and the list's key all go by, and two forms sharing
 * one would hold neither off.
 *
 * Storing a method takes one form per integration. A billing entity can put several payment
 * acceptors on one integration, and asked without a subscription the options list each of them; a
 * method is stored on the integration, so which acceptor stores it makes no difference to it, and
 * the first one is kept. A payment goes through the acceptor it is for, so it keeps every one.
 */
const integrationOptions = computed(() => {
    const keyOf =
        props.variant === 'TOKENIZE'
            ? ({ integration }: PaymentMethodOptionResponseEntry) => integration.id
            : formKeyOf;

    const kept = new Map<string, PaymentMethodOptionResponseEntry>();
    props.paymentMethodOptions.forEach((option) => {
        const held = kept.get(keyOf(option));
        // `options` is optional on the wire and LIVE has been seen to omit it, and a form with no
        // method to offer renders nothing — so of two that describe one form, that one is not it.
        if (!held || !held.options?.length) kept.set(keyOf(option), option);
    });
    return [...kept.values()];
});

/**
 * The form that put a payment or a method through, by the key below. A form that is through swaps
 * its fields for a confirmation, and a screen may leave that on screen for the customer to read —
 * so the other forms have to go, or one of them sits there live underneath it. They take an Enter
 * in their card fields or their own wallet button without the screen, which would store a second
 * method nobody asked for.
 */
const succeededForm = ref<string>();

/**
 * What tells one form from another: a payment keeps every acceptor of an integration, so two forms
 * on screen can share an integration. Anything that is about *this form* — the payment it has on
 * its way, the validator that holds the others off, which one is through — goes by this.
 */
const formKeyOf = ({ integration, payment_acceptor: acceptor }: PaymentMethodOptionResponseEntry) =>
    `${integration.id}:${acceptor.id}`;

/**
 * Once one is through it is the only one left; until then, every way to pay is on offer. Options
 * that have moved on and no longer hold it are shown as they are: whatever can be paid with now.
 */
const shownOptions = computed(() => {
    const succeeded = succeededForm.value;
    if (!succeeded) return integrationOptions.value;

    const kept = integrationOptions.value.filter((option) => formKeyOf(option) === succeeded);
    return kept.length ? kept : integrationOptions.value;
});

const userSelectedIntegration = ref<PaymentGatewayVariant>();
const selectedIntegration = computed(
    () =>
        userSelectedIntegration.value ??
        shownOptions.value[0]?.integration.payment_gateway?.variant,
);

const integrationRefs = ref(new Map());
const showIntegrationError = ref(false);

const handleSelect = (selection: SelectedPaymentMethod) => {
    showIntegrationError.value = false;
    userSelectedIntegration.value = selection.paymentGatewayVariant;
    emit('select', selection);
};

/**
 * Kept by gateway, which is what `submit` has to go on. Two integrations of one gateway therefore
 * share an entry, so a form leaving the list only clears it when it is still the one in there —
 * otherwise the one that is through would have its own record wiped by the twin that unmounted.
 */
const setIntegrationRef = (paymentMethodOption: PaymentMethodOptionResponseEntry) => {
    const variant = paymentMethodOption.integration.payment_gateway?.variant;
    let own: unknown;

    return (el: unknown) => {
        if (el) {
            own = el;
            integrationRefs.value.set(variant, el);
            return;
        }

        if (integrationRefs.value.get(variant) === own) integrationRefs.value.delete(variant);
    };
};

/**
 * The form a payment is on its way through. A form can take a payment without the screen, from
 * Enter in its card fields or its own wallet button, and the screen lets go of the forms while one
 * waits on the customer, so every other form is held off here until that payment is over.
 */
let formInFlight: string | undefined;
const validators = new Map<string, () => Promise<boolean>>();
/** Whether a form claims the record at validation time, by the gateway it is rendering *now*. */
const claimRules = new Map<string, boolean>();

/**
 * A payment can also have started outside these forms, from an express wallet button the screen
 * mounts beside this component, and the screen says so. A record taken here comes first either
 * way: the form that holds it is the one the screen is waiting on, so it always speaks for itself.
 */
const isHeldOff = (formId: string) =>
    formInFlight !== undefined ? formInFlight !== formId : props.paymentInFlightElsewhere === true;

/**
 * Every form is held off again once its validation is through, in case another started paying
 * meanwhile. A Stripe form takes the record there and then: it says `submitting` only once Stripe
 * has made it a token, and nothing else would hold the other forms off until that point.
 */
function validateFor(formId: string, { claims }: { claims: boolean }): () => Promise<boolean> {
    claimRules.set(formId, claims);

    let validate = validators.get(formId);
    if (!validate) {
        validate = async () => {
            if (isHeldOff(formId)) return false;

            const isValid = await (props.validateOnSubmit?.() ?? Promise.resolve(true));
            if (!isValid || isHeldOff(formId)) return false;

            // Taken out of the list while this was waiting, which is also what drops its validator.
            // Letting it pay would take a record nothing left on screen could ever settle.
            if (!validators.has(formId)) return false;

            if (claimRules.get(formId)) formInFlight = formId;
            return true;
        };
        validators.set(formId, validate);
    }
    return validate;
}

// A form taken out of the list mid-payment can no longer settle its record.
watch(
    () => shownOptions.value.map(formKeyOf),
    (formIds) => {
        if (formInFlight !== undefined && !formIds.includes(formInFlight)) {
            formInFlight = undefined;
        }
        [...validators.keys()]
            .filter((formId) => !formIds.includes(formId))
            .forEach((formId) => {
                validators.delete(formId);
                claimRules.delete(formId);
            });
    },
);

function settle(formId: string) {
    if (formInFlight === formId) formInFlight = undefined;
}

const handleSubmitting = (formId: string) => {
    // A form that did not go through its validation can still get here — a redirect return being
    // confirmed does — so the record is not taken from the form that is already paying.
    if (isHeldOff(formId)) return;

    formInFlight = formId;
    emit('submitting');
};

/**
 * A form that is not the one paying still lets go of whatever record it holds, but says nothing
 * upward: the screen is waiting on the payment in flight, and would take this for its outcome —
 * releasing its pay button, or flipping to "we could not confirm your payment" over a payment that
 * is still going.
 */
const handlePaymentFailed = (formId: string, error: PaymentError) => {
    // Asked before settling: settling clears the record this answer is about, and the question
    // would then be answered by whatever is paying elsewhere.
    const heldOff = isHeldOff(formId);
    settle(formId);
    if (heldOff) return;

    emit('payment-failed', error);
};

const handlePaymentSuccess = (option: PaymentMethodOptionResponseEntry) => {
    const formId = formKeyOf(option);
    const heldOff = isHeldOff(formId);
    settle(formId);
    if (heldOff) return;

    // The first through is the one whose confirmation is on screen; a later one must not take it
    // away from under the customer reading it.
    succeededForm.value ??= formId;
    emit('payment-success');
};

const handleInvalid = (formId: string, reason?: 'NO_PAYMENT_METHOD') => {
    // Held off while another payment is on its way: the screen is still waiting on that one.
    if (isHeldOff(formId)) return;

    settle(formId);

    if (reason === 'NO_PAYMENT_METHOD') {
        showIntegrationError.value = true;
    }

    emit('invalid', reason);
};

function submit() {
    // A payment is already on its way, and the screen is waiting on it: its outcome answers this
    // click too. Reaching the gateway here would only have it report an invalid nobody can act on.
    if (formInFlight !== undefined || props.paymentInFlightElsewhere) return;

    if (!selectedIntegration.value) {
        showIntegrationError.value = true;
        void props.validateOnSubmit?.();
        emit('invalid');
        return;
    }

    const integration = integrationRefs.value.get(selectedIntegration.value);

    if (!integration) {
        emit('invalid');
        return;
    }

    integration.submit();
}
</script>

<template>
    <template v-for="paymentMethodOption in shownOptions" :key="formKeyOf(paymentMethodOption)">
        <!-- Adyen -->
        <PaymentIntegrationFormAdyen
            v-if="isAdyenPaymentIntegration(paymentMethodOption)"
            :ref="setIntegrationRef(paymentMethodOption)"
            :context="context"
            :payment-method-option-response-entry="paymentMethodOption"
            :country-code="countryCode"
            :customer-id="customerId"
            :variant="variant"
            :amount="amount"
            :invoice-id="invoiceId"
            :selected="
                openFirstPaymentMethod &&
                isSelectedIntegration({ selectedIntegration, paymentMethodOption })
            "
            :validate-on-submit="validateFor(formKeyOf(paymentMethodOption), { claims: false })"
            :force-store-payment-method="forceStorePaymentMethod"
            :store-payment-method="storePaymentMethod"
            :redirects-on-success="redirectsOnSuccess"
            :billing-entity-name="billingEntityName"
            @select="handleSelect"
            @payment-failed="handlePaymentFailed(formKeyOf(paymentMethodOption), $event)"
            @payment-success="handlePaymentSuccess(paymentMethodOption)"
            @invalid="(reason) => handleInvalid(formKeyOf(paymentMethodOption), reason)"
            @submitting="handleSubmitting(formKeyOf(paymentMethodOption))"
            @action-required="$emit('action-required')"
            @ready="$emit('ready')"
        />

        <!-- Stripe -->
        <PaymentIntegrationFormStripe
            v-else-if="isStripePaymentIntegration(paymentMethodOption)"
            :ref="setIntegrationRef(paymentMethodOption)"
            :context="context"
            :payment-method-option-response-entry="paymentMethodOption"
            :country-code="countryCode"
            :customer-id="customerId"
            :variant="variant"
            :amount="amount"
            :invoice-id="invoiceId"
            :selected="isSelectedIntegration({ selectedIntegration, paymentMethodOption })"
            :email="email"
            :name="name"
            :validate-on-submit="validateFor(formKeyOf(paymentMethodOption), { claims: true })"
            :force-store-payment-method="forceStorePaymentMethod"
            :store-payment-method="storePaymentMethod"
            :redirects-on-success="redirectsOnSuccess"
            :billing-entity-name="billingEntityName"
            :collapsed="!openFirstPaymentMethod"
            @select="handleSelect"
            @payment-failed="handlePaymentFailed(formKeyOf(paymentMethodOption), $event)"
            @payment-success="handlePaymentSuccess(paymentMethodOption)"
            @invalid="handleInvalid(formKeyOf(paymentMethodOption))"
            @submitting="handleSubmitting(formKeyOf(paymentMethodOption))"
            @ready="$emit('ready')"
        />
    </template>
    <FormMessage v-if="showIntegrationError" variant="error" class="mt-2">{{
        $t({
            defaultMessage: 'Select a payment method',
            id: 'payment_integration_form.select_payment_method_error',
            description: 'Error shown when no payment method is selected',
        })
    }}</FormMessage>
</template>
