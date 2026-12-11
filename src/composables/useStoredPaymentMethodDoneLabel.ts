import { computed, type ComputedRef } from 'vue';
import { useIntl } from '@solvimon/solvimon-ui';

/**
 * The one action left under a gateway's confirmation. The method is stored by then, so what is on
 * screen is left behind rather than cancelled — and every screen that shows one says it the same
 * way. The id is the one the payment methods screen introduced it under, so the five locales keep
 * the wording they already have.
 */
export function useStoredPaymentMethodDoneLabel(): ComputedRef<string> {
    const { $t } = useIntl();

    return computed(() =>
        $t({
            defaultMessage: 'Done',
            id: 'screens.payment_method_management.done_button',
            description:
                'Button closing the confirmation of a payment method stored at a gateway, on every screen that shows one',
        }),
    );
}
