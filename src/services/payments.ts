import type {
    Amount,
    AuthorizePaymentPayload,
    Customer,
    Invoice,
    Payment,
    PaymentAcceptor,
    PaymentMethod,
    PaymentDetailsResponse,
    AuthorizePaymentResponse,
} from '@solvimon/solvimon-types';
import { createRequestService } from './requests';
import { buildUrl } from './requests.lib';
import { isInvoiceNoLongerPayable } from '@/utils/paymentOutcome';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';
import type { PaymentAuthorizationContext } from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.types';

const BASE_PATH = ['portal', 'payments'];

type AuthorizePaymentRequestPayload = Omit<AuthorizePaymentPayload, 'context'> & {
    context?: PaymentAuthorizationContext;
};

export interface ChargeStoredPaymentMethodPayload {
    paymentAcceptorId: PaymentAcceptor['id'];
    customerId: Customer['id'];
    paymentMethodId: PaymentMethod['id'];
    invoiceId: Invoice['id'];
    amount: Amount;
}

export const createPaymentsService = () => {
    const request = createRequestService();
    const config = useConfig();

    /**
     * Get all payments.
     */
    function getPayments(invoiceId: string) {
        return request<Payment>({
            operation: 'payment.view_list',
            url: buildUrl(config.apiUrls.transaction, ...BASE_PATH),
            query: { invoice_id: invoiceId },
            isCollection: true,
        });
    }

    /**
     * Get the payment details.
     */
    function getPaymentDetails({
        paymentAcceptorId,
        paymentGatewayVariant,
        adyen,
    }: {
        paymentAcceptorId: PaymentAcceptor['id'];
        paymentGatewayVariant: 'ADYEN';
        adyen: {
            details?: Record<string, unknown>;
            redirect_result?: string | undefined;
            threeds_result?: string | undefined;
            payment_data?: string | undefined;
        };
    }) {
        return request<PaymentDetailsResponse>({
            operation: 'payment.verify_details',
            url: buildUrl(config.apiUrls.transaction, ...BASE_PATH, 'verify-details'),
            options: {
                method: 'POST',
            },
            data: {
                payment_acceptor_id: paymentAcceptorId,
                payment_gateway_variant: paymentGatewayVariant,
                adyen,
            },
        });
    }

    /**
     * Authorize a payment. An invoice that can no longer be paid is turned down before any gateway
     * is asked, which the caller reports as the invoice's state, so the request is only a warning.
     */
    function authorizePayment(data: AuthorizePaymentRequestPayload) {
        const { amount: _amount, ...withoutAmount } = data;
        return request<AuthorizePaymentResponse>({
            operation: 'payment.authorize',
            url: buildUrl(config.apiUrls.transaction, ...BASE_PATH, 'authorize'),
            options: {
                method: 'POST',
                isExpectedError: isInvoiceNoLongerPayable,
            },
            // A checkout session charges its own previewed total and refuses an amount sent along.
            data: data.context?.type === 'CHECKOUT_SESSION' ? withoutAmount : data,
        });
    }

    /**
     * The API charges the stored method itself, without the customer at a gateway form, so it takes
     * no gateway payload and refuses a return URL. A charge the gateway declines answers 400 or 422;
     * the caller reports that as the failed payment, so the request is only a warning.
     */
    function chargeStoredPaymentMethod({
        paymentAcceptorId,
        customerId,
        paymentMethodId,
        invoiceId,
        amount,
    }: ChargeStoredPaymentMethodPayload) {
        return request<AuthorizePaymentResponse>({
            operation: 'payment.authorize',
            url: buildUrl(config.apiUrls.transaction, ...BASE_PATH, 'authorize'),
            options: { method: 'POST', expectedStatusCodes: [400, 422] },
            data: {
                payment_acceptor_id: paymentAcceptorId,
                customer_id: customerId,
                payment_method_id: paymentMethodId,
                amount,
                context: {
                    type: 'INVOICE',
                    related_resource_ids: [{ type: 'INVOICE', id: invoiceId }],
                },
            },
        });
    }

    return {
        getPayments,
        getPaymentDetails,
        authorizePayment,
        chargeStoredPaymentMethod,
    };
};
