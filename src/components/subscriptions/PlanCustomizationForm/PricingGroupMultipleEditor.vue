<script setup lang="ts">
import { computed, toRef } from 'vue';
import { CheckboxGroupExtended, Section, useIntl } from '@solvimon/solvimon-ui';
import PricingGroupTitle from './PricingGroupTitle.vue';
import { usePricingDescription } from './usePricingDescription';
import type { PricingGroupEditorBaseProps } from './PricingGroupEditorBase.types';
import { useGroupSelection } from './useGroupSelection';
import { getNameFromPricing } from '@/utils/pricing';

const props = defineProps<PricingGroupEditorBaseProps>();
const model = defineModel<PricingGroupEditorBaseProps['modelValue']>('modelValue', {
    required: true,
});

const { $t } = useIntl();
const { describePricing } = usePricingDescription({
    currency: toRef(props, 'currency'),
    billingPeriod: toRef(props, 'billingPeriod'),
});

const { selectedIds, selectMany } = useGroupSelection(
    toRef(props, 'pricings'),
    model,
    toRef(props, 'planPricingIds'),
);

const checkedIds = computed<string[]>({
    get: () => selectedIds.value,
    /**
     * The group needs one of its pricings enabled — the API refuses a schedule that enables none of
     * it — so taking the last one off is not a choice the customer has and the selection stands.
     *
     * It is written back rather than dropped: the checkbox has already toggled itself off in the
     * DOM by the time this runs, and only a write puts it back in step with the order. The ids are
     * written in the order they already have, so a refusal is not a change the invoice is previewed
     * for again.
     */
    set: (value) => {
        if (value.length) selectMany(value);
        else model.value = [...model.value];
    },
});

const options = computed(() =>
    props.pricings.map((pricing) => ({
        label: getNameFromPricing(pricing) ?? '',
        value: pricing.id,
        description: describePricing(pricing),
    })),
);
</script>

<template>
    <Section no-spacing>
        <div class="p-1">
            <PricingGroupTitle>
                <template #title>{{ groupName }}</template>
                <template #description>{{
                    $t({
                        defaultMessage: 'Select one or more',
                        id: 'pricing_group_multiple_editor.description',
                        description:
                            'The description of the editor for a pricing group the customer picks one or more of',
                    })
                }}</template>
            </PricingGroupTitle>
            <div class="pt-1">
                <CheckboxGroupExtended v-model="checkedIds" :options="options" direction="column" />
            </div>
        </div>
    </Section>
</template>
