<script setup lang="ts">
import { Section, useIntl } from '@solvimon/solvimon-ui';
import type { ConfiguredMeterValue, Pricing } from '@solvimon/solvimon-types';
import { computed } from 'vue';
import SeatsEditor from './SeatsEditor.vue';
import UnitsEditor from './UnitsEditor.vue';
import type { PlanCustomizationEditorProps } from './PlanCustomizationEditor.types';
import AddonSingleEditor from './AddonSingleEditor.vue';
import AddonMultipleEditor from './AddonMultipleEditor.vue';
import PricingGroupSingleEditor from './PricingGroupSingleEditor.vue';
import PricingGroupMultipleEditor from './PricingGroupMultipleEditor.vue';
import { getFirstPricingPlanScheduleOfType } from '@/utils/pricingPlanSchedule';
import { getPricingGroupsFromExtendedPricingPlanSubscription } from '@/utils/subscription';
import { getPricingsFromScheduleInfo } from '@/utils/pricing';
import { getAddonConfigIds, getQuantityAddons } from '@/utils/addonQuantity';

const props = defineProps<PlanCustomizationEditorProps>();

const seatsModel = defineModel<ConfiguredMeterValue[]>('seatsValues', { required: true });
const unitsModel = defineModel<ConfiguredMeterValue[]>('unitsValues', { required: true });
const enabledPricingIdsModel = defineModel<Pricing['id'][]>('enabledPricingIds', {
    required: true,
});

const { $t } = useIntl();

const pricings = computed(() => {
    const scheduleInfo = getFirstPricingPlanScheduleOfType({
        pricingPlanScheduleInfos: props.subscription.pricing_plan_schedule_infos,
        type: 'DEFAULT',
    });

    return scheduleInfo?.pricing_plan_version ? getPricingsFromScheduleInfo(scheduleInfo) : [];
});

const addonPricings = computed(() =>
    pricings.value.filter((pricing) => pricing.product_type === 'ADDON'),
);

const pricingGroups = computed(() =>
    getPricingGroupsFromExtendedPricingPlanSubscription(props.subscription),
);

// `pricings` holds the categories' own pricings; a group's are only on the group.
const planPricingIds = computed(() => [
    ...pricings.value.map(({ id }) => id),
    ...pricingGroups.value.flatMap((group) => group.pricings.map(({ id }) => id)),
]);

// An add-on's seats and units are set by its own editor, so the plan's steppers leave them out.
const quantityAddons = computed(() =>
    getQuantityAddons(props.subscription, [
        ...(props.initialSeatsValues ?? []),
        ...(props.initialUnitsValues ?? []),
    ]),
);
const quantityPricingIds = computed(() => quantityAddons.value.map(({ id }) => id));
const addonConfigIds = computed(() => getAddonConfigIds(quantityAddons.value));
const planValuesModel = (model: typeof seatsModel) =>
    computed({
        get: () =>
            model.value.filter(
                ({ pricing_item_config_id }) => !addonConfigIds.value.has(pricing_item_config_id),
            ),
        set: (value: ConfiguredMeterValue[]) => {
            model.value = [
                ...value,
                ...model.value.filter(({ pricing_item_config_id }) =>
                    addonConfigIds.value.has(pricing_item_config_id),
                ),
            ];
        },
    });
const planSeatsModel = planValuesModel(seatsModel);
const planUnitsModel = planValuesModel(unitsModel);
</script>

<template>
    <Section
        class="sv-plan-customization"
        :title="
            title ??
            $t({
                defaultMessage: 'Customize plan',
                id: 'checkout.customize_plan_block.title',
                description: 'The title of the customize plan block in the checkout form',
            })
        "
        no-spacing
        no-border
        content-background="none"
    >
        <div class="sv-plan-customization__body grid grid-cols-1 gap-1">
            <!-- seats-->
            <SeatsEditor
                v-model="planSeatsModel"
                class="sv-plan-customization__seats"
                :initial-seats-values="initialSeatsValues"
                :max-values="maxSeatsValues"
                :editable-config-ids="editableConfigIds"
                :pricings="pricings"
            />

            <!-- one-off flat item units -->
            <UnitsEditor
                v-model="planUnitsModel"
                class="sv-plan-customization__units"
                :initial-units-values="initialUnitsValues"
                :max-values="maxUnitsValues"
                :editable-config-ids="editableConfigIds"
                :pricings="pricings"
            />

            <!-- pricing group level addons-->
            <template
                v-for="pricingGroup in hidePricingChoices ? [] : pricingGroups"
                :key="pricingGroup.id"
            >
                <PricingGroupSingleEditor
                    v-if="
                        pricingGroup.product_type === 'DEFAULT' &&
                        pricingGroup.selection_constraint === 'EXACTLY_ONE'
                    "
                    v-model="enabledPricingIdsModel"
                    class="sv-plan-customization__group"
                    :group-name="pricingGroup.name"
                    :pricings="pricingGroup.pricings"
                    :plan-pricing-ids="planPricingIds"
                    :billing-period="billingPeriod"
                    :currency="currency"
                />

                <PricingGroupMultipleEditor
                    v-else-if="
                        pricingGroup.product_type === 'DEFAULT' &&
                        pricingGroup.selection_constraint === 'AT_LEAST_ONE'
                    "
                    v-model="enabledPricingIdsModel"
                    class="sv-plan-customization__group"
                    :group-name="pricingGroup.name"
                    :pricings="pricingGroup.pricings"
                    :plan-pricing-ids="planPricingIds"
                    :billing-period="billingPeriod"
                    :currency="currency"
                />

                <AddonSingleEditor
                    v-else-if="
                        pricingGroup.product_type === 'ADDON' &&
                        pricingGroup.selection_constraint === 'AT_MOST_ONE'
                    "
                    v-model="enabledPricingIdsModel"
                    class="sv-plan-customization__group"
                    :group-name="pricingGroup.name"
                    :pricings="pricingGroup.pricings"
                    :plan-pricing-ids="planPricingIds"
                    :billing-period="billingPeriod"
                    :currency="currency"
                />

                <AddonMultipleEditor
                    v-else-if="
                        pricingGroup.product_type === 'ADDON' &&
                        pricingGroup.selection_constraint === 'ANY'
                    "
                    v-model="enabledPricingIdsModel"
                    v-model:seats-values="seatsModel"
                    v-model:units-values="unitsModel"
                    :quantity-pricing-ids="quantityPricingIds"
                    class="sv-plan-customization__group"
                    :pricings="pricingGroup.pricings"
                    :group-name="pricingGroup.name"
                    :billing-period="billingPeriod"
                    :currency="currency"
                />
            </template>

            <!-- product level addons -->
            <AddonMultipleEditor
                v-if="!hidePricingChoices"
                v-model="enabledPricingIdsModel"
                v-model:seats-values="seatsModel"
                v-model:units-values="unitsModel"
                :quantity-pricing-ids="quantityPricingIds"
                class="sv-plan-customization__group"
                :pricings="addonPricings"
                :billing-period="billingPeriod"
                :currency="currency"
            />

            <slot />
        </div>
    </Section>
</template>
