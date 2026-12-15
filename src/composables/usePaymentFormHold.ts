import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';

/**
 * Whether the payment form is held — dimmed, and out of reach of the pointer — while a payment is
 * on its way, so the customer cannot change what is being paid with.
 *
 * Not while the gateway is waiting on the customer: Adyen draws a 3DS challenge, a QR code and the
 * like inside the form, and a held form would leave the customer unable to reach it. The pay
 * button stays off either way; the form itself takes one payment at a time.
 *
 * `isPaymentThrough` is for a screen that goes on waiting after the payment itself is through — a
 * checkout session polls for its completion for up to a minute — and only parts the two holds
 * below. Screens that let go of the payment on success need not pass it.
 */
export function usePaymentFormHold(
    isPaymentPending: Ref<boolean>,
    isPaymentThrough?: Ref<boolean>,
): {
    isFormHeld: ComputedRef<boolean>;
    isFormOutOfReach: ComputedRef<boolean>;
    isAwaitingCustomer: ComputedRef<boolean>;
    handleActionRequired: () => void;
    handleSubmitting: () => void;
} {
    const isAwaitingCustomer = ref(false);

    watch(
        isPaymentPending,
        (isPending) => {
            if (!isPending) isAwaitingCustomer.value = false;
        },
        { flush: 'sync' },
    );

    const isFormHeld = computed(() => isPaymentPending.value && !isAwaitingCustomer.value);

    return {
        isFormHeld,
        /**
         * Whether the gateway has handed the customer something to do inside the form. A host that
         * puts its own chrome over the form reads this: the challenge is the one thing on screen
         * worth answering, and an action offered beside it would be refused until it is.
         */
        isAwaitingCustomer: computed(() => isAwaitingCustomer.value),
        /**
         * Whether the form is out of the keyboard's reach as well, which `inert` is for. A form the
         * gateway has put through shows a confirmation where its fields were: there is nothing left
         * to type into, and `inert` over it would take that confirmation out of the accessibility
         * tree for as long as the screen waits.
         */
        isFormOutOfReach: computed(() => isFormHeld.value && !isPaymentThrough?.value),
        handleActionRequired: () => {
            isAwaitingCustomer.value = true;
        },
        /**
         * The gateway is working again — it took the challenge's answer and is confirming it — so
         * the form goes back under the hold for the rest of the payment.
         */
        handleSubmitting: () => {
            isAwaitingCustomer.value = false;
        },
    };
}
