<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue';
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
import { readReturnPaymentAcceptorId } from '@/utils/paymentRedirect';

/**
 * A gateway whose form never arrived. Its code is fetched on demand, and a form that is never
 * rendered never speaks — so anything waiting on one of its forms is waiting for nothing.
 */
const unloadableGateways = reactive(new Set<PaymentGatewayVariant>());
const giveUpOn =
    (variant: PaymentGatewayVariant) => (_error: unknown, _retry: () => void, fail: () => void) => {
        unloadableGateways.add(variant);
        fail();
    };

const PaymentIntegrationFormStripe = defineAsyncComponent({
    loader: loadStripePaymentIntegrationForm,
    onError: giveUpOn('STRIPE'),
});
const PaymentIntegrationFormAdyen = defineAsyncComponent({
    loader: loadAdyenPaymentIntegrationForm,
    onError: giveUpOn('ADYEN'),
});

const props = withDefaults(defineProps<PaymentIntegrationFormProps>(), {
    storePaymentMethod: undefined,
    openFirstPaymentMethod: true,
});
const emit = defineEmits<PaymentIntegrationFormEmits>();
defineExpose({ submit });

const { $t } = useIntl();

/**
 * What tells one form from another: a payment keeps every acceptor of an integration, so two forms
 * on screen can share an integration. Anything that is about *this form* — the payment it has on
 * its way, the validator that holds the others off, which one is through — goes by this.
 */
const formKeyOf = ({ integration, payment_acceptor: acceptor }: PaymentMethodOptionResponseEntry) =>
    `${integration.id}:${acceptor.id}`;

/** What tells one method from another within a form, so merging two never offers one twice. */
const methodKeyOf = (method: NonNullable<PaymentMethodOptionResponseEntry['options']>[number]) =>
    `${method.payment_gateway_variant}:${method.payment_method_variant}:${method.name}`;

/**
 * One form per thing that can be paid with, and never two that cannot be told apart: `formKeyOf`
 * is what the hold-off, the validators and the list's key all go by, and two forms sharing one
 * would hold neither off.
 *
 * Storing a method takes one form per integration. A billing entity can put several payment
 * acceptors on one integration, and asked without a subscription the options list each of them; a
 * method is stored on the integration, so which acceptor stores it makes no difference to it, and
 * the first one is kept. A payment goes through the acceptor it is for, so it keeps every one —
 * and two entries naming one acceptor are one form, offering everything either of them named.
 */
const integrationOptions = computed(() => {
    if (props.variant === 'TOKENIZE') {
        return props.paymentMethodOptions.filter(
            (option, index, options) =>
                options.findIndex(({ integration }) => integration.id === option.integration.id) ===
                index,
        );
    }

    const forms = new Map<string, PaymentMethodOptionResponseEntry>();
    props.paymentMethodOptions.forEach((option) => {
        const held = forms.get(formKeyOf(option));
        if (!held) {
            forms.set(formKeyOf(option), option);
            return;
        }

        const methods = [...(held.options ?? []), ...(option.options ?? [])];
        forms.set(formKeyOf(option), {
            ...held,
            options: methods.filter(
                (method, index) =>
                    methods.findIndex((m) => methodKeyOf(m) === methodKeyOf(method)) === index,
            ),
        });
    });
    return [...forms.values()];
});

/**
 * The form that put a payment or a method through, by the key above. A form that is through swaps
 * its fields for a confirmation, and a screen may leave that on screen for the customer to read —
 * so the other forms have to go, or one of them sits there live underneath it. They take an Enter
 * in their card fields or their own wallet button without the screen, which would store a second
 * method nobody asked for.
 */
const succeededForm = ref<string>();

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
 * The acceptor the address says the customer came back from, while a return for it is still
 * unconfirmed. A return is confirmed by the one form it was sent for, and that form can only take
 * the record once its gateway has started up far enough to say `submitting` — so until then the
 * others are held off on its behalf. Without it a second gateway failing to start speaks for a
 * return it knows nothing about, and the screen takes that for the answer the customer came back
 * for: it stops confirming, and closes over the confirmation the moment it lands.
 */
const returnPaymentAcceptorId = readReturnPaymentAcceptorId(props.variant);
const isAwaitingReturn = ref(returnPaymentAcceptorId !== undefined);

/** Undefined once that form has spoken, or while the form it needs is not there to speak. */
const confirmingFormId = computed(() => {
    if (!isAwaitingReturn.value) return undefined;

    const option = shownOptions.value.find(
        ({ payment_acceptor: acceptor }) => acceptor.id === returnPaymentAcceptorId,
    );
    if (!option) return undefined;

    // Nothing is held off for a form that is never rendered: an acceptor on a gateway this
    // version has no form for, or one whose form could not be loaded, answers for nothing, and
    // the hold-off it was given would outlast the page.
    const variant = option.integration.payment_gateway?.variant;
    const isRendered =
        (isAdyenPaymentIntegration(option) || isStripePaymentIntegration(option)) &&
        !(variant && unloadableGateways.has(variant));

    return isRendered ? formKeyOf(option) : undefined;
});

/**
 * A payment can also have started outside these forms, from an express wallet button the screen
 * mounts beside this component, and the screen says so. A record taken here comes first either
 * way: the form that holds it is the one the screen is waiting on, so it always speaks for itself.
 */
const isHeldOff = (formId: string) => {
    if (formInFlight !== undefined) return formInFlight !== formId;
    if (confirmingFormId.value !== undefined) return confirmingFormId.value !== formId;

    return props.paymentInFlightElsewhere === true;
};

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
    // The return's own form has answered for it, so the others are no longer held off for it.
    if (confirmingFormId.value === formId) isAwaitingReturn.value = false;
}

const handleSubmitting = (formId: string) => {
    // A form that did not go through its validation can still get here — a redirect return being
    // confirmed does — so the record is not taken from the form that is already paying.
    if (isHeldOff(formId)) return;

    formInFlight = formId;
    emit('submitting');
};

/**
 * Asked by a form about to take a payment without a validation to hold it off first, so that
 * refusing the record also stops the payment: a form told no here does not call the gateway, where
 * one that only had its `submitting` dropped would have spent the money and lost the answer.
 *
 * A function rather than a prop so the answer is this moment's, not last render's.
 */
const canTakePaymentFor = (formId: string) => () => !isHeldOff(formId);

/**
 * An outcome from a form that is not the one paying says nothing upward: the screen is waiting on
 * the payment in flight, and would take this for its outcome — releasing its pay button, or
 * flipping to "we could not confirm your payment" over a payment that is still going.
 */
const handlePaymentFailed = (formId: string, error: PaymentError) => {
    // Asked before settling, which clears the very record the question is about — a form held off
    // holds no record, so there is nothing to let go of on the way out.
    if (isHeldOff(formId)) return;

    settle(formId);
    emit('payment-failed', error);
};

const handlePaymentSuccess = (option: PaymentMethodOptionResponseEntry) => {
    const formId = formKeyOf(option);
    if (isHeldOff(formId)) return;

    settle(formId);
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
            :can-take-payment="canTakePaymentFor(formKeyOf(paymentMethodOption))"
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
