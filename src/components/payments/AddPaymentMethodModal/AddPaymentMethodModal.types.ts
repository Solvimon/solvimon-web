import type { Customer, PricingPlanSubscription } from '@solvimon/solvimon-types';

export interface AddPaymentMethodModalProps {
    showModal: boolean;
    /** Who the method is stored for. The form needs their country, name and email. */
    customer?: Customer;
    /**
     * The subscription the method is for, when there is one. Narrows what is on offer to the ways
     * it can be paid, so the customer cannot store a method it would not accept.
     */
    subscription?: Pick<PricingPlanSubscription, 'id' | 'payment_acceptor_ids'>;
    subTitle?: string;
}

export interface AddPaymentMethodModalEmits {
    /** The host reloads its methods to pick the stored one up. */
    (e: 'stored'): void;
    /**
     * The gateway turned the method down, or the form could not put it through. A host confirming
     * what the customer authorised at a gateway has no confirmation coming after this, so what
     * they store next means an ordinary add rather than the answer to that return.
     */
    (e: 'payment-failed', error: unknown): void;
    (e: 'close'): void;
}
