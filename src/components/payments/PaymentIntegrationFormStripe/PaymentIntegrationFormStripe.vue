<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { Stripe } from '@stripe/stripe-js';
import type { AuthorizePaymentResponse } from '@solvimon/solvimon-types';
import type {
    PaymentIntegrationFormStripeEmits,
    PaymentIntegrationFormStripeProps,
} from './PaymentIntegrationFormStripe.types';
import PaymentIntegrationFormStripeFrame from './PaymentIntegrationFormStripeFrame.vue';
import type {
    PaymentIntegrationFormStripeFrameProps,
    StripeLoadError,
    StripeSubmitError,
} from './PaymentIntegrationFormStripeFrame.types.ts';
import { getFrameOptions, summarizeStripeError } from './PaymentIntegrationFormStripe.lib.ts';
import { STRIPE_SCRIPT_URL } from './PaymentIntegrationFormStripe.constants.ts';
import PaymentCompletedCard from '@/components/payments/PaymentCompletedCard/PaymentCompletedCard.vue';
import PaymentErrorCard from '@/components/payments/PaymentErrorCard/PaymentErrorCard.vue';
import type { SdkError } from '@/types/errors';
import { createPaymentsService } from '@/services/payments';
import { createPaymentMethodsService } from '@/services/paymentMethods';
import { createReturnUrl } from '@/utils/paymentRedirect';
import {
    clearPaymentRedirectParams,
    readStripeRedirectReturn,
    type StripeRedirectReturn,
} from '@/utils/paymentRedirect';
import {
    getAuthorizeOutcome,
    getStripeIntentOutcome,
    isInvoiceNoLongerPayable,
    warnIfInvoiceNoLongerPayable,
    isOutcomeUnknownAfterError,
} from '@/utils/paymentOutcome';
import { useLogger } from '@/components/providers';
import { useHostPage } from '@/components/providers/ConfigProvider/composables/useHostPage';
import {
    createPaymentFailureContext,
    createPaymentFailureError,
    type PaymentFailureParams,
} from '@/utils/paymentFailure';

const props = withDefaults(defineProps<PaymentIntegrationFormStripeProps>(), {
    validateOnSubmit: () => Promise.resolve(true),
});
const emit = defineEmits<PaymentIntegrationFormStripeEmits>();
defineExpose({ submit });
// Where the gateway sends the customer back to; undefined leaves it the page this element is on.
const hostPage = useHostPage();

const PAYMENT_GATEWAY_VARIANT_STRIPE = 'STRIPE';

const showPaymentSuccess = ref<boolean>(false);
const integrationError = ref<SdkError>();
const redirectReturn = readStripeRedirectReturn(
    props.paymentMethodOptionResponseEntry.payment_acceptor.id,
    props.variant,
);
// The form stays away until the payment the customer came back from is settled, so it cannot be
// paid a second time in the meantime.
const isConfirmingRedirect = ref<boolean>(!!redirectReturn);
const frameRef = ref<InstanceType<typeof PaymentIntegrationFormStripeFrame>>();
/**
 * Whether the method is kept for later, read the way the Adyen integration reads it: an answer from
 * the screen decides, and a screen that only ever stores says so with `forceStorePaymentMethod`.
 * Stripe has no checkbox of its own to fall back to, so silence means not keeping it.
 */
const storePaymentMethod = computed(
    () => props.storePaymentMethod ?? props.forceStorePaymentMethod ?? false,
);

const frameOptions = computed<PaymentIntegrationFormStripeFrameProps['options']>(() =>
    getFrameOptions({
        amount: props.amount,
        email: props.email,
        name: props.name,
        variant: props.variant,
        storePaymentMethod: storePaymentMethod.value,
    }),
);

// Loaded lazily — only needed for handleNextAction (3DS), which appends to
// document.body and works fine outside the shadow root.
const stripeInstance = ref<Stripe | null>(null);

const logger = useLogger();
const { authorizePayment } = createPaymentsService();
const { tokenizePaymentMethod } = createPaymentMethodsService();

const publicKey = computed(
    () => props.paymentMethodOptionResponseEntry.integration.payment_gateway?.stripe?.public_key,
);

/** The context every failure in this form is logged with, filled in from what the form knows. */
function failureContext(params: Omit<PaymentFailureParams, 'gateway'>): Record<string, unknown> {
    return createPaymentFailureContext({
        gateway: PAYMENT_GATEWAY_VARIANT_STRIPE,
        paymentAcceptorId: props.paymentMethodOptionResponseEntry.payment_acceptor.id,
        variant: props.variant,
        invoiceId: props.invoiceId,
        customerId: props.customerId,
        ...params,
    });
}

/**
 * One submit at a time, from the press until its payment has an answer: a second while one is out
 * would make a second confirmation token, and charge it. A frame set up anew has no submit out.
 */
let isSubmitPending = false;

function submit() {
    if (isSubmitPending) return;
    isSubmitPending = true;
    handleSubmit().catch((error) => {
        isSubmitPending = false;
        logger.error(
            'STRIPE_SUBMIT_FAILED',
            'Unexpected error during Stripe submission',
            failureContext({ reason: 'STRIPE_SUBMIT_FAILED', cause: error }),
            error,
        );
        // Nothing has been posted to Stripe at this point, so the submit was simply not sent.
        emit('invalid');
    });
}

async function handleSubmit() {
    const isValid = await props.validateOnSubmit();

    if (!isValid || !frameRef.value?.triggerSubmit()) {
        isSubmitPending = false;
        emit('invalid');
    }
}

function handleSubmitError(error: StripeSubmitError) {
    isSubmitPending = false;
    if (error.type === 'validation_error') {
        emit('invalid');
        return;
    }

    logger.error(
        'STRIPE_CONFIRMATION_TOKEN_FAILED',
        'Stripe submission failed',
        failureContext({ reason: 'STRIPE_CONFIRMATION_TOKEN_FAILED', cause: error }),
        error,
    );
    emitError({
        code: props.variant === 'TOKENIZE' ? 'TOKENIZE_FAILED' : 'AUTHORIZATION_FAILED',
        message: error.message ?? 'Stripe submission failed',
        error,
    });
}

function loadStripeDahlia(key: string): Promise<Stripe> {
    return new Promise<Stripe>((resolve, reject) => {
        if (window.Stripe) {
            resolve(window.Stripe(key));
            return;
        }
        const script = document.createElement('script');
        script.src = STRIPE_SCRIPT_URL;
        script.onload = () => {
            if (!window.Stripe) {
                reject(new Error('Stripe not available after script load'));
                return;
            }
            resolve(window.Stripe(key));
        };
        script.onerror = () => reject(new Error('Failed to load Stripe.js'));
        document.head.appendChild(script);
    });
}

async function getStripeInstance(): Promise<Stripe> {
    if (stripeInstance.value) {
        return stripeInstance.value;
    }

    const key = publicKey.value;
    if (!key) {
        throw new Error('Missing Stripe public key');
    }

    const stripe = await loadStripeDahlia(key);
    stripeInstance.value = stripe;
    return stripe;
}

async function handleConfirmationToken(confirmationTokenId: string) {
    try {
        await confirmWithToken(confirmationTokenId);
    } finally {
        isSubmitPending = false;
    }
}

async function confirmWithToken(confirmationTokenId: string) {
    emit('submitting');

    const paymentAcceptorId = props.paymentMethodOptionResponseEntry.payment_acceptor.id;
    const returnUrl = createReturnUrl({
        paymentAcceptorId,
        intent: props.variant,
        redirectUrl: hostPage.value.returnUrl,
    });

    if (props.variant === 'AUTHORIZE') {
        try {
            const result = await authorizePayment({
                payment_acceptor_id: paymentAcceptorId,
                ...(props.customerId ? { customer_id: props.customerId } : {}),
                payment_gateway_variant: PAYMENT_GATEWAY_VARIANT_STRIPE,
                stripe: { confirmation_token_id: confirmationTokenId },
                amount: props.amount,
                ...(props.context && props.context.type !== 'CHARGE_ON_DEMAND'
                    ? { context: props.context }
                    : {}),
                return_url: returnUrl,
            });
            await handlePaymentResult(result);
        } catch (error) {
            const context = failureContext({
                reason: isInvoiceNoLongerPayable(error)
                    ? 'INVOICE_NO_LONGER_PAYABLE'
                    : 'PAYMENT_AUTHORIZATION_FAILED',
                cause: error,
            });

            if (!warnIfInvoiceNoLongerPayable(logger, error, context)) {
                logger.error(
                    'PAYMENT_AUTHORIZATION_FAILED',
                    `Failed payment authorization for payment acceptor with id ${paymentAcceptorId}`,
                    context,
                    error,
                );
            }
            emitError({
                code: isOutcomeUnknownAfterError(error)
                    ? 'PAYMENT_OUTCOME_UNCONFIRMED'
                    : 'AUTHORIZATION_FAILED',
                message: 'Payment authorization failed',
                error,
            });
        }
        return;
    }

    if (props.variant === 'TOKENIZE') {
        if (!props.customerId) {
            logger.error(
                'TOKENIZATION_FAILED',
                `Missing customer id for payment acceptor with id ${paymentAcceptorId}`,
                failureContext({ reason: 'TOKENIZATION_FAILED_NO_CUSTOMER' }),
            );
            // Returning quietly used to leave the customer looking at a form that had already
            // taken their details and would never do anything with them.
            emitError({ code: 'TOKENIZE_FAILED', message: 'Missing customer id' });
            return;
        }
        try {
            const result = await tokenizePaymentMethod({
                customer_id: props.customerId,
                payment_acceptor_id: paymentAcceptorId,
                payment_gateway_variant: PAYMENT_GATEWAY_VARIANT_STRIPE,
                stripe: { confirmation_token_id: confirmationTokenId },
                return_url: returnUrl,
            });
            await handlePaymentResult(result);
        } catch (error) {
            logger.error(
                'TOKENIZATION_FAILED',
                `Tokenization failed for payment acceptor with id ${paymentAcceptorId}`,
                failureContext({ reason: 'TOKENIZATION_FAILED', cause: error }),
                error,
            );
            emitError({ code: 'TOKENIZE_FAILED', message: 'Tokenization failed', error });
        }
    }
}

async function handlePaymentResult(result: AuthorizePaymentResponse) {
    if (
        result.status === 'ACTION_REQUIRED' &&
        result.action.payment_gateway_variant === PAYMENT_GATEWAY_VARIANT_STRIPE
    ) {
        const clientSecret = result.action.client_secret || result.action.data?.client_secret;
        if (!clientSecret) {
            logger.error(
                'STRIPE_ACTION_FAILED',
                'Missing client_secret in Stripe ACTION_REQUIRED response',
                failureContext({
                    reason: 'STRIPE_ACTION_MISSING_CLIENT_SECRET',
                    extra: { paymentStatus: result.status },
                }),
            );
            emitError({
                code: 'AUTHORIZATION_FAILED',
                message: 'Payment action failed',
                error: result,
            });
            return;
        }

        let stripe: Stripe;
        try {
            stripe = await getStripeInstance();
        } catch (error) {
            logger.error(
                'STRIPE_ACTION_FAILED',
                'Failed to load Stripe.js',
                failureContext({ reason: 'STRIPE_SDK_LOAD_FAILED', cause: error }),
                error,
            );
            emitError({ code: 'AUTHORIZATION_FAILED', message: 'Payment action failed', error });
            return;
        }

        // A rejection goes on to the caller's catch, which must not get Stripe's object either.
        const { error, paymentIntent, setupIntent } = await stripe
            .handleNextAction({ clientSecret })
            .catch((thrown: unknown) => {
                throw summarizeStripeError(thrown);
            });

        if (error) {
            const stripeError = summarizeStripeError(error);
            logger.error(
                'STRIPE_ACTION_FAILED',
                'Stripe handleNextAction failed',
                failureContext({
                    reason: 'STRIPE_NEXT_ACTION_FAILED',
                    cause: stripeError,
                    extra: { stripeErrorCode: error.code, stripeErrorType: error.type },
                }),
                stripeError,
            );
            emitError({
                code: 'AUTHORIZATION_FAILED',
                message: 'Payment action failed',
                error: stripeError,
            });
            return;
        }

        const intentStatus = (paymentIntent ?? setupIntent)?.status;
        const outcome = getStripeIntentOutcome(intentStatus);

        if (outcome === 'SUCCEEDED') {
            succeed();
        } else if (outcome === 'UNCONFIRMED') {
            reportUnconfirmed('STRIPE_NEXT_ACTION_UNCONFIRMED', { intentStatus });
        } else {
            logger.error(
                'STRIPE_ACTION_FAILED',
                'Stripe handleNextAction left the payment incomplete',
                failureContext({
                    reason: 'STRIPE_NEXT_ACTION_INCOMPLETE',
                    extra: { intentStatus },
                }),
            );
            emitError({ code: 'AUTHORIZATION_FAILED', message: 'Payment action failed' });
        }
        return;
    }

    const outcome = getAuthorizeOutcome(result);

    if (outcome === 'SUCCEEDED') {
        succeed();
        return;
    }

    if (outcome === 'UNCONFIRMED') {
        reportUnconfirmed('PAYMENT_PENDING', {
            paymentStatus: result.status,
            paymentResult: result.payment?.result,
        });
        return;
    }

    logger.error(
        'STRIPE_ACTION_FAILED',
        'Unexpected payment result status',
        failureContext({
            reason: 'STRIPE_UNEXPECTED_PAYMENT_STATUS',
            extra: { paymentStatus: result.status },
        }),
    );
    emitError({ code: 'AUTHORIZATION_FAILED', message: 'Payment failed', error: result });
}

async function retrieveIntentStatus({
    intent,
    clientSecret,
}: StripeRedirectReturn): Promise<string> {
    const stripe = await getStripeInstance();

    const rethrowSummarized = (thrown: unknown): never => {
        throw summarizeStripeError(thrown);
    };

    if (intent === 'PAYMENT') {
        const result = await stripe.retrievePaymentIntent(clientSecret).catch(rethrowSummarized);
        if (result.error) throw summarizeStripeError(result.error);
        return result.paymentIntent.status;
    }

    const result = await stripe.retrieveSetupIntent(clientSecret).catch(rethrowSummarized);
    if (result.error) throw summarizeStripeError(result.error);
    return result.setupIntent.status;
}

/**
 * The query string only says what the customer was redirected back with, and anyone can type it,
 * so the outcome is asked of Stripe itself.
 */
async function handleRedirectReturn() {
    if (!redirectReturn) return;

    const { redirectStatus } = redirectReturn;
    let intentStatus: string;

    // The payment the customer came back from is in flight until Stripe answers for it, so the
    // screen and the other forms wait on this read as on a submit from here. Without it the page
    // has only just loaded and nothing is pending anywhere, so a second payment can go out while
    // the SDK is still finding out whether this one went through.
    emit('submitting');

    try {
        intentStatus = await retrieveIntentStatus(redirectReturn);
    } catch (error) {
        logger.error(
            'STRIPE_REDIRECT_RETURN_FAILED',
            'Could not retrieve the payment the Stripe redirect returned from',
            failureContext({
                reason: 'STRIPE_REDIRECT_RETRIEVE_FAILED',
                cause: error,
                extra: { redirectStatus },
            }),
            error,
        );
        emitError({
            code: 'PAYMENT_OUTCOME_UNCONFIRMED',
            message: 'Payment could not be confirmed',
            error,
        });
        return;
    }

    // Stripe has answered for it, so a reload starts a fresh form instead of showing this again.
    clearPaymentRedirectParams();

    const outcome = getStripeIntentOutcome(intentStatus);

    if (outcome === 'SUCCEEDED') {
        succeed();
        return;
    }

    if (outcome === 'UNCONFIRMED') {
        reportUnconfirmed('STRIPE_REDIRECT_UNCONFIRMED', { redirectStatus, intentStatus });
        return;
    }

    const redirectError = new globalThis.Error(
        `Stripe redirect returned a payment with status: ${intentStatus}`,
    );
    logger.error(
        'STRIPE_REDIRECT_RETURN_FAILED',
        'Stripe redirect returned non-succeeded status',
        failureContext({
            reason: 'STRIPE_REDIRECT_RETURN_FAILED',
            extra: { redirectStatus, intentStatus },
        }),
        redirectError,
    );
    emitError({
        code: 'AUTHORIZATION_FAILED',
        message: 'Payment failed',
        error: redirectError,
    });
}

/** "Try again" on the error card: a fresh form, without reloading the page. */
function retry() {
    integrationError.value = undefined;
}

let lastChange: { type: string; isCollapsed: boolean } | undefined;

/**
 * Stripe reports changes it makes itself while it renders as well as the customer's. One that
 * leaves the element empty, collapsed as it was and on the same method is Stripe's own; opening a
 * method or entering anything is the customer's — iDEAL and PayPal have nothing to enter.
 */
function handleChange(type: string, isEmpty: boolean, isCollapsed: boolean) {
    const isAutomatic =
        isEmpty &&
        isCollapsed === (lastChange?.isCollapsed ?? props.collapsed === true) &&
        (lastChange === undefined || type === lastChange.type);

    lastChange = { type, isCollapsed };
    emit('select', {
        paymentMethodType: type,
        paymentGatewayVariant: PAYMENT_GATEWAY_VARIANT_STRIPE,
        ...(isAutomatic && { isAutomatic: true }),
    });
}

function handleReady() {
    isSubmitPending = false;
    emit('select', {
        paymentMethodType: 'card',
        paymentGatewayVariant: PAYMENT_GATEWAY_VARIANT_STRIPE,
        isAutomatic: true,
    });
    emit('ready');
}

function handleLoadError(error: StripeLoadError) {
    isSubmitPending = false;
    logger.error(
        'PAYMENT_INTEGRATION_INITIALIZATION_FAILED',
        'Failed to load the Stripe payment form',
        failureContext({
            reason: 'STRIPE_FORM_LOAD_FAILED',
            cause: error,
            extra: { stripeErrorType: error.type },
        }),
        error,
    );
    emitError({
        code: 'PAYMENT_INTEGRATION_INITIALIZATION_FAILED',
        message: error.message ?? 'Failed to load payment form',
        error,
    });
}

/**
 * Every failure leaves through here, so the card the customer sees always carries the reference
 * they can quote back to support.
 */
function emitError(err: Omit<SdkError, 'reference'>) {
    const failure = createPaymentFailureError(err);
    integrationError.value = failure;
    emit('payment-failed', failure);
}

function succeed() {
    showPaymentSuccess.value = true;
    emit('payment-success');
}

function reportUnconfirmed(reason: string, extra: Record<string, unknown>) {
    logger.warn(
        'PAYMENT_OUTCOME_UNCONFIRMED',
        'The payment outcome could not be confirmed yet',
        failureContext({ reason, extra }),
    );
    emitError({ code: 'PAYMENT_OUTCOME_UNCONFIRMED', message: 'Payment could not be confirmed' });
}

onMounted(() => {
    handleRedirectReturn()
        .catch((error) => {
            logger.error(
                'STRIPE_REDIRECT_RETURN_FAILED',
                'handleRedirectReturn threw unexpectedly',
                failureContext({ reason: 'STRIPE_REDIRECT_RETURN_THREW', cause: error }),
                error,
            );

            // Nothing in there reported it, and the screen is waiting on this form to answer for
            // the return — every other form with it. Said once: a path that already reported an
            // outcome and then threw has had its say.
            if (!showPaymentSuccess.value && !integrationError.value) {
                emitError({
                    code: 'PAYMENT_OUTCOME_UNCONFIRMED',
                    message: 'Payment could not be confirmed',
                    error,
                });
            }
        })
        .finally(() => {
            isConfirmingRedirect.value = false;
        });
});

onBeforeUnmount(() => {
    stripeInstance.value = null;
});
</script>

<template>
    <PaymentCompletedCard
        v-if="showPaymentSuccess"
        :variant="variant"
        :redirecting="redirectsOnSuccess"
    />
    <PaymentErrorCard v-else-if="integrationError" :error="integrationError" @retry="retry" />
    <PaymentIntegrationFormStripeFrame
        v-else-if="publicKey && !isConfirmingRedirect"
        ref="frameRef"
        :public-key="publicKey"
        :options="frameOptions"
        :country-code="countryCode"
        :email="email"
        :name="name"
        :collapsed="collapsed"
        @ready="handleReady"
        @change="handleChange"
        @loaderror="handleLoadError"
        @submit-success="handleConfirmationToken"
        @submit-error="handleSubmitError"
    />
</template>
