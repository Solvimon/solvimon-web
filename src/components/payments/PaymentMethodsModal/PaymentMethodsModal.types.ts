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
     * going on to the list.
     * @default 'LIST'
     */
    start?: PaymentMethodsModalStep;
    /**
     * Asked, when a method is stored, whether that closes a modal opened on adding one. The screen
     * answers no for the method that confirms a gateway return: closing the moment the
     * confirmation lands would flash past the customer, leaving them without an answer either way.
     * @default closes
     */
    closesOnSuccess?: () => boolean;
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
