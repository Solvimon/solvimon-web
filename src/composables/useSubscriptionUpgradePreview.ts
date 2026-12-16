import type {
    Invoice,
    Pricing,
    PricingPlanScheduleInfoExpanded,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import type { Ref } from 'vue';
import { createInvoicesService } from '@/services/invoices';
import { getScheduleCustomizations } from '@/utils/pricingPlanSchedule';
import { useLatestInvoicePreview } from '@/composables/useLatestInvoicePreview';

/**
 * What the customer would be invoiced if the subscription's enabled pricings were changed to the
 * ones given. Nothing is created — the preview endpoint only calculates.
 *
 * The caller names the schedule being billed now: a subscription that has changed before also
 * carries the ended schedules, and pricing the change on one of those is pricing the wrong thing.
 *
 * Only the newest request may write the result, so a slow one cannot overwrite a later choice.
 */
export function useSubscriptionUpgradePreview(): {
    invoice: Ref<Invoice | undefined>;
    isPending: Ref<boolean>;
    error: Ref<unknown>;
    load: (args: {
        subscription: PricingPlanSubscriptionExpanded;
        scheduleInfo: PricingPlanScheduleInfoExpanded | undefined;
        enabledPricingIds: Pricing['id'][];
    }) => Promise<void>;
} {
    const { getInvoicePreview } = createInvoicesService();

    const {
        invoice,
        isPending,
        error,
        load: run,
        reset,
    } = useLatestInvoicePreview({
        preview: 'SUBSCRIPTION_UPGRADE',
        request: ({
            subscription,
            customizations,
        }: {
            subscription: PricingPlanSubscriptionExpanded;
            customizations: NonNullable<ReturnType<typeof getScheduleCustomizations>>;
        }) =>
            getInvoicePreview({
                // The subscription is running already, so it is priced as itself rather than as the
                // template for a new one — and the customer it is invoiced to is known.
                forExistingSubscription: true,
                pricingPlanSubscriptionId: subscription.id,
                customizations,
            }).then((response) => response.invoice),
    });

    const load = async ({
        subscription,
        scheduleInfo,
        enabledPricingIds,
    }: {
        subscription: PricingPlanSubscriptionExpanded;
        scheduleInfo: PricingPlanScheduleInfoExpanded | undefined;
        enabledPricingIds: Pricing['id'][];
    }) => {
        const customizations = getScheduleCustomizations({
            enabledPricings: enabledPricingIds.map((pricingId) => ({ pricing_id: pricingId })),
            pricingPlanScheduleInfos: scheduleInfo ? [scheduleInfo] : [],
        });

        // No DEFAULT schedule means there is nothing to bill the change on.
        if (!customizations) {
            reset();
            return;
        }

        await run({ subscription, customizations });
    };

    return { invoice, isPending, error, load };
}
