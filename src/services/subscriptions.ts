import type {
    ApiSuccessCollectionResponse,
    PaymentAcceptor,
    PaymentMethod,
    PricingPlan,
    PricingPlanSchedule,
    PricingPlanSubscription,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import { withExpand, withPagination, type WithPagination } from '@solvimon/solvimon-ui';
import { createRequestService } from './requests';
import { buildUrl } from './requests.lib';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';
import { EXPAND_ALL } from '@/constants';
import type { PricingPlanGroup } from '@/types/pricingPlanGroup';

const ENDPOINT = ['portal', 'pricing-plan-subscriptions'];

export const SUBSCRIPTION_CANCELLATION_TYPES = {
    CANCEL: 'NEXT_BILLING_PERIOD',
    RENEW: 'UNDO',
} as const;

/** Which of the two the customer asked for. */
export type SubscriptionCancellationVariant = keyof typeof SUBSCRIPTION_CANCELLATION_TYPES;

interface SubscriptionsService {
    getSubscription(params: {
        id: PricingPlanSubscription['id'];
        expanded?: false;
    }): Promise<PricingPlanSubscription>;
    getSubscription(params: {
        id: PricingPlanSubscription['id'];
        expanded: true;
    }): Promise<PricingPlanSubscriptionExpanded>;
    getActiveSubscriptions(args: {
        customerId: string;
        pagination?: WithPagination<string>;
    }): Promise<ApiSuccessCollectionResponse<PricingPlanSubscriptionExpanded>>;
    getSubscriptionsOfEveryStatus(args: {
        customerId: string;
        page: number;
        pageSize: number;
        /** Under a status allowlist, the API refuses a list that selects any other status. */
        statuses?: readonly PricingPlanSubscription['status'][];
    }): Promise<ApiSuccessCollectionResponse<PricingPlanSubscription>>;
    setSubscriptionCancellation(params: {
        id: PricingPlanSubscription['id'];
        variant: SubscriptionCancellationVariant;
    }): Promise<PricingPlanSubscription>;
    changeSubscriptionPlan(params: ChangeSubscriptionPlanPayload): Promise<PricingPlanSchedule>;
    setSubscriptionPaymentMethod(params: {
        id: PricingPlanSubscription['id'];
        paymentMethodId: PaymentMethod['id'];
    }): Promise<PricingPlanSubscription>;
    getSubscriptionPricingPlanGroup(params: {
        id: PricingPlanSubscription['id'];
    }): Promise<PricingPlanGroup>;
    setSubscriptionPaymentAcceptors(params: {
        id: PricingPlanSubscription['id'];
        paymentAcceptorIds: PaymentAcceptor['id'][] | null;
    }): Promise<PricingPlanSubscription>;
}

export interface ChangeSubscriptionPlanPayload {
    id: PricingPlanSubscription['id'];
    /** Another plan in the group of the subscription's current plan. */
    pricingPlanId: PricingPlan['id'];
}

export function createSubscriptionsService(): SubscriptionsService {
    const config = useConfig();
    const request = createRequestService();

    /**
     * Get a subscription by id.
     */
    function getSubscription(params: {
        id: PricingPlanSubscription['id'];
        expanded?: false;
    }): Promise<PricingPlanSubscription>;
    function getSubscription(params: {
        id: PricingPlanSubscription['id'];
        expanded: true;
    }): Promise<PricingPlanSubscriptionExpanded>;
    async function getSubscription({
        id,
        expanded = false,
    }: {
        id: PricingPlanSubscription['id'];
        expanded?: boolean;
    }): Promise<PricingPlanSubscription | PricingPlanSubscriptionExpanded> {
        return request<PricingPlanSubscription>({
            operation: 'pricing_plan_subscription.view',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT, id),
            query: withExpand({ expandParams: EXPAND_ALL, expand: expanded }),
        });
    }

    function getActiveSubscriptions({
        customerId,
        pagination,
    }: {
        customerId: string;
        pagination?: WithPagination<string>;
    }): Promise<ApiSuccessCollectionResponse<PricingPlanSubscriptionExpanded>> {
        const paginationParams: WithPagination<string> = pagination ?? {};
        const queryWithExpand = withExpand({
            initialParams: {
                customer_id: customerId,
                statuses: ['ACTIVE'],
                type: 'BILLING',
            },
            expandParams: EXPAND_ALL,
        });
        return request<PricingPlanSubscriptionExpanded>({
            operation: 'pricing_plan_subscription.view_list',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT),
            query: withPagination(queryWithExpand, paginationParams),
            isCollection: true,
        });
    }

    /** A page of the customer's subscriptions, whatever their status, without expansions. */
    function getSubscriptionsOfEveryStatus({
        customerId,
        page,
        pageSize,
        statuses,
    }: {
        customerId: string;
        page: number;
        pageSize: number;
        statuses?: readonly PricingPlanSubscription['status'][];
    }): Promise<ApiSuccessCollectionResponse<PricingPlanSubscription>> {
        return request<PricingPlanSubscription>({
            operation: 'pricing_plan_subscription.view_list',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT),
            query: withPagination(
                { customer_id: customerId, ...(statuses ? { statuses: [...statuses] } : {}) },
                { page, pageSize },
            ),
            isCollection: true,
        });
    }

    async function setSubscriptionCancellation({
        id,
        variant,
    }: {
        id: PricingPlanSubscription['id'];
        variant: SubscriptionCancellationVariant;
    }): Promise<PricingPlanSubscription> {
        return request<PricingPlanSubscription>({
            operation: 'pricing_plan_subscription.cancel',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT, id, 'cancel'),
            data: { type: SUBSCRIPTION_CANCELLATION_TYPES[variant] },
            options: { method: 'POST' },
        });
    }

    /**
     * The group holding the plan the subscription runs on. Asked of the subscription, since nothing
     * on a plan points back at its group; expanded, so each member carries its plan.
     */
    function getSubscriptionPricingPlanGroup({
        id,
    }: {
        id: PricingPlanSubscription['id'];
    }): Promise<PricingPlanGroup> {
        return request<PricingPlanGroup>({
            operation: 'pricing_plan_subscription.view_pricing_plan_group',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT, id, 'pricing-plan-group'),
            query: withExpand({ expandParams: EXPAND_ALL }),
            // A subscription on a plan that belongs to no group is the common case, not a failure.
            options: { expectedStatusCodes: [404] },
        });
    }

    /**
     * The group decides when the move takes effect, so no start date is sent: the API defaults it
     * to now for the immediate timings and rejects one for `NEXT_BILLING_PERIOD`.
     */
    function changeSubscriptionPlan({
        id,
        pricingPlanId,
    }: ChangeSubscriptionPlanPayload): Promise<PricingPlanSchedule> {
        return request<PricingPlanSchedule>({
            operation: 'pricing_plan_subscription.change_plan',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT, id, 'change-plan'),
            data: { pricing_plan_id: pricingPlanId },
            options: { method: 'POST' },
        });
    }

    /**
     * The linked method pays what the subscription is billed from then on, not just one change.
     * Names no `operation`: the portal API has no route for it yet, so no scope action either.
     */
    function setSubscriptionPaymentMethod({
        id,
        paymentMethodId,
    }: {
        id: PricingPlanSubscription['id'];
        paymentMethodId: PaymentMethod['id'];
    }): Promise<PricingPlanSubscription> {
        return request<PricingPlanSubscription>({
            url: buildUrl(config.apiUrls.config, ...ENDPOINT, id, 'update-payment-method'),
            data: { payment_method_id: paymentMethodId },
            options: { method: 'POST' },
        });
    }

    /**
     * POST /v1/portal/pricing-plan-subscriptions/{id}/set-payment-acceptors — the bank accounts a
     * self-billing subscription is paid into. The list replaces the current one; `null` unlinks them
     * all, after which every active acceptor of the customer applies. `[]` is not that: the API is to
     * treat it as choosing none.
     */
    function setSubscriptionPaymentAcceptors({
        id,
        paymentAcceptorIds,
    }: {
        id: PricingPlanSubscription['id'];
        paymentAcceptorIds: PaymentAcceptor['id'][] | null;
    }): Promise<PricingPlanSubscription> {
        return request<PricingPlanSubscription>({
            operation: 'pricing_plan_subscription.set_payment_acceptors',
            url: buildUrl(config.apiUrls.config, ...ENDPOINT, id, 'set-payment-acceptors'),
            data: { payment_acceptor_ids: paymentAcceptorIds },
            options: { method: 'POST' },
        });
    }

    return {
        setSubscriptionPaymentAcceptors,
        setSubscriptionPaymentMethod,
        getSubscription,
        getActiveSubscriptions,
        getSubscriptionsOfEveryStatus,
        setSubscriptionCancellation,
        changeSubscriptionPlan,
        getSubscriptionPricingPlanGroup,
    };
}
