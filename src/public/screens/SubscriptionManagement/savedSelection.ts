import { createRedirectState } from '@/utils/redirectState';

/**
 * What the customer had chosen on the manage-subscription screen before a payment gateway took
 * them away. Adding a method can redirect, and a redirect is a full page navigation, so the screen
 * remounts with everything back on what the subscription says.
 */
export interface SubscriptionSelection {
    /** The plan the customer had picked, which may be the one they are already on. */
    pricingPlanId?: string;
    /** Every pricing the form had enabled, including those of groups it is not changing. */
    enabledPricingIds: string[];
}

const isSubscriptionSelection = (value: unknown): value is SubscriptionSelection => {
    if (typeof value !== 'object' || value === null) return false;

    const { enabledPricingIds, pricingPlanId }: Record<string, unknown> = { ...value };

    return (
        Array.isArray(enabledPricingIds) &&
        enabledPricingIds.every((id) => typeof id === 'string') &&
        (typeof pricingPlanId === 'string' || pricingPlanId === undefined)
    );
};

/**
 * The choice kept for the trip to the gateway. What it names is checked against what the
 * subscription offers by the caller — this only says the shape is sound, not that a plan or a
 * pricing it names still exists.
 */
export const selectionAcrossRedirect = (subscriptionId: string) =>
    createRedirectState<SubscriptionSelection>({
        keyPrefix: 'solvimon_subscription_management_redirect_selection:',
        id: subscriptionId,
        isValid: isSubscriptionSelection,
    });
