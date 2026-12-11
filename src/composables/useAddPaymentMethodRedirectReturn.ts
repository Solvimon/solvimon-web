import { type Ref, ref, watchEffect } from 'vue';
import { hasPaymentRedirectReturn } from '@/utils/paymentRedirect';

export interface AddPaymentMethodRedirectReturn {
    /**
     * Whether what the screen opened is up to confirm a return rather than to add a method from
     * scratch. The confirmation is what the customer came back for, so a screen that would close
     * on a stored method keeps it up instead; closing the moment it lands is a flash they miss.
     */
    isConfirming: Ref<boolean>;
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
 *
 * `when` is for a screen whose form needs data it has not loaded yet: the subscription decides which
 * gateways are on offer, and a form opened before that lands can mount on an acceptor the return was
 * not for. It answers `undefined` while the screen does not know yet, and `false` for a screen that
 * turns out to have nothing to add a method for.
 */
export function useAddPaymentMethodRedirectReturn({
    open,
    when,
}: {
    /** Shows whatever confirms the return. Called once. */
    open: () => void;
    when?: () => boolean | undefined;
}): AddPaymentMethodRedirectReturn {
    const isConfirming = ref(false);
    const settle = () => {
        isConfirming.value = false;
    };

    // A return sent for a payment belongs to another element on the page, not to this one.
    if (!hasPaymentRedirectReturn('TOKENIZE')) return { isConfirming, settle };

    const confirm = () => {
        isConfirming.value = true;
        open();
    };

    if (!when) {
        confirm();
        return { isConfirming, settle };
    }

    let hasAnswered = false;
    watchEffect(() => {
        if (hasAnswered) return;

        const ready = when();
        if (ready === undefined) return;

        hasAnswered = true;
        if (ready) confirm();
    });

    return { isConfirming, settle };
}
