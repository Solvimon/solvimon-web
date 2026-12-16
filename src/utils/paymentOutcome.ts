import type { AuthorizePaymentResponse, PaymentDetailsResponse } from '@solvimon/solvimon-types';
import { isApiError } from '@/services/apiError';
import type { Logger } from '@/components/providers/LoggerProvider/LoggerProvider.types';

/**
 * `UNCONFIRMED` is an outcome the customer must not act on yet: the payment may still go through,
 * so offering a retry risks charging them twice.
 */
export type PaymentOutcome = 'SUCCEEDED' | 'UNCONFIRMED' | 'FAILED';

/** For a response that is final; `ACTION_REQUIRED` is the caller's to handle first. */
export function getAuthorizeOutcome(response: AuthorizePaymentResponse): PaymentOutcome {
    if (response.status !== 'SUCCESS') return 'FAILED';

    // A tokenization answers without a payment.
    const result = response.payment?.result;
    if (result === undefined || result === 'AUTHORIZED') return 'SUCCEEDED';
    if (result === 'PENDING') return 'UNCONFIRMED';
    return 'FAILED';
}

export function getPaymentDetailsOutcome(response: PaymentDetailsResponse): PaymentOutcome {
    if (response.payment_status === 'SUCCESS') return 'SUCCEEDED';
    if (response.payment_status === 'FAILURE' || response.payment_status === 'REFUSED') {
        return 'FAILED';
    }
    // ACTION_REQUIRED arrives without an action to take, so all that is left is to wait.
    return 'UNCONFIRMED';
}

export function getStripeIntentOutcome(status: string | undefined): PaymentOutcome {
    if (status === 'succeeded' || status === 'requires_capture') return 'SUCCEEDED';
    if (status === 'processing' || status === undefined) return 'UNCONFIRMED';
    return 'FAILED';
}

/**
 * Whether a payment call that threw may still have been carried out. Only a 4xx says the API
 * turned the request down; a network failure, a timeout, a 5xx or an unreadable success body leave
 * the charge unknown.
 */
export function isOutcomeUnknownAfterError(error: unknown): boolean {
    if (!isApiError(error)) return true;
    return error.statusCode < 400 || error.statusCode >= 500 || error.statusCode === 408;
}

/**
 * Whether the API turned the call down because the invoice cannot be paid at all — it was paid in
 * the meantime, or it is no longer final. Nothing was charged and no gateway was asked, so this is
 * the invoice's state rather than a payment that failed: the screen reloads the invoice and shows
 * it, and the attempt is reported as a warning rather than as a refused payment.
 */
export function isInvoiceNoLongerPayable(error: unknown): boolean {
    return (
        isApiError(error) &&
        error.statusCode === 422 &&
        error.errorCode === 'INVALID_OPERATION' &&
        error.resourceType === 'INVOICE'
    );
}

/**
 * Reports a payment call that threw where the API turned down the invoice rather than the payment,
 * and answers whether it did.
 *
 * Every gateway and every stored-method charge ends here, so this refusal is recognised and logged
 * the same way wherever it happens: as a warning the screen answers itself, never as a payment that
 * failed. The caller logs its own error, under its own code, when this answers `false`.
 */
export function warnIfInvoiceNoLongerPayable(
    logger: Logger,
    error: unknown,
    context: Record<string, unknown>,
): boolean {
    if (!isInvoiceNoLongerPayable(error)) return false;

    // Nothing was charged: the invoice itself can no longer be paid.
    logger.warn('INVOICE_NO_LONGER_PAYABLE', 'The invoice can no longer be paid', context, error);
    return true;
}
