import type { CoreConfiguration } from '@adyen/adyen-web';
import type {
    Address,
    Amount,
    BillingPeriod,
    PaymentMethodOptionResponseEntry,
} from '@solvimon/solvimon-types';

export interface ExpressPaymentMethodProps {
    amount: Amount;
    countryCode: string;
    locale: CoreConfiguration['locale'];
    isVisible: boolean;
    paymentMethodOptionsResponse: PaymentMethodOptionResponseEntry;
    billingInformation: {
        /**
         * The name of the subscription
         * Example: 'UD Pro subscription'
         */
        description: string;
        /**
         * The billing agreement
         * Example: 'Free for 3 days, then €22.99/month until canceled.'
         */
        agreement: string;
        /**
         * The management URL
         * Example: 'https://example.com/account/billing'
         */
        managementURL: string;
        /**
         * The trial period
         */
        trial?: {
            /**
             * The label of the trial period
             * Example: '3-day free trial'
             */
            label: string;
            /**
             * The amount of the trial period
             */
            amount: Amount;
            /**
             * The start date of the trial period
             */
            startDate?: Date;
            /**
             * The end date of the trial period
             */
            endDate?: Date;
        };
        /** The regular period. Absent where nothing renews, which must not be mandated as one. */
        regular?: {
            /**
             * The label of the regular period
             * Example: 'UD Pro monthly'
             */
            label: string;
            /**
             * The amount of the regular period
             */
            amount: Amount;
            /**
             * The start date of the regular period
             */
            startDate?: Date;
            /**
             * The interval of the regular period
             */
            interval?: BillingPeriod;
        };
    };
}

export interface ExpressBillingInformation extends Partial<Address> {
    email?: string;
}

export interface ExpressPaymentMethodEmits {
    (e: 'ready'): void;
    (e: 'unavailable'): void;
    /**
     * Emitted once the wallet payment is going through — the sheet is authorised and the checkout
     * is valid — so the screen holds everything else that could pay off until it is over. Every
     * outcome from here reports back, so it is only emitted where one is certain to follow.
     */
    (e: 'submitting'): void;
    (e: 'update-billing-information', billingInformation: ExpressBillingInformation): void;
    (e: 'payment-success'): void;
    (e: 'payment-failed', error: Error): void;
}
