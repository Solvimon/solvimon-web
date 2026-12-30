import type { PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue';
import { hasRenderablePaymentIntegration } from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.lib';
import { useExperimentalFeature } from '@/components/providers/ExperimentalFeatureProvider/composables/useExperimentalFeature';
import { useLogger } from '@/components/providers';
import { usePortalScope } from '@/composables/usePortalScope';

/**
 * Options start out as an empty array and stay that way when a gateway has nothing to offer, so a
 * screen that only asks "are there any" renders fetching and broken identically. Hence three.
 */
export type PaymentMethodAvailability = 'LOADING' | 'UNAVAILABLE' | 'READY';

export interface PaymentMethodAvailabilityContext {
    invoiceId?: string;
    subscriptionId?: string;
}

export function usePaymentMethodAvailability({
    paymentMethodOptions,
    hasOptionsHiddenByScope,
    isLoading,
    context,
}: {
    paymentMethodOptions: MaybeRefOrGetter<PaymentMethodOptionsResponse | undefined>;
    /** The API offered options that the scope keeps from the customer. */
    hasOptionsHiddenByScope?: MaybeRefOrGetter<boolean | undefined>;
    isLoading: MaybeRefOrGetter<boolean | undefined>;
    context?: MaybeRefOrGetter<PaymentMethodAvailabilityContext>;
}) {
    const logger = useLogger();
    const experimentalFeatures = useExperimentalFeature();
    const canViewOptions = usePortalScope().isGranted({ action: 'payment.view_method_options' });

    const options = computed<PaymentMethodOptionsResponse>(
        () => toValue(paymentMethodOptions) ?? [],
    );

    const availability = computed<PaymentMethodAvailability>(() => {
        if (toValue(isLoading)) {
            return 'LOADING';
        }

        return hasRenderablePaymentIntegration(options.value, {
            excludeExpressPaymentMethods: !!experimentalFeatures?.value?.['express-checkout'],
        })
            ? 'READY'
            : 'UNAVAILABLE';
    });

    /** Options that are there but cannot be rendered are the merchant's to fix, whatever the scope. */
    const isEmptiedByScope = computed(
        () => options.value.length === 0 && (!canViewOptions || !!toValue(hasOptionsHiddenByScope)),
    );

    /**
     * By acceptor rather than by code alone, so a misconfigured merchant is one issue whose event
     * count is the number of customers who could not pay, not one issue per invoice.
     */
    const fingerprint = computed(() => {
        const paymentAcceptorIds = [
            ...new Set(options.value.map(({ payment_acceptor }) => payment_acceptor?.id)),
        ].filter((id): id is string => !!id);

        return [
            'NO_PAYMENT_METHODS_AVAILABLE',
            ...(paymentAcceptorIds.length ? paymentAcceptorIds.sort() : ['no_payment_acceptor']),
        ];
    });

    watch(
        () => [availability.value, fingerprint.value.join('|'), isEmptiedByScope.value] as const,
        ([currentAvailability, currentFingerprint, currentIsEmptiedByScope], previous) => {
            if (currentAvailability !== 'UNAVAILABLE') {
                return;
            }

            // Already reported, unless a different merchant is now the broken one, or the cause is.
            if (
                previous?.[0] === 'UNAVAILABLE' &&
                previous[1] === currentFingerprint &&
                previous[2] === currentIsEmptiedByScope
            ) {
                return;
            }

            const { invoiceId, subscriptionId } = toValue(context) ?? {};
            const contextIds = {
                ...(invoiceId ? { invoiceId } : {}),
                ...(subscriptionId ? { subscriptionId } : {}),
            };

            if (currentIsEmptiedByScope) {
                logger.warn(
                    'PORTAL_SCOPE_DENIED',
                    'The portal_url scope leaves no payment method to offer',
                    contextIds,
                );
                return;
            }

            logger.error(
                'NO_PAYMENT_METHODS_AVAILABLE',
                'No payment method can be offered to the customer',
                {
                    fingerprint: fingerprint.value,
                    paymentAcceptorIds: options.value.map(
                        ({ payment_acceptor }) => payment_acceptor?.id,
                    ),
                    integrationIds: options.value.map(({ integration }) => integration?.id),
                    ...contextIds,
                },
            );
        },
        { immediate: true },
    );

    return { availability };
}
