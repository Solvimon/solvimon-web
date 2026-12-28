import { computed, watch, type Ref } from 'vue';
import type { Pricing, PricingExtended } from '@solvimon/solvimon-types';

/**
 * The one pricing a group that takes a single choice contributes to the order, within the flat list
 * of ids the whole plan shares.
 *
 * An editor is reused across plan changes, so what the group offers now is not everything it has to
 * answer for: a pricing it has stopped offering is still the customer's choice in this group, and
 * making way for a new one has to drop that too, or the order carries both.
 */
export function useGroupSelection(
    pricings: Ref<PricingExtended[]>,
    enabledPricingIds: Ref<Pricing['id'][]>,
) {
    const offeredIds = new Set<Pricing['id']>();
    watch(pricings, (value) => value.forEach(({ id }) => offeredIds.add(id)), { immediate: true });

    const selectedId = computed<Pricing['id'] | undefined>(() =>
        enabledPricingIds.value.find((id) => pricings.value.some((pricing) => pricing.id === id)),
    );

    const select = (pricingId?: Pricing['id']) => {
        const otherGroups = enabledPricingIds.value.filter((id) => !offeredIds.has(id));
        enabledPricingIds.value = pricingId ? [...otherGroups, pricingId] : otherGroups;
    };

    return { selectedId, select };
}
