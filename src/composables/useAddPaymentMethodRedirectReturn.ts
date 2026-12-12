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
    /**
     * Takes a stored method as the answer to the return, and says whether the screen closes what
     * it opened. The method that answers a return being confirmed does not: it leaves the
     * gateway's confirmation up to be read, and ends the return, so every method after it closes
     * what the screen opened as an ordinary add does.
     *
     * One call stands for one stored method and spends the return on it, so asking a second time
     * is asking about the next method, not the same one again. Nothing else here is spent by being
     * read: `isConfirming` says where the return stands without moving it.
     */
    settleStoredMethod: () => boolean;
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
    onOpenFailed,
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
    /** An `open` that threw. Without it the failure is swallowed, which is the caller's choice. */
    onOpenFailed?: (error: unknown) => void;
}): AddPaymentMethodRedirectReturn {
    const isConfirming = ref(false);
    const settle = () => {
        isConfirming.value = false;
    };

    const settleStoredMethod = () => {
        if (!isConfirming.value) return true;

        settle();
        return false;
    };

    const result = { isConfirming: readonly(isConfirming), settle, settleStoredMethod };

    // A return sent for a payment belongs to another element on the page, not to this one.
    if (!hasPaymentRedirectReturn('TOKENIZE')) return result;

    const confirm = async () => {
        isConfirming.value = true;

        try {
            if ((await open()) === false) settle();
        } catch (error) {
            // Nothing opened, so the screen is not confirming anything. The caller's own error
            // handling says so to the customer; a rejection left floating here would be unhandled.
            settle();
            throw error;
        }
    };

    /** Reported by whoever opens, not swallowed here, but it must not float as an unhandled one. */
    const confirmReportingFailure = () => {
        confirm().catch((error: unknown) => {
            onOpenFailed?.(error);
        });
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
                if (ready) confirmReportingFailure();
            },
            { immediate: true },
        );
    } else {
        confirmReportingFailure();
    }

    return result;
}
