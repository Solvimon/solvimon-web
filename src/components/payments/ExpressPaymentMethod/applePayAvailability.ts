/**
 * Why Apple Pay is not on offer.
 *
 * `DEVICE` is the ordinary absence — a browser that cannot pay with Apple Pay at all, which is
 * most of them. The others are a page or a domain set up wrong. Reported as one code they read
 * alike, and a merchant bringing up their own domain cannot tell the one they have to fix from
 * the one that happens on every Windows laptop.
 */
export type ApplePayAbsence = 'DEVICE' | 'INSECURE_DOCUMENT' | 'UNKNOWN';

/**
 * Read off the browser rather than off whatever the gateway's availability check rejected with,
 * so the branch does not move when the gateway rewords its errors.
 *
 * Note what is *not* here: whether this domain is registered for the merchant. Nothing the page
 * can ask says so — `canMakePayments()` answers for the device alone, and a page on an
 * unregistered domain passes every check below and only fails at merchant validation, once the
 * customer has tapped the button.
 */
export function getApplePayAbsence(): ApplePayAbsence {
    // Apple Pay runs only on a secure document, whatever the device. A domain still being brought
    // up over http never shows the button, however it is registered with Apple.
    if (window.location.protocol !== 'https:') return 'INSECURE_DOCUMENT';

    if (typeof ApplePaySession === 'undefined') return 'DEVICE';

    try {
        if (!ApplePaySession.canMakePayments()) return 'DEVICE';
    } catch {
        return 'DEVICE';
    }

    return 'UNKNOWN';
}

/**
 * Adyen's one error for a failed merchant validation.
 *
 * Merchant validation is the only place a domain that is not registered for the merchant
 * identifier, or whose `/.well-known/apple-developer-merchantid-domain-association` file is not
 * served, can be told apart from a device that simply has no Apple Pay. Adyen's `ApplePayService`
 * calls its `onError` from the `onvalidatemerchant` rejection and from nowhere else, so an error
 * carrying this message is that rejection.
 *
 * The wording is Adyen's, which is why it is matched here alone and covered by a test: an upgrade
 * that rewords it fails loudly rather than quietly filing every unregistered domain back under
 * "something went wrong".
 */
const ADYEN_APPLE_PAY_SERVICE_ERROR = 'ApplePay - Something went wrong on ApplePayService';

export function isApplePayMerchantValidationError(error: unknown): boolean {
    return error instanceof Error && error.message === ADYEN_APPLE_PAY_SERVICE_ERROR;
}
