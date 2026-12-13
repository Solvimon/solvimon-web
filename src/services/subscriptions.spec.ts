import type { PricingPlanSubscription } from '@solvimon/solvimon-types';
import { createSubscriptionsService } from './subscriptions';

const { mockRequest } = vi.hoisted(() => ({ mockRequest: vi.fn() }));

vi.mock('./requests', () => ({
    createRequestService: () => mockRequest,
}));

vi.mock('@/components/providers/ConfigProvider/composables/useConfig', () => ({
    useConfig: () => ({ apiUrls: { config: 'https://api.test' } }),
}));

const subscription = { id: 'ppsu_1' } as PricingPlanSubscription;

describe('subscriptions service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRequest.mockResolvedValue(subscription);
    });

    describe('getSubscription', () => {
        it('reads the subscription by id without expanding it by default', async () => {
            const { getSubscription } = createSubscriptionsService();
            const response = await getSubscription({ id: 'ppsu_1' });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.view',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1',
                query: {},
            });
            expect(response).toBe(subscription);
        });

        it('expands everything when asked for the expanded subscription', async () => {
            const { getSubscription } = createSubscriptionsService();
            await getSubscription({ id: 'ppsu_1', expanded: true });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.view',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1',
                query: { expand: ['ALL'] },
            });
        });
    });

    describe('getSubscriptionsOfEveryStatus', () => {
        it('asks for a page of the customer subscriptions, whatever their status or type', async () => {
            const { getSubscriptionsOfEveryStatus } = createSubscriptionsService();
            await getSubscriptionsOfEveryStatus({ customerId: 'cust_1', page: 2, pageSize: 50 });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.view_list',
                url: 'https://api.test/portal/pricing-plan-subscriptions',
                query: { customer_id: 'cust_1', page: '2', limit: 50 },
                isCollection: true,
            });
        });
    });

    describe('getActiveSubscriptions', () => {
        it('asks for the active billing subscriptions of the customer, expanded, from the first page', async () => {
            const collection = { data: [subscription], links: { current: 'current' } };
            mockRequest.mockResolvedValue(collection);

            const { getActiveSubscriptions } = createSubscriptionsService();
            const response = await getActiveSubscriptions({ customerId: 'cust_1' });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.view_list',
                url: 'https://api.test/portal/pricing-plan-subscriptions',
                query: {
                    customer_id: 'cust_1',
                    statuses: ['ACTIVE'],
                    type: 'BILLING',
                    expand: ['ALL'],
                    page: '1',
                },
                isCollection: true,
            });
            expect(response).toBe(collection);
        });

        it('sends the page, page size and ordering it is given', async () => {
            const { getActiveSubscriptions } = createSubscriptionsService();
            await getActiveSubscriptions({
                customerId: 'cust_1',
                pagination: {
                    page: 3,
                    pageSize: 10,
                    orderBy: 'created_at',
                    orderDirection: 'desc',
                },
            });

            expect(mockRequest.mock.calls[0][0].query).toEqual({
                customer_id: 'cust_1',
                statuses: ['ACTIVE'],
                type: 'BILLING',
                expand: ['ALL'],
                page: '3',
                limit: 10,
                order_by: 'created_at',
                order_direction: 'desc',
            });
        });
    });

    describe('setSubscriptionCancellation', () => {
        it('cancels at the end of the billing period', async () => {
            const { setSubscriptionCancellation } = createSubscriptionsService();
            const response = await setSubscriptionCancellation({ id: 'ppsu_1', variant: 'CANCEL' });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.cancel',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/cancel',
                data: { type: 'NEXT_BILLING_PERIOD' },
                options: { method: 'POST' },
            });
            expect(response).toBe(subscription);
        });

        it('undoes a pending cancellation through the same action when renewing', async () => {
            const { setSubscriptionCancellation } = createSubscriptionsService();
            await setSubscriptionCancellation({ id: 'ppsu_1', variant: 'RENEW' });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.cancel',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/cancel',
                data: { type: 'UNDO' },
                options: { method: 'POST' },
            });
        });
    });

    describe('changeSubscriptionPlan', () => {
        it('posts the target plan alone, leaving the timing to the group', async () => {
            const { changeSubscriptionPlan } = createSubscriptionsService();
            await changeSubscriptionPlan({ id: 'ppsu_1', pricingPlanId: 'ppla_pro' });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.change_plan',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/change-plan',
                data: { pricing_plan_id: 'ppla_pro' },
                options: { method: 'POST' },
            });
        });
    });

    describe('getSubscriptionPricingPlanGroup', () => {
        it('asks the subscription for the group holding its plan, with the member plans expanded', async () => {
            const { getSubscriptionPricingPlanGroup } = createSubscriptionsService();
            await getSubscriptionPricingPlanGroup({ id: 'ppsu_1' });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.view_pricing_plan_group',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/pricing-plan-group',
                query: { expand: ['ALL'] },
                options: { expectedStatusCodes: [404] },
            });
        });
    });

    describe('setSubscriptionPaymentMethod', () => {
        it('links the stored method to the subscription', async () => {
            const { setSubscriptionPaymentMethod } = createSubscriptionsService();
            await setSubscriptionPaymentMethod({ id: 'ppsu_1', paymentMethodId: 'pmet_new' });

            expect(mockRequest).toHaveBeenCalledWith({
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/update-payment-method',
                data: { payment_method_id: 'pmet_new' },
                options: { method: 'POST' },
            });
        });
    });

    describe('setSubscriptionPaymentAcceptors', () => {
        it('replaces the payment acceptor ids of the subscription', async () => {
            const { setSubscriptionPaymentAcceptors } = createSubscriptionsService();
            await setSubscriptionPaymentAcceptors({ id: 'ppsu_1', paymentAcceptorIds: ['paya_1'] });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.set_payment_acceptors',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/set-payment-acceptors',
                data: { payment_acceptor_ids: ['paya_1'] },
                options: { method: 'POST' },
            });
        });

        it('sends null to unlink them all', async () => {
            const { setSubscriptionPaymentAcceptors } = createSubscriptionsService();
            await setSubscriptionPaymentAcceptors({ id: 'ppsu_1', paymentAcceptorIds: null });

            expect(mockRequest).toHaveBeenCalledWith({
                operation: 'pricing_plan_subscription.set_payment_acceptors',
                url: 'https://api.test/portal/pricing-plan-subscriptions/ppsu_1/set-payment-acceptors',
                data: { payment_acceptor_ids: null },
                options: { method: 'POST' },
            });
        });
    });
});
