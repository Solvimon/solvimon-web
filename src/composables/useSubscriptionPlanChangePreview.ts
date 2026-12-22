import type { Invoice, PricingPlan, PricingPlanSubscription } from '@solvimon/solvimon-types';
import type { Ref } from 'vue';
import { createInvoicesService } from '@/services/invoices';
import { useLatestInvoicePreview } from '@/composables/useLatestInvoicePreview';

/**
 * The invoice a move to another plan would raise, settling the plan being left. Only the newest
 * request may write the result, so a slow one cannot overwrite a later choice.
 */
export function useSubscriptionPlanChangePreview(): {
    invoice: Ref<Invoice | undefined>;
    isPending: Ref<boolean>;
    error: Ref<unknown>;
    load: (args: {
        subscriptionId: PricingPlanSubscription['id'];
        pricingPlanId: PricingPlan['id'];
    }) => Promise<void>;
    /** Drops the preview, and any request still out, once there is no move to price. */
    reset: () => void;
} {
    const { getChangePlanInvoicePreview } = createInvoicesService();

    return useLatestInvoicePreview({
        preview: 'PLAN_CHANGE',
        // The previous plan's price must not stand in for this one while it loads.
        clearWhileLoading: true,
        request: ({
            subscriptionId,
            pricingPlanId,
        }: {
            subscriptionId: PricingPlanSubscription['id'];
            pricingPlanId: PricingPlan['id'];
        }) => getChangePlanInvoicePreview({ id: subscriptionId, pricingPlanId }),
    });
}
