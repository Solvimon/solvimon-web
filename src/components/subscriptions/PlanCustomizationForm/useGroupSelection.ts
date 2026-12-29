import { computed, watch, type Ref } from 'vue';
import type { Pricing, PricingExtended } from '@solvimon/solvimon-types';

/**
 * What one pricing group contributes to the order, within the flat list of ids the whole plan
 * shares: `selectedId` for a group that takes a single choice, `selectedIds` for one that takes
 * several.
 *
 * An editor is reused across plan changes, so what the group offers now is not everything it has to
 * answer for: a pricing it has stopped offering is still the customer's choice in this group, and
 * making way for a new one has to drop that too, or the order carries both.
 */
export function useGroupSelection(
    pricings: Ref<PricingExtended[]>,
    enabledPricingIds: Ref<Pricing['id'][]>,
    planPricingIds?: Ref<Pricing['id'][] | undefined>,
) {
    const offeredIds = new Set<Pricing['id']>();
    watch(pricings, (value) => value.forEach(({ id }) => offeredIds.add(id)), { immediate: true });

    const offers = (pricingId: Pricing['id']) =>
        pricings.value.some((pricing) => pricing.id === pricingId);

    /**
     * A pricing this group has offered and still answers for. One it has dropped that the plan now
     * offers elsewhere belongs to the group holding it, which clears it when its own choice moves.
     */
    const isOwn = (pricingId: Pricing['id']) =>
        offeredIds.has(pricingId) &&
        (offers(pricingId) || !planPricingIds?.value?.includes(pricingId));

    const selectedIds = computed<Pricing['id'][]>(() => enabledPricingIds.value.filter(offers));

    const selectedId = computed<Pricing['id'] | undefined>(() => selectedIds.value[0]);

    const selectMany = (pricingIds: Pricing['id'][]) => {
        const otherGroups = enabledPricingIds.value.filter((id) => !isOwn(id));
        enabledPricingIds.value = [...otherGroups, ...pricingIds];
    };

    const select = (pricingId?: Pricing['id']) => selectMany(pricingId ? [pricingId] : []);

    return { selectedId, selectedIds, select, selectMany };
}
