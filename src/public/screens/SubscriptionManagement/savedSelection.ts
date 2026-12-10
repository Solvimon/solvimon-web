/**
 * What the customer had chosen on the manage-subscription screen before a payment gateway took
 * them away. Adding a method can redirect, and a redirect is a full page navigation, so the screen
 * remounts with everything back on what the subscription says. The choice is kept in
 * `sessionStorage` for the length of that trip and taken back once on the way in.
 */

import { createRedirectState } from '@/utils/redirectState';

export interface SubscriptionSelection {
    /** The plan the customer had picked, which may be the one they are already on. */
    pricingPlanId?: string;
    /** Every pricing the form had enabled, including those of groups it is not changing. */
    enabledPricingIds: string[];
}

/**
 * Only the shape is settled here. Whether the plan is still in the group and the pricings still in
 * the plan is the screen's to check, against data it has not loaded yet when this is read.
 */
const toSelection = (value: unknown): SubscriptionSelection | undefined => {
    if (typeof value !== 'object' || value === null) return undefined;

    const enabledPricingIds: unknown = Reflect.get(value, 'enabledPricingIds');
    const pricingPlanId: unknown = Reflect.get(value, 'pricingPlanId');

    if (!Array.isArray(enabledPricingIds)) return undefined;
    if (!enabledPricingIds.every((id) => typeof id === 'string')) return undefined;
    if (pricingPlanId !== undefined && typeof pricingPlanId !== 'string') return undefined;

    return { pricingPlanId, enabledPricingIds };
};

export const selectionAcrossRedirect = (subscriptionId: string) =>
    createRedirectState<SubscriptionSelection>({
        keyPrefix: 'solvimon_subscription_management_redirect_selection:',
        id: subscriptionId,
        parse: toSelection,
    });
