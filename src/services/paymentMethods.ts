import type {
    ApiSuccessCollectionResponse,
    AuthorizePaymentActionRequiredResponse,
    AuthorizePaymentFailureResponse,
    AuthorizePaymentResponse,
    AuthorizePaymentSuccessResponse,
    PaymentMethod,
    PaymentMethodOptionsResponse,
    PaymentMethodTokenizeAdyenPayload,
    PaymentMethodTokenizePayload,
    PaymentMethodTokenizeStripePayload,
} from '@solvimon/solvimon-types';
import { withPagination } from '@solvimon/solvimon-ui';
import { createRequestService } from './requests';
import { buildUrl } from './requests.lib';
import type {
    ArchivePaymentMethodPayload,
    GetPaymentMethodOptionsByCustomerIdPayload,
    GetPaymentMethodOptionsByPortalUrlIdPayload,
    GetPaymentMethodOptionsBySubscriptionIdPayload,
    GetPaymentMethodOptionsPayload,
    GetPaymentMethodsPayload,
    SetDefaultPaymentMethodPayload,
} from './paymentMethods.types';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';

export function createPaymentMethodsService() {
    const request = createRequestService();
    const config = useConfig();
    const BASE_PATH = ['portal', 'payment-methods'];

    async function setDefaultPaymentMethod({
        paymentMethodId,
    }: SetDefaultPaymentMethodPayload): Promise<PaymentMethod> {
        return request<PaymentMethod>({
            operation: 'payment_method.edit',
            url: buildUrl(config.apiUrls.config, ...BASE_PATH, paymentMethodId),
            options: { method: 'PATCH' },
            data: { is_default: true },
        });
    }

    /**
     * Deleting a payment method archives it: the API has no DELETE, and the record has to survive
     * for the invoices already paid with it.
     */
    async function archivePaymentMethod({
        paymentMethodId,
    }: ArchivePaymentMethodPayload): Promise<PaymentMethod> {
        return request<PaymentMethod>({
            operation: 'payment_method.edit',
            url: buildUrl(config.apiUrls.config, ...BASE_PATH, paymentMethodId),
            options: { method: 'PATCH' },
            data: { status: 'ARCHIVED' },
        });
    }

    async function getPaymentMethods({
        customerId,
        pagination,
        query,
    }: GetPaymentMethodsPayload): Promise<ApiSuccessCollectionResponse<PaymentMethod>> {
        const queryParams = withPagination(
            { customer_id: customerId, ...(query ?? {}) },
            pagination,
        );

        const response = await request<PaymentMethod>({
            operation: 'payment_method.view_list',
            url: buildUrl(config.apiUrls.config, ...BASE_PATH),
            query: queryParams,
            isCollection: true,
        });

        // Archived methods are deleted as far as the customer is concerned. The endpoint takes no
        // status filter, so they are dropped here — the one place every read goes through.
        return {
            ...response,
            data: (response.data ?? []).filter(({ status }) => status !== 'ARCHIVED'),
        };
    }

    /**
     * Fetch payment method options for a resource.
     */
    function getPaymentMethodOptions(
        params: GetPaymentMethodOptionsByCustomerIdPayload,
    ): Promise<PaymentMethodOptionsResponse>;
    function getPaymentMethodOptions(
        params: GetPaymentMethodOptionsBySubscriptionIdPayload,
    ): Promise<PaymentMethodOptionsResponse>;
    function getPaymentMethodOptions(
        params: GetPaymentMethodOptionsByPortalUrlIdPayload,
    ): Promise<PaymentMethodOptionsResponse>;
    function getPaymentMethodOptions({
        customerId,
        country,
        subscriptionId,
        invoiceId,
        amount,
        portalUrlId,
    }: GetPaymentMethodOptionsPayload): Promise<PaymentMethodOptionsResponse> {
        return request<PaymentMethodOptionsResponse>({
            operation: 'payment.view_method_options',
            url: buildUrl(config.apiUrls.config, 'portal', 'payment-method-options'),
            options: { method: 'POST' },
            data: portalUrlId
                ? { portal_url_id: portalUrlId, shopper_interaction: 'ECOMMERCE' }
                : {
                      ...(customerId && { customer_id: customerId }),
                      ...(country && { country }),
                      ...(subscriptionId && { pricing_plan_subscription_id: subscriptionId }),
                      ...(invoiceId && { invoice_id: invoiceId }),
                      amount,
                  },
        });
    }

    /**
     * Tokenize the payment method.
     */
    function tokenizePaymentMethod(
        data: PaymentMethodTokenizeAdyenPayload,
    ): Promise<
        | AuthorizePaymentSuccessResponse
        | AuthorizePaymentFailureResponse
        | AuthorizePaymentActionRequiredResponse
    >;
    function tokenizePaymentMethod(
        data: PaymentMethodTokenizeStripePayload,
    ): Promise<
        | AuthorizePaymentSuccessResponse
        | AuthorizePaymentFailureResponse
        | AuthorizePaymentActionRequiredResponse
    >;
    function tokenizePaymentMethod(
        data: PaymentMethodTokenizePayload,
    ): Promise<AuthorizePaymentResponse> {
        return request<AuthorizePaymentActionRequiredResponse>({
            operation: 'payment_method.tokenize',
            url: buildUrl(config.apiUrls.config, 'portal', 'payment-methods', 'tokenize'),
            options: { method: 'POST' },
            data,
        });
    }

    return {
        archivePaymentMethod,
        getPaymentMethods,
        getPaymentMethodOptions,
        tokenizePaymentMethod,
        setDefaultPaymentMethod,
    };
}
