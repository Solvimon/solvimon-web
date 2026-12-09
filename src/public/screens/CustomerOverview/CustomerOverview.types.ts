import type { CustomerPaymentMethodsConfiguration } from '@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.types';
import type { InvoicesListConfiguration } from '@/public/components/InvoicesList/InvoicesList.types';
import type { PaymentAcceptorsConfiguration } from '@/public/types/paymentAcceptors';

/**
 * What the invoices block of the overview takes. Only the actions: the overview decides how many
 * invoices it shows beside everything else, so the standalone element's `pagination` is not its to
 * set, and an option that quietly did nothing would be worse than not offering it.
 */
export type CustomerOverviewInvoicesConfiguration = Pick<
    InvoicesListConfiguration,
    'showPayButton' | 'showViewButton'
>;

export interface CustomerOverviewConfiguration {
    /** The payment methods block, configured as the `customer-payment-methods` element is. */
    paymentMethods?: CustomerPaymentMethodsConfiguration;
    /**
     * The invoices block. Its Pay and View actions are hidden the same way the standalone
     * `invoices-list` element hides them, for a host with nowhere to send either.
     */
    invoices?: CustomerOverviewInvoicesConfiguration;
    /** Options for the self-billing block. Set to false to hide it and skip its requests. */
    paymentAcceptors?: false | PaymentAcceptorsConfiguration;
}

export interface CustomerOverviewProps {
    configuration?: CustomerOverviewConfiguration;
}
