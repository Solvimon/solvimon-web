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
 * Storing a method takes one form per integration. A billing entity can put several payment
 * acceptors on one integration, and asked without a subscription the options list each of them; a
 * method is stored on the integration, so which acceptor stores it makes no difference to it, and
 * the first one is kept. A payment goes through the acceptor it is for, so it keeps every one.
 */
const integrationOptions = computed(() =>
    props.variant === 'TOKENIZE'
        ? props.paymentMethodOptions.filter(
              (option, index, options) =>
                  options.findIndex(
                      ({ integration }) => integration.id === option.integration.id,
                  ) === index,
          )
        : props.paymentMethodOptions,
);

/**
 * The integration that put a payment or a method through. A form that is through swaps its fields
 * for a confirmation, and a screen may leave that on screen for the customer to read — so the other
 * forms have to go, or one of them sits there live underneath it. They take an Enter in their card
 * fields or their own wallet button without the screen, which would store a second method nobody
 * asked for.
 */
const succeededForm = ref<string>();

/**
 * One form per integration *and* acceptor, which is what the list is keyed by: a payment keeps
 * every acceptor, so an integration id alone would leave an acceptor's twin on screen.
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

const isHeldOff = (formId: string) => formInFlight !== undefined && formInFlight !== formId;

/**
 * Every form is held off again once its validation is through, in case another started paying
 * meanwhile. A Stripe form takes the record there and then: it says `submitting` only once Stripe
 * has made it a token, and nothing else would hold the other forms off until that point.
 */
function validateFor(formId: string, { claims }: { claims: boolean }): () => Promise<boolean> {
    let validate = validators.get(formId);
    if (!validate) {
        validate = async () => {
            if (isHeldOff(formId)) return false;

            const isValid = await (props.validateOnSubmit?.() ?? Promise.resolve(true));
            if (!isValid || isHeldOff(formId)) return false;

            if (claims) formInFlight = formId;
            return true;
        };
        validators.set(formId, validate);
    }
    return validate;
}

// A form taken out of the list mid-payment can no longer settle its record.
watch(
    () => shownOptions.value.map(({ integration }) => integration.id),
    (formIds) => {
        if (formInFlight !== undefined && !formIds.includes(formInFlight)) {
            formInFlight = undefined;
        }
        [...validators.keys()]
            .filter((formId) => !formIds.includes(formId))
            .forEach((formId) => validators.delete(formId));
    },
);

function settle(formId: string) {
    if (formInFlight === formId) formInFlight = undefined;
}

const handleSubmitting = (formId: string) => {
    formInFlight = formId;
    emit('submitting');
};

const handlePaymentFailed = (formId: string, error: PaymentError) => {
    settle(formId);
    emit('payment-failed', error);
};

const handlePaymentSuccess = (option: PaymentMethodOptionResponseEntry) => {
    settle(option.integration.id);
    // The first through is the one whose confirmation is on screen; a later one must not take it
    // away from under the customer reading it.
    succeededForm.value ??= formKeyOf(option);
    emit('payment-success');
};

const handleInvalid = (formId: string, reason?: 'NO_PAYMENT_METHOD') => {
    // Held off while another form's payment is on its way: the screen is still waiting on that one.
    if (formInFlight !== undefined && formInFlight !== formId) return;

    settle(formId);

    if (reason === 'NO_PAYMENT_METHOD') {
        showIntegrationError.value = true;
    }

    emit('invalid', reason);
};

function submit() {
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
    <template
        v-for="paymentMethodOption in shownOptions"
        :key="`${paymentMethodOption.integration.id}:${paymentMethodOption.payment_acceptor.id}`"
    >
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
            :validate-on-submit="validateFor(paymentMethodOption.integration.id, { claims: false })"
            :force-store-payment-method="forceStorePaymentMethod"
            :store-payment-method="storePaymentMethod"
            :redirects-on-success="redirectsOnSuccess"
            :billing-entity-name="billingEntityName"
            @select="handleSelect"
            @payment-failed="handlePaymentFailed(paymentMethodOption.integration.id, $event)"
            @payment-success="handlePaymentSuccess(paymentMethodOption)"
            @invalid="(reason) => handleInvalid(paymentMethodOption.integration.id, reason)"
            @submitting="handleSubmitting(paymentMethodOption.integration.id)"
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
            :validate-on-submit="validateFor(paymentMethodOption.integration.id, { claims: true })"
            :force-store-payment-method="forceStorePaymentMethod"
            :store-payment-method="storePaymentMethod"
            :redirects-on-success="redirectsOnSuccess"
            :billing-entity-name="billingEntityName"
            :collapsed="!openFirstPaymentMethod"
            @select="handleSelect"
            @payment-failed="handlePaymentFailed(paymentMethodOption.integration.id, $event)"
            @payment-success="handlePaymentSuccess(paymentMethodOption)"
            @invalid="handleInvalid(paymentMethodOption.integration.id)"
            @submitting="handleSubmitting(paymentMethodOption.integration.id)"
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
