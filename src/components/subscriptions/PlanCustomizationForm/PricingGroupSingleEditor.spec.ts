import { mount } from '@vue/test-utils';
import type { PricingExtended } from '@solvimon/solvimon-types';
import { PricingGroupRangeInput, RadioGroupExtended, SelectExtended } from '@solvimon/solvimon-ui';
import PricingGroupSingleEditor from './PricingGroupSingleEditor.vue';

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

vi.mock('./usePricingDescription', () => ({
    usePricingDescription: () => ({
        describePricing: (pricing: { id: string }) => `${pricing.id}/mo`,
    }),
}));

const pricing = (id: string, name: string) =>
    ({ id, products: [{ name }] }) as unknown as PricingExtended;

const sizes = (count: number) =>
    Array.from({ length: count }, (_unused, index) => pricing(`pric_${index}`, `Size ${index}`));

const mountEditor = ({
    pricings = sizes(3),
    modelValue = [] as string[],
    planPricingIds,
}: {
    pricings?: PricingExtended[];
    modelValue?: string[];
    planPricingIds?: string[];
} = {}) => {
    const wrapper = mount(PricingGroupSingleEditor, {
        props: {
            pricings,
            planPricingIds,
            groupName: 'Plan size',
            billingPeriod: { type: 'MONTH' as const, value: 1 },
            currency: 'EUR',
            modelValue,
            'onUpdate:modelValue': (value: string[]) => wrapper.setProps({ modelValue: value }),
        },
    });
    return wrapper;
};

describe('PricingGroupSingleEditor', () => {
    it('offers the group as radio options, each with its name and price', () => {
        const wrapper = mountEditor();

        expect(wrapper.findComponent(RadioGroupExtended).props('options')).toEqual([
            { label: 'Size 0', value: 'pric_0', description: 'pric_0/mo' },
            { label: 'Size 1', value: 'pric_1', description: 'pric_1/mo' },
            { label: 'Size 2', value: 'pric_2', description: 'pric_2/mo' },
        ]);
    });

    it('adds the chosen pricing to the order, keeping the choices from other groups', async () => {
        const wrapper = mountEditor({ modelValue: ['pric_other'] });

        wrapper.findComponent(RadioGroupExtended).vm.$emit('update:modelValue', 'pric_1');
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other', 'pric_1']);
        expect(wrapper.findComponent(RadioGroupExtended).props('modelValue')).toBe('pric_1');
    });

    it("replaces the group's earlier pricing rather than adding to it", async () => {
        const wrapper = mountEditor({ modelValue: ['pric_0'] });

        wrapper.findComponent(RadioGroupExtended).vm.$emit('update:modelValue', 'pric_2');
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_2']);
    });

    it("replaces the group's earlier pricing after the group stops offering it", async () => {
        const wrapper = mountEditor({ modelValue: ['pric_other', 'pric_0'] });

        await wrapper.setProps({
            pricings: [pricing('pric_small', 'Small'), pricing('pric_large', 'Large')],
        });
        wrapper.findComponent(RadioGroupExtended).vm.$emit('update:modelValue', 'pric_large');
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other', 'pric_large']);
    });

    it('leaves a pricing the group has given up to another group in the order', async () => {
        const wrapper = mountEditor({
            modelValue: ['pric_0'],
            planPricingIds: ['pric_0', 'pric_1', 'pric_2', 'pric_small', 'pric_large'],
        });

        await wrapper.setProps({
            pricings: [pricing('pric_small', 'Small'), pricing('pric_large', 'Large')],
        });
        wrapper.findComponent(RadioGroupExtended).vm.$emit('update:modelValue', 'pric_large');
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_0', 'pric_large']);
    });

    it('leaves the group out of the order when the radio group reports a non-string', async () => {
        const wrapper = mountEditor({ modelValue: ['pric_other', 'pric_0'] });

        wrapper.findComponent(RadioGroupExtended).vm.$emit('update:modelValue', true);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other']);
    });

    it('offers a dropdown instead once the group has more than three pricings', async () => {
        const wrapper = mountEditor({ pricings: sizes(4) });

        expect(wrapper.findComponent(RadioGroupExtended).exists()).toBe(false);
        expect(wrapper.findComponent(SelectExtended).props('options')).toEqual([
            { label: 'Size 0', value: 'pric_0', subLabel: 'pric_0/mo' },
            { label: 'Size 1', value: 'pric_1', subLabel: 'pric_1/mo' },
            { label: 'Size 2', value: 'pric_2', subLabel: 'pric_2/mo' },
            { label: 'Size 3', value: 'pric_3', subLabel: 'pric_3/mo' },
        ]);

        wrapper.findComponent(SelectExtended).vm.$emit('update:singleModelValue', 'pric_3');
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_3']);
    });

    it("drops the group's pricing when the dropdown is cleared", async () => {
        const wrapper = mountEditor({ pricings: sizes(4), modelValue: ['pric_other', 'pric_3'] });

        wrapper.findComponent(SelectExtended).vm.$emit('update:singleModelValue', null);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other']);
    });

    it('offers a range input once the group has more than six pricings', async () => {
        expect(
            mountEditor({ pricings: sizes(6) })
                .findComponent(SelectExtended)
                .exists(),
        ).toBe(true);

        const wrapper = mountEditor({ pricings: sizes(7) });

        expect(wrapper.findComponent(SelectExtended).exists()).toBe(false);
        expect(wrapper.findComponent(PricingGroupRangeInput).props('options')).toHaveLength(7);

        wrapper.findComponent(PricingGroupRangeInput).vm.$emit('update:modelValue', 'pric_6');
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_6']);
    });
});
