import { mount } from '@vue/test-utils';
import type { PricingExtended } from '@solvimon/solvimon-types';
import { CheckboxGroupExtended } from '@solvimon/solvimon-ui';
import PricingGroupMultipleEditor from './PricingGroupMultipleEditor.vue';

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

const regions = (count: number) =>
    Array.from({ length: count }, (_unused, index) => pricing(`pric_${index}`, `Region ${index}`));

const mountEditor = ({
    pricings = regions(3),
    modelValue = [] as string[],
    planPricingIds,
}: {
    pricings?: PricingExtended[];
    modelValue?: string[];
    planPricingIds?: string[];
} = {}) => {
    const wrapper = mount(PricingGroupMultipleEditor, {
        props: {
            pricings,
            planPricingIds,
            groupName: 'Regions',
            billingPeriod: { type: 'MONTH' as const, value: 1 },
            currency: 'EUR',
            modelValue,
            'onUpdate:modelValue': (value: string[]) => wrapper.setProps({ modelValue: value }),
        },
    });
    return wrapper;
};

const checkboxes = (wrapper: ReturnType<typeof mountEditor>) =>
    wrapper.findComponent(CheckboxGroupExtended);

describe('PricingGroupMultipleEditor', () => {
    it('opens on the pricings of the group the order already holds', () => {
        const wrapper = mountEditor({ modelValue: ['pric_other', 'pric_1'] });

        expect(checkboxes(wrapper).props('modelValue')).toEqual(['pric_1']);
    });

    it('adds a second pricing of the group to the order', async () => {
        const wrapper = mountEditor({ modelValue: ['pric_other', 'pric_0'] });

        checkboxes(wrapper).vm.$emit('update:modelValue', ['pric_0', 'pric_1']);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other', 'pric_0', 'pric_1']);
    });

    it('takes one of several off and leaves the other groups alone', async () => {
        const wrapper = mountEditor({ modelValue: ['pric_other', 'pric_0', 'pric_1'] });

        checkboxes(wrapper).vm.$emit('update:modelValue', ['pric_1']);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other', 'pric_1']);
    });

    it('keeps the last pricing of the group in the order, where it already was', async () => {
        const wrapper = mountEditor({ modelValue: ['pric_0', 'pric_other'] });

        checkboxes(wrapper).vm.$emit('update:modelValue', []);
        await wrapper.vm.$nextTick();

        // Unmoved: a refusal that reordered the ids would read as a change and preview the invoice.
        expect(wrapper.props('modelValue')).toEqual(['pric_0', 'pric_other']);
        expect(checkboxes(wrapper).props('modelValue')).toEqual(['pric_0']);
        // The box has already toggled itself off; the selection is written back, not dropped, or
        // the checkbox and the order disagree about what the customer is buying.
        expect(wrapper.emitted('update:modelValue')).toHaveLength(1);
    });

    it('leaves a pricing the group has given up to another group in the order', async () => {
        const wrapper = mountEditor({
            modelValue: ['pric_0'],
            planPricingIds: ['pric_0', 'pric_1', 'pric_2', 'pric_north', 'pric_south'],
        });

        await wrapper.setProps({
            pricings: [pricing('pric_north', 'North'), pricing('pric_south', 'South')],
        });
        checkboxes(wrapper).vm.$emit('update:modelValue', ['pric_north']);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_0', 'pric_north']);
    });
});
