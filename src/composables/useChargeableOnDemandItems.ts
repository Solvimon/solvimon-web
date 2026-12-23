import { computed, watch, type Ref } from 'vue';
import type { PricingPlanSubscriptionExpanded } from '@solvimon/solvimon-types';
import { createPricingPlanSchedulesService } from '@/services/pricingPlanSchedules';
import { usePortalScope } from '@/composables/usePortalScope';
import { useService } from '@/composables/useService';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import { getActiveDefaultScheduleInfo } from '@/utils/pricingPlanSchedule';
import { getChargeableOnDemandItems } from '@/utils/chargeOnDemand';

export function useChargeableOnDemandItems({
    subscription,
}: {
    subscription: Ref<PricingPlanSubscriptionExpanded | undefined>;
}) {
    const { getOnDemandPricingItems } = createPricingPlanSchedulesService();
    const logger = useLogger();

    const isGranted = usePortalScope().isGranted({
        action: 'pricing_plan_schedule.view_on_demand_pricing_items',
    });
    const { data, execute } = useService({ service: getOnDemandPricingItems });

    const scheduleInfo = computed(() =>
        subscription.value?.variant === 'DEFAULT'
            ? getActiveDefaultScheduleInfo(subscription.value.pricing_plan_schedule_infos)
            : undefined,
    );

    const scheduleId = computed(() => scheduleInfo.value?.id);

    watch(
        scheduleId,
        (id) => {
            if (!id || !isGranted) return;

            execute({ scheduleId: id }).catch((failure: unknown) =>
                logger.error(
                    'ON_DEMAND_ITEMS_LOAD_FAILED',
                    'Failed to load the on-demand items of the subscription',
                    { scheduleId: id },
                    failure,
                ),
            );
        },
        { immediate: true },
    );

    const response = computed(() =>
        scheduleId.value && data.value?.pricing_plan_schedule_id === scheduleId.value
            ? data.value
            : undefined,
    );

    const items = computed(() =>
        response.value
            ? getChargeableOnDemandItems(response.value, {
                  pricingPlanVersions: subscription.value?.pricing_plan_schedule_infos.map(
                      (info) => info.pricing_plan_version,
                  ),
              })
            : [],
    );

    return { items, scheduleId, response };
}
