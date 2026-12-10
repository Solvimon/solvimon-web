import type { CoreConfiguration, RawPaymentMethod } from '@adyen/adyen-web';
import type {
    Amount,
    PaymentMethodOptionAdyen,
    PaymentMethodOptionResponseEntry,
} from '@solvimon/solvimon-types';
import type { Logger } from '@/components/providers/LoggerProvider/LoggerProvider.types';
import { toMinorUnitAmount } from '@/utils/amount';
import { filterOutExpressPaymentMethods } from '@/utils/paymentMethods';
import {
    PAYMENT_ACCEPTOR_ID_QUERY_STRING,
    PAYMENT_INTENT_QUERY_STRING,
    type PaymentIntent,
} from '@/utils/paymentRedirect';

export function getAdyenClientKeyFromPaymentMethodOptionsResponse(
    paymentMethodOptionResponse: PaymentMethodOptionResponseEntry,
): string | undefined {
    return paymentMethodOptionResponse.integration.payment_gateway?.adyen?.public_key;
}

/**
 * Maps the Adyen payment methods to an array of RawPaymentMethod.
 * If no payment methods are found, returns an empty array.
 */
export function mapAdyenPaymentMethods(
    paymentMethodOptionResponse: PaymentMethodOptionResponseEntry,
): RawPaymentMethod[] {
    return (
        paymentMethodOptionResponse.options
            ?.filter(
                (option): option is PaymentMethodOptionAdyen =>
                    option.payment_gateway_variant === 'ADYEN',
            )
            .flatMap((adyenPaymentMethodOption) =>
                mapAdyenPaymentMethod(adyenPaymentMethodOption.adyen),
            ) ?? []
    );
}

export function getAdyenDropInPaymentMethods(
    paymentMethodOptionResponse: PaymentMethodOptionResponseEntry,
    { excludeExpressPaymentMethods = false }: { excludeExpressPaymentMethods?: boolean } = {},
): RawPaymentMethod[] {
    const paymentMethods = mapAdyenPaymentMethods(paymentMethodOptionResponse);

    return excludeExpressPaymentMethods
        ? filterOutExpressPaymentMethods(paymentMethods)
        : paymentMethods;
}

/**
 * Maps the Adyen payment method to a RawPaymentMethod.
 */
export function mapAdyenPaymentMethod(adyen: PaymentMethodOptionAdyen['adyen']): RawPaymentMethod {
    return {
        type: adyen.type,
        name: adyen.name,
        ...(adyen.issuers ? { issuers: adyen.issuers } : {}),
        ...(adyen.brands ? { brands: adyen.brands } : {}),
        ...(adyen.funding_source ? { fundingSource: adyen.funding_source } : {}),
        ...(adyen.configuration ? { configuration: adyen.configuration } : {}),
    };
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

/**
 * Gets the Adyen environment from the payment method options response.
 * If no environment is set, or the environment is not supported, it defaults to live.
 */
export function getAdyenEnvironmentFromPaymentMethodOptionsResponse(
    paymentMethodsOptionsResponse: PaymentMethodOptionResponseEntry | undefined,
    logger: Logger,
): CoreConfiguration['environment'] {
    const environment =
        paymentMethodsOptionsResponse?.integration.payment_gateway?.adyen?.environment;

    if (!environment) {
        logger.warn(
            'ADYEN_INVALID_CONFIGURATION',
            'No environment set for adyen advanced flow, defaulted to live',
        );
        return 'live';
    }

    switch (environment) {
        case 'TEST':
            return 'test';
        case 'LIVE_IN':
            return 'live-in';
        case 'LIVE_AU':
            return 'live-au';
        case 'LIVE_US':
            return 'live-us';
        case 'LIVE_APSE':
            return 'live-apse';
        case 'LIVE':
            return 'live';
        default:
            logger.warn(
                'ADYEN_INVALID_CONFIGURATION',
                `Unsupported environment "${environment}" for adyen advanced flow, defaulted to "live"`,
            );
            return 'live';
    }
}

/**
 * Gets the Adyen express checkout configuration.
 */
export function getAdyenExpressCheckoutConfiguration({
    amount,
    countryCode,
    locale,
    paymentMethodOptionResponse,
    logger,
    onSubmit,
}: {
    amount?: Amount;
    countryCode: CoreConfiguration['countryCode'];
    locale: CoreConfiguration['locale'];
    paymentMethodOptionResponse: PaymentMethodOptionResponseEntry;
    logger: Logger;
    onSubmit?: CoreConfiguration['onSubmit'];
}): CoreConfiguration {
    return {
        ...(amount ? { amount: toMinorUnitAmount(amount) } : {}),
        ...(onSubmit ? { onSubmit } : {}),
        analytics: { enabled: false },
        clientKey: getAdyenClientKeyFromPaymentMethodOptionsResponse(paymentMethodOptionResponse),
        countryCode,
        environment: getAdyenEnvironmentFromPaymentMethodOptionsResponse(
            paymentMethodOptionResponse,
            logger,
        ),
        locale,
        paymentMethodsResponse: {
            paymentMethods: mapAdyenPaymentMethods(paymentMethodOptionResponse),
        },
    };
}

/**
 * Transforms an object to an Adyen object.
 */
export function transformObjectToAdyenObject(obj?: object) {
    return obj
        ? Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, String(value)]))
        : undefined;
}
