import { type Ref, readonly, ref, watch } from 'vue';
import { hasPaymentRedirectReturn } from '@/utils/paymentRedirect';

export interface AddPaymentMethodRedirectReturn {
    /**
     * Whether what the screen opened is up to confirm a return rather than to add a method from
     * scratch. The confirmation is what the customer came back for, so a screen that would close
     * on a stored method keeps it up instead; closing the moment it lands is a flash they miss.
     */
    isConfirming: Readonly<Ref<boolean>>;
    /** The screen closed what it opened, so it is adding a method again rather than confirming. */
    settle: () => void;
}

/**
 * Opens what confirms a payment method the customer authorised at a gateway.
 *
 * A redirect is a full page navigation, so a screen the customer added a method from remounts with
 * nothing on screen to confirm it — and only the SDK's own payment form can confirm one. Every
 * screen that offers adding a method therefore has to look for a return on the way in and open its
 * form, and each had grown its own version of that rule, which is how one of them came to close the
 * confirmation before the customer could read it.
 */
export function useAddPaymentMethodRedirectReturn({
    open,
    when,
}: {
    /**
     * Shows whatever confirms the return. Called once. A screen that may find it has nothing to
     * show after all answers `false`, so the return is not left looking like it is being confirmed.
     */
    open: () => boolean | void | Promise<boolean | void>;
    /**
     * For a screen whose form needs data it has not loaded yet: the subscription decides which
     * gateways are on offer, and a form opened before that lands can mount on an acceptor the
     * return was not for.
     *
     * `undefined` while the screen does not know yet — a plain boolean would latch on whatever it
     * says before the data arrives — and `false` for a screen that turns out to have nothing to add
     * a method for.
     */
    when?: () => boolean | undefined;
}): AddPaymentMethodRedirectReturn {
    const isConfirming = ref(false);
    const settle = () => {
        isConfirming.value = false;
    };

    // A return sent for a payment belongs to another element on the page, not to this one.
    if (!hasPaymentRedirectReturn('TOKENIZE'))
        return { isConfirming: readonly(isConfirming), settle };

    const confirm = async () => {
        isConfirming.value = true;
        if ((await open()) === false) settle();
    };

    if (when) {
        let hasAnswered = false;

        // `watch` rather than `watchEffect`: the callback is untracked, so what `open` reads on the
        // way past does not become something that fires this again.
        watch(
            when,
            (ready) => {
                if (hasAnswered || ready === undefined) return;

                hasAnswered = true;
                if (ready) void confirm();
            },
            { immediate: true },
        );
    } else {
        void confirm();
    }

    return { isConfirming: readonly(isConfirming), settle };
}
