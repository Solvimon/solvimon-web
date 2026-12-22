import type { Customer, PricingPlanSubscriptionExpanded } from '@solvimon/solvimon-types';
import { useIncrementalLoading } from '@/composables/useIncrementalLoading';
import { createSubscriptionsService } from '@/services/subscriptions';
import { usePortalScopes } from '@/composables/usePortalScopes';

export function useSubscriptionsList({
    customerId,
    batchSize: pageSize = 15,
}: {
    customerId: Customer['id'];
    batchSize?: number;
}) {
    const subscriptionsService = createSubscriptionsService();
    const isAllowed = usePortalScopes().isGranted({
        action: 'pricing_plan_subscription.view_list',
        statuses: ['ACTIVE'],
    });

    const service = async (page: number) =>
        subscriptionsService.getActiveSubscriptions({
            customerId,
            pagination: { page, pageSize },
        });

    return useIncrementalLoading<PricingPlanSubscriptionExpanded>({
        id: 'subscriptions',
        service,
        isAllowed,
    });
}
