import { computed, type ModelRef, type WritableComputedRef } from 'vue';
import type { ConfiguredMeterValue } from '@solvimon/solvimon-types';

/**
 * The list of meter values a plan customization editor edits, one row at a time.
 *
 * Seats and one-time units are listed differently but edited identically, so both read their rows
 * through here. The model is replaced rather than mutated, so a parent watching it sees each change.
 */
export function useMeterValueEditor(
    model: ModelRef<ConfiguredMeterValue[]>,
    props: {
        /** The highest number of each config, by config. */
        maxValues?: ConfiguredMeterValue[];
        /** The configs that can be changed; every config when left out. */
        editableConfigIds?: string[];
    },
    /** What each config started on, which each editor's props name differently. */
    defaultValues: () => ConfiguredMeterValue[] | undefined,
): {
    itemModel: (index: number) => WritableComputedRef<ConfiguredMeterValue>;
    defaultValueFor: (item: ConfiguredMeterValue) => ConfiguredMeterValue | undefined;
    maxValueFor: (item: ConfiguredMeterValue) => ConfiguredMeterValue | undefined;
    isFixed: (item: ConfiguredMeterValue) => boolean;
} {
    const itemModel = (index: number) =>
        computed({
            get: () => model.value[index],
            set: (value: ConfiguredMeterValue) => {
                const next = model.value.slice();
                next[index] = value;
                model.value = next;
            },
        });

    // By config rather than position: the model and the order list it is bounded by may not line up.
    const byConfig = (values: ConfiguredMeterValue[] | undefined, item: ConfiguredMeterValue) =>
        values?.find((value) => value.pricing_item_config_id === item.pricing_item_config_id);

    return {
        itemModel,
        defaultValueFor: (item) => byConfig(defaultValues(), item),
        maxValueFor: (item) => byConfig(props.maxValues, item),
        isFixed: (item) =>
            !!props.editableConfigIds &&
            !props.editableConfigIds.includes(item.pricing_item_config_id),
    };
}
