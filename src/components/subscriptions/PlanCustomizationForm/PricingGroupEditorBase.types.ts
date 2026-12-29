import type { BillingPeriod, Currency, Pricing, PricingExtended } from '@solvimon/solvimon-types';

export interface PricingGroupEditorBaseProps {
    modelValue: Pricing['id'][];
    pricings: PricingExtended[];
    billingPeriod: BillingPeriod;
    currency?: Currency['currencyCode'];
    groupName: string;
    /**
     * Every pricing the plan offers now, across all its groups. A group makes way for a new choice
     * by clearing the pricings it has offered; one of those that has since moved to another group
     * is left alone, because that group answers for it now. Omit where the plan shows one group.
     */
    planPricingIds?: Pricing['id'][];
}
