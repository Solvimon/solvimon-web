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
     * going on to the list — unless `onMethodStored` answers that it does not.
     * @default 'LIST'
     */
    start?: PaymentMethodsModalStep;
    /**
     * Told of each method stored here, and answers whether that one closes a modal opened on
     * adding one. A host confirming what the customer authorised at a gateway answers no for the
     * method that confirms it: closing the moment the confirmation lands would flash past them,
     * leaving them without an answer either way.
     *
     * Called once for every stored method, whichever step it was stored from, because what a
     * stored method means is the host's to settle wherever it happened — only whether this modal
     * closes on it is the step's business. An answer may therefore be spent by being given, so it
     * is asked for per method rather than kept. The `changed` emit is the wider one: it also fires
     * for a method deleted or made the default.
     * @default () => true
     */
    onMethodStored?: () => boolean;
    customer?: Customer;
    paymentMethods: PaymentMethod[];
    /** The host is reloading the methods, so the list waits rather than claiming there are none. */
    isPaymentMethodsPending?: boolean;
    /** Options the host already looked up; without them the modal looks them up when it opens. */
    paymentMethodOptions?: PaymentMethodOptionsResponse;
}

export interface PaymentMethodsModalEmits {
    (e: 'close'): void;
    /** A method was stored, made the default or deleted: the methods shown elsewhere are stale. */
    (e: 'changed'): void;
    (e: 'payment-failed', error: unknown): void;
}
