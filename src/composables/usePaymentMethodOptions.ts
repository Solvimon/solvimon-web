import type { PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import { computed } from 'vue';
import { isEqual } from '@solvimon/solvimon-ui';
import { useService } from './useService';
import { usePortalScope } from '@/composables/usePortalScope';
import { createPaymentMethodsService } from '@/services/paymentMethods';
import type {
    GetPaymentMethodOptionsByCustomerIdPayload,
    GetPaymentMethodOptionsByPortalUrlIdPayload,
    GetPaymentMethodOptionsPayload,
} from '@/services/paymentMethods.types';

function hasPortalUrlId(
    payload: GetPaymentMethodOptionsPayload,
): payload is GetPaymentMethodOptionsByPortalUrlIdPayload {
    return payload.portalUrlId !== undefined;
}

function hasCustomerId(
    payload: GetPaymentMethodOptionsPayload,
): payload is GetPaymentMethodOptionsByCustomerIdPayload {
    return payload.customerId !== undefined;
}

export function usePaymentMethodOptions() {
    const { getPaymentMethodOptions } = createPaymentMethodsService();
    const { isGranted } = usePortalScope();
    const isAllowed = isGranted({ action: 'payment.view_method_options' });
    // Adyen hands a 3DS challenge or a redirect back to be verified. Refused there, the customer has
    // been through their bank's step and is never told whether it went through.
    const canVerify = isGranted({ action: 'payment.verify_details' });
    const withUsableGateways = (options: PaymentMethodOptionsResponse) =>
        canVerify
            ? options
            : options.filter(
                  ({ integration }) => integration?.payment_gateway?.variant !== 'ADYEN',
              );
    const lookUp = (payload: GetPaymentMethodOptionsPayload) =>
        hasPortalUrlId(payload)
            ? getPaymentMethodOptions({ portalUrlId: payload.portalUrlId })
            : hasCustomerId(payload)
              ? getPaymentMethodOptions({
                    customerId: payload.customerId,
                    subscriptionId: payload.subscriptionId,
                    invoiceId: payload.invoiceId,
                    amount: payload.amount,
                    country: payload.country,
                })
              : getPaymentMethodOptions({
                    subscriptionId: payload.subscriptionId,
                    amount: payload.amount,
                    country: payload.country,
                });

    /** The options as the API gave them and what they answer. Only successes are held, so a failure is asked again. */
    let held:
        | { payload: GetPaymentMethodOptionsPayload; options: PaymentMethodOptionsResponse }
        | undefined;

    /**
     * The request a lookup is waiting on. Held outside a ref because it is a promise to share, not
     * state to render, and cleared once it settles.
     */
    let inFlight:
        | {
              payload: GetPaymentMethodOptionsPayload;
              options: Promise<PaymentMethodOptionsResponse>;
          }
        | undefined;

    /**
     * Joining goes through `execute` like any other lookup, so a payload asked again after the
     * caller left it is once more the one whose answer is shown.
     */
    const service = ({
        payload,
        fresh,
    }: {
        payload: GetPaymentMethodOptionsPayload;
        fresh: boolean;
    }) => {
        if (!fresh && inFlight && isEqual(payload, inFlight.payload)) {
            return inFlight.options;
        }

        const options = lookUp(payload);
        const clear = () => {
            if (inFlight?.options === options) {
                inFlight = undefined;
            }
        };
        options.then(clear, clear);
        inFlight = { payload, options };
        return options;
    };

    const initialValue: PaymentMethodOptionsResponse = [];
    const { data, execute, settle, apiStatus, error, isPending } = useService({
        initialValue,
        service,
    });

    /**
     * Callers watch country and amount and ask again on every change, so a payload already looked
     * up is answered from what is held, and one still being looked up is joined. Both are needed:
     * two callers reacting to the same change ask in the same tick, before there is an answer to
     * hold on to. Whatever answers last, what is shown is the answer to the payload asked last.
     */
    let latestPayload: GetPaymentMethodOptionsPayload | undefined;

    /** `fresh` asks the API again, for options that changed with something the payload does not hold. */
    const get = async (
        payload: GetPaymentMethodOptionsPayload,
        { fresh = false }: { fresh?: boolean } = {},
    ): Promise<PaymentMethodOptionsResponse> => {
        if (!isAllowed) return initialValue;

        latestPayload = payload;

        if (!fresh && held && isEqual(payload, held.payload)) {
            settle(held.options);
            return withUsableGateways(held.options);
        }

        const options = await execute({ payload, fresh });
        // An answer the caller moved on from is not shown, so it does not take the place of one that is.
        if (latestPayload === payload) {
            held = { payload, options };
        }
        return withUsableGateways(options);
    };

    const paymentMethodOptions = computed(() => withUsableGateways(data.value));

    /** The API offered options that are left out here because of the scope. */
    const optionsHiddenByScope = computed(() =>
        data.value.filter((option) => !paymentMethodOptions.value.includes(option)),
    );
    const hasOptionsHiddenByScope = computed(() => optionsHiddenByScope.value.length > 0);

    return {
        paymentMethodOptions,
        optionsHiddenByScope,
        hasOptionsHiddenByScope,
        get,
        apiStatus,
        error,
        isPending,
    };
}
