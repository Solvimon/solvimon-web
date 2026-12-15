import { computed, type ComputedRef, type Ref } from 'vue';

interface PaneChrome {
    /** The gateway has handed the customer something to answer inside the pane. */
    isAwaitingCustomer: ComputedRef<boolean>;
    /** A save is out, challenge or not. What must not be dropped by a stray click. */
    isSaving: ComputedRef<boolean>;
    /** Whether the dialog covers itself: the gateway is working and there is nothing to do. */
    isCovered: ComputedRef<boolean>;
}

/** What a dialog needs off the pane it draws; the pane exposes both as computed refs. */
interface AddPaymentMethodPane {
    isSaving?: boolean;
    isAwaitingCustomer?: boolean;
}

/**
 * What a dialog around the add-payment-method pane shows while a save is out.
 *
 * The gateway draws its challenge — 3-D Secure, a QR code — inside the pane, so a cover over the
 * dialog takes it out of reach and the payment can only time out. While the customer is being
 * waited on, the dialog stands back: no cover, no confirm, and no close button.
 *
 * It cannot stand back by rendering *nothing* in its footer. `Modal` draws its own confirm and
 * cancel whenever the footer slot renders no element — an empty slot is not an empty footer — and
 * blanking the button text only falls back to a default label. So a dialog standing back renders
 * one real action: a cancel that abandons the save, which is also the only way out of a challenge
 * the gateway never answers for.
 */
export function useAddPaymentMethodPaneChrome(
    pane: Ref<AddPaymentMethodPane | undefined>,
): PaneChrome {
    const isAwaitingCustomer = computed(() => !!pane.value?.isAwaitingCustomer);
    const isSaving = computed(() => !!pane.value?.isSaving);

    return {
        isAwaitingCustomer,
        isSaving,
        isCovered: computed(() => isSaving.value && !isAwaitingCustomer.value),
    };
}
