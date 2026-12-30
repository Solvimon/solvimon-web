import type { Customer, PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';

export interface OnDemandPaymentModalShellProps {
    showModal: boolean;
    title: string;
    subTitle?: string;
    cancelButtonText: string;
    confirmButtonText: string;
    isPending: boolean;
    /** Every pane the modal steps between, in order. */
    panes: readonly string[];
    step: string;
    /** Which of the panes holds the add-payment-method detour, which the shell renders itself. */
    addPaymentMethodPane: string;
    customer?: Customer;
    paymentMethodOptions?: PaymentMethodOptionsResponse;
    /** The scope left out options the API offered, so an empty list is not the gateway's doing. */
    hasOptionsHiddenByScope?: boolean;
    isPaymentMethodOptionsPending?: boolean;
    /** Leaves out the space below the panes, for content that ends in a link rather than a card. */
    noBottomSpacing?: boolean;
}

export interface OnDemandPaymentModalShellEmits {
    (e: 'confirm'): void;
    (e: 'cancel'): void;
    /**
     * The customer left a step the gateway was waiting on them for. Its own event, not `cancel`:
     * a host's cancel is guarded on its save being out, which is exactly when this happens, and
     * in most of them it steps back to the pane the customer came from rather than closing.
     */
    (e: 'abandon'): void;
    (e: 'payment-success'): void;
    (e: 'payment-failed', error: unknown): void;
}
