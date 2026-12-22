import type { AuthorizePaymentResponse } from '@solvimon/solvimon-types';
import {
    getAuthorizeOutcome,
    getPaymentDetailsOutcome,
    getStripeIntentOutcome,
    isInvoiceNoLongerPayable,
    isOutcomeUnknownAfterError,
    warnIfInvoiceNoLongerPayable,
} from './paymentOutcome';
import { ApiError } from '@/services/apiError';
import type { Logger } from '@/components/providers/LoggerProvider/LoggerProvider.types';

const authorizeResponse = (status: string, result?: string) =>
    ({
        status,
        ...(result ? { payment: { result } } : {}),
    }) as unknown as AuthorizePaymentResponse;

describe('getAuthorizeOutcome', () => {
    it('succeeds on an authorized payment', () => {
        expect(getAuthorizeOutcome(authorizeResponse('SUCCESS', 'AUTHORIZED'))).toBe('SUCCEEDED');
    });

    it('succeeds on a tokenization, which answers without a payment', () => {
        expect(getAuthorizeOutcome(authorizeResponse('SUCCESS'))).toBe('SUCCEEDED');
    });

    // SEPA and other asynchronous methods report SUCCESS with a payment still pending. Calling
    // that a failure invited the customer to pay again.
    it('leaves a pending payment unconfirmed rather than failed', () => {
        expect(getAuthorizeOutcome(authorizeResponse('SUCCESS', 'PENDING'))).toBe('UNCONFIRMED');
    });

    it.each(['REFUSED', 'ERROR', 'CANCELLED'])('fails a %s payment', (result) => {
        expect(getAuthorizeOutcome(authorizeResponse('SUCCESS', result))).toBe('FAILED');
    });

    it.each(['FAILURE', 'REFUSED'])('fails a %s response', (status) => {
        expect(getAuthorizeOutcome(authorizeResponse(status, 'AUTHORIZED'))).toBe('FAILED');
    });
});

describe('getPaymentDetailsOutcome', () => {
    it.each([
        ['SUCCESS', 'SUCCEEDED'],
        ['FAILURE', 'FAILED'],
        ['REFUSED', 'FAILED'],
        ['ACTION_REQUIRED', 'UNCONFIRMED'],
        ['PENDING', 'UNCONFIRMED'],
    ])('reads %s as %s', (payment_status, outcome) => {
        expect(getPaymentDetailsOutcome({ payment_status } as never)).toBe(outcome);
    });
});

describe('getStripeIntentOutcome', () => {
    it.each([
        ['succeeded', 'SUCCEEDED'],
        ['requires_capture', 'SUCCEEDED'],
        ['processing', 'UNCONFIRMED'],
        [undefined, 'UNCONFIRMED'],
        ['requires_payment_method', 'FAILED'],
        ['requires_action', 'FAILED'],
        ['canceled', 'FAILED'],
    ])('reads %s as %s', (status, outcome) => {
        expect(getStripeIntentOutcome(status)).toBe(outcome);
    });
});

describe('isOutcomeUnknownAfterError', () => {
    it('cannot tell when the request never got an answer', () => {
        expect(isOutcomeUnknownAfterError(new TypeError('Failed to fetch'))).toBe(true);
    });

    it.each([500, 502, 503, 504, 408])('cannot tell after a %i', (statusCode) => {
        expect(isOutcomeUnknownAfterError(new ApiError({ statusCode }))).toBe(true);
    });

    it('cannot tell when a success body could not be read', () => {
        expect(isOutcomeUnknownAfterError(new ApiError({ statusCode: 200 }))).toBe(true);
    });

    it.each([400, 402, 404, 422])('knows a %i was turned down', (statusCode) => {
        expect(isOutcomeUnknownAfterError(new ApiError({ statusCode }))).toBe(false);
    });
});

describe('isInvoiceNoLongerPayable', () => {
    const notPayable = {
        statusCode: 422,
        errorCode: 'INVALID_OPERATION',
        resourceType: 'INVOICE',
    };

    it('knows the invoice itself was turned down, not the payment', () => {
        expect(isInvoiceNoLongerPayable(new ApiError(notPayable))).toBe(true);
    });

    it('leaves a refused payment alone', () => {
        expect(
            isInvoiceNoLongerPayable(new ApiError({ statusCode: 422, errorCode: 'REFUSED' })),
        ).toBe(false);
    });

    it('leaves the same refusal about another resource alone', () => {
        expect(
            isInvoiceNoLongerPayable(new ApiError({ ...notPayable, resourceType: 'SUBSCRIPTION' })),
        ).toBe(false);
    });

    it('is not fooled by a dropped connection', () => {
        expect(isInvoiceNoLongerPayable(new TypeError('Failed to fetch'))).toBe(false);
    });
});

describe('warnIfInvoiceNoLongerPayable', () => {
    const notPayable = new ApiError({
        statusCode: 422,
        errorCode: 'INVALID_OPERATION',
        resourceType: 'INVOICE',
    });
    const logger = () => ({ warn: vi.fn(), error: vi.fn() }) as unknown as Logger;

    it('warns rather than errors when the invoice can no longer be paid', () => {
        const log = logger();

        expect(warnIfInvoiceNoLongerPayable(log, notPayable, { reason: 'X' })).toBe(true);
        expect(log.warn).toHaveBeenCalledWith(
            'INVOICE_NO_LONGER_PAYABLE',
            'The invoice can no longer be paid',
            { reason: 'X' },
            notPayable,
        );
        expect(log.error).not.toHaveBeenCalled();
    });

    it('leaves a payment that really failed to the caller', () => {
        const log = logger();

        expect(warnIfInvoiceNoLongerPayable(log, new TypeError('Failed to fetch'), {})).toBe(false);
        expect(log.warn).not.toHaveBeenCalled();
    });
});
