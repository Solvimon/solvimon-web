import type {
    Address,
    Amount,
    Invoice,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';
import type { ExpressPaymentMethodProps } from '@/components/payments/ExpressPaymentMethod/ExpressPaymentMethod.types';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import type { PaymentAuthorizationContext } from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.types';

export interface ExpressPaymentMethodsProps {
    amount: Amount;
    countryCode: string;
    locale: string;
    /**
     * Express payment methods. The `undefined` value will show a loading state.
     * The `null` value will show an empty state.
     */
    paymentMethodsOptionsResponse: PaymentMethodOptionsResponse | undefined;
    billingInformation: ExpressPaymentMethodProps['billingInformation'];
    onBillingInformationChange: (state: Partial<CheckoutFormState>) => Promise<{
        trialInvoicePreview: Invoice;
        invoicePreview: Invoice;
    }>;
    context?: PaymentAuthorizationContext;
    validateOnSubmit?: () => Promise<boolean>;
}

export interface ExpressPaymentMethodsEmits {
    (e: 'update-billing-information', billingInformation: Partial<Address>): void;
    /** The wallet payment is going through; see the note on the same event one level down. */
    (e: 'submitting'): void;
    (e: 'payment-success'): void;
    (e: 'payment-failed', error: Error): void;
}
