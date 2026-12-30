import type {
    Customer,
    PaymentMethod,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';

export const PAYMENT_METHODS_MODAL_STEPS = ['LIST', 'ADD_PAYMENT_METHOD'] as const;

export type PaymentMethodsModalStep = (typeof PAYMENT_METHODS_MODAL_STEPS)[number];

export interface PaymentMethodsModalProps {
    showModal: boolean;
    /**
     * Where the modal opens. Opened on adding a method, it closes once one is stored rather than
     * going on to the list — unless `closeOnSuccess` says it does not.
     * @default 'LIST'
     */
    start?: PaymentMethodsModalStep;
    /**
     * Whether a stored method closes a modal opened on adding one. A host confirming what the
     * customer authorised at a gateway holds it false while that confirmation is up: closing the
     * moment it lands would flash past them, leaving them without an answer either way.
     * @default true
     */
    closeOnSuccess?: boolean;
    customer?: Customer;
    paymentMethods: PaymentMethod[];
    /** The host is reloading the methods, so the list waits rather than claiming there are none. */
    isPaymentMethodsPending?: boolean;
    /** Options the host already looked up; without them the modal looks them up when it opens. */
    paymentMethodOptions?: PaymentMethodOptionsResponse;
    /** The scope left out options the API offered, so an empty list is not the gateway's doing. */
    hasOptionsHiddenByScope?: boolean;
}

export interface PaymentMethodsModalEmits {
    (e: 'close'): void;
    /** A method was stored, made the default or deleted: the methods shown elsewhere are stale. */
    (e: 'changed'): void;
    /**
     * A method was stored, whichever step it was stored from: what that means is the host's to
     * settle wherever it happened, and only whether this modal closes on it is the step's business.
     */
    (e: 'stored'): void;
    (e: 'payment-failed', error: unknown): void;
}
