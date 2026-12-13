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
    // Active ones, unless the portal_url's scope lets a list select only others.
    const statuses = usePortalScopes().subscriptionListStatuses(['ACTIVE']);

    const service = async (page: number) =>
        subscriptionsService.getActiveSubscriptions({
            customerId,
            pagination: { page, pageSize },
            statuses: statuses ?? undefined,
        });

    return useIncrementalLoading<PricingPlanSubscriptionExpanded>({
        service,
        isAllowed: statuses !== null,
    });
}
