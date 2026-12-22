import { getQueryParam } from '@/utils/url';

export const PAYMENT_ACCEPTOR_ID_QUERY_STRING = 'payment_acceptor_id';
export const REDIRECT_RESULT_QUERY_STRING = 'redirectResult';
/** What the customer was sent to the gateway for, so only the form that asked acts on the answer. */
export const PAYMENT_INTENT_QUERY_STRING = 'solvimon_intent';

const STRIPE_REDIRECT_STATUS_QUERY_STRING = 'redirect_status';
const STRIPE_PAYMENT_INTENT_CLIENT_SECRET_QUERY_STRING = 'payment_intent_client_secret';
const STRIPE_SETUP_INTENT_CLIENT_SECRET_QUERY_STRING = 'setup_intent_client_secret';

/** Everything a gateway hands back on a redirect return; none of it means anything once handled. */
const REDIRECT_QUERY_STRINGS = [
    PAYMENT_ACCEPTOR_ID_QUERY_STRING,
    PAYMENT_INTENT_QUERY_STRING,
    REDIRECT_RESULT_QUERY_STRING,
    STRIPE_REDIRECT_STATUS_QUERY_STRING,
    'payment_intent',
    STRIPE_PAYMENT_INTENT_CLIENT_SECRET_QUERY_STRING,
    'setup_intent',
    STRIPE_SETUP_INTENT_CLIENT_SECRET_QUERY_STRING,
];

// Adyen's redirect result is opaque: a short prefix, `!`, and a base64 or base64url payload. Only
// that alphabet is let through, so a `%` or markup typed into the address never reaches the API.
const ADYEN_REDIRECT_RESULT_PATTERN = /^[A-Za-z0-9+/=_!.-]{1,16384}$/;
const STRIPE_REDIRECT_STATUS_PATTERN = /^[a-z_]{1,64}$/;
const STRIPE_CLIENT_SECRET_PATTERNS = {
    PAYMENT: /^pi_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/,
    SETUP: /^seti_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/,
} as const;

export type AdyenRedirectReturn =
    | { kind: 'RESULT'; redirectResult: string }
    | { kind: 'MISSING_PAYMENT_ACCEPTOR' }
    | { kind: 'INVALID' };

export type StripeRedirectReturn = {
    redirectStatus: string;
    intent: 'PAYMENT' | 'SETUP';
    clientSecret: string;
};

/** Paying for something, or storing a method to pay with later. */
export type PaymentIntent = 'AUTHORIZE' | 'TOKENIZE';

/**
 * Whether a return in the address was sent for this intent.
 *
 * A page can hold several of the SDK's elements and a return carries one acceptor for all of them,
 * so without this an element that stores payment methods would confirm — and clear the address of —
 * a payment another element is waiting for.
 *
 * A URL that names no intent was written by a version before this one, and is taken by whoever asks:
 * that is what those versions did, and a customer part-way through a redirect when the host moved on
 * still gets their answer. One naming something this version does not know is left alone instead,
 * since acting on it would be guessing at what a later version meant.
 */
function isForIntent(intent: PaymentIntent): boolean {
    const named = getQueryParam(PAYMENT_INTENT_QUERY_STRING);
    return !named || named === intent;
}

/**
 * Where a gateway sends the customer back to. It carries the acceptor that was used and what the
 * customer was sent away for, so that of the SDK's elements on the page, only the one waiting for
 * this answer acts on it.
 */
export function createReturnUrl({
    paymentAcceptorId,
    intent,
    redirectUrl = window.location.href,
}: {
    redirectUrl?: string;
    paymentAcceptorId: string;
    intent: PaymentIntent;
}): string {
    const returnUrl = new URL(redirectUrl);
    returnUrl.searchParams.set(PAYMENT_ACCEPTOR_ID_QUERY_STRING, paymentAcceptorId);
    returnUrl.searchParams.set(PAYMENT_INTENT_QUERY_STRING, intent);
    return returnUrl.toString();
}

/** Whether the page was returned to from a gateway redirect sent for this intent. */
export function hasPaymentRedirectReturn(intent: PaymentIntent): boolean {
    const hasReturn =
        !!getQueryParam(PAYMENT_ACCEPTOR_ID_QUERY_STRING) &&
        (!!getQueryParam(REDIRECT_RESULT_QUERY_STRING) ||
            !!getQueryParam(STRIPE_REDIRECT_STATUS_QUERY_STRING));

    return hasReturn && isForIntent(intent);
}

/**
 * The acceptor a return in the address was sent for, when it was sent for this intent. The form
 * rendering that acceptor is the one that confirms the return, which lets the others be held off
 * until it has started up far enough to speak for itself.
 *
 * Asked of the gateway readers themselves rather than of the address: a return neither of them
 * would act on — a Stripe status without the client secret that goes with it, say — is one no form
 * will ever answer for, and the others would be held off for it for the life of the page.
 */
export function readReturnPaymentAcceptorId(intent: PaymentIntent): string | undefined {
    const paymentAcceptorId = getQueryParam(PAYMENT_ACCEPTOR_ID_QUERY_STRING);
    if (!paymentAcceptorId) return undefined;

    const isForAForm =
        !!readAdyenRedirectReturn(paymentAcceptorId, intent) ||
        !!readStripeRedirectReturn(paymentAcceptorId, intent);

    return isForAForm ? paymentAcceptorId : undefined;
}

/**
 * The Adyen redirect return this form is waiting for. One sent for another acceptor, or for
 * something other than what this form does, is left to the form it belongs to, so of the forms on a
 * page only one ever confirms a return and takes it out of the address.
 */
export function readAdyenRedirectReturn(
    paymentAcceptorId: string,
    intent: PaymentIntent,
): AdyenRedirectReturn | undefined {
    const redirectResult = getQueryParam(REDIRECT_RESULT_QUERY_STRING);
    if (!redirectResult) return;
    if (!isForIntent(intent)) return;

    const urlPaymentAcceptorId = getQueryParam(PAYMENT_ACCEPTOR_ID_QUERY_STRING);
    if (!urlPaymentAcceptorId) return { kind: 'MISSING_PAYMENT_ACCEPTOR' };
    if (urlPaymentAcceptorId !== paymentAcceptorId) return;

    if (!ADYEN_REDIRECT_RESULT_PATTERN.test(redirectResult)) return { kind: 'INVALID' };

    return { kind: 'RESULT', redirectResult };
}

/**
 * The Stripe redirect return this form is waiting for, if it is one Stripe could send. As for Adyen,
 * a return for another acceptor or for something other than what this form does is left alone.
 */
export function readStripeRedirectReturn(
    paymentAcceptorId: string,
    intent: PaymentIntent,
): StripeRedirectReturn | undefined {
    if (getQueryParam(PAYMENT_ACCEPTOR_ID_QUERY_STRING) !== paymentAcceptorId) return;
    if (!isForIntent(intent)) return;

    const redirectStatus = getQueryParam(STRIPE_REDIRECT_STATUS_QUERY_STRING);
    if (!redirectStatus || !STRIPE_REDIRECT_STATUS_PATTERN.test(redirectStatus)) return;

    const paymentIntentClientSecret = getQueryParam(
        STRIPE_PAYMENT_INTENT_CLIENT_SECRET_QUERY_STRING,
    );
    if (paymentIntentClientSecret) {
        if (!STRIPE_CLIENT_SECRET_PATTERNS.PAYMENT.test(paymentIntentClientSecret)) return;
        return { redirectStatus, intent: 'PAYMENT', clientSecret: paymentIntentClientSecret };
    }

    const setupIntentClientSecret = getQueryParam(STRIPE_SETUP_INTENT_CLIENT_SECRET_QUERY_STRING);
    if (setupIntentClientSecret) {
        if (!STRIPE_CLIENT_SECRET_PATTERNS.SETUP.test(setupIntentClientSecret)) return;
        return { redirectStatus, intent: 'SETUP', clientSecret: setupIntentClientSecret };
    }
}

/**
 * Takes the redirect return out of the address, so a reload or a shared link does not hand the
 * same result to the gateway a second time.
 */
export function clearPaymentRedirectParams(): void {
    const url = new URL(window.location.href);
    const present = REDIRECT_QUERY_STRINGS.filter((name) => url.searchParams.has(name));
    if (!present.length) return;

    present.forEach((name) => url.searchParams.delete(name));
    window.history.replaceState(window.history.state, '', url.toString());
}
