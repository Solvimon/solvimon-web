import { mount } from '@vue/test-utils';
import type { PricingExtended } from '@solvimon/solvimon-types';
import { Toggle } from '@solvimon/solvimon-ui';
import AddonSingleEditor from './AddonSingleEditor.vue';

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

vi.mock('./usePricingDescription', () => ({
    usePricingDescription: () => ({ describePricing: () => '' }),
}));

const addon = (id: string, name: string) =>
    ({ id, product_type: 'ADDON', products: [{ name }] }) as unknown as PricingExtended;

const support = addon('pric_support', 'Support');
const premiumSupport = addon('pric_premium_support', 'Premium support');
const enterpriseSupport = addon('pric_enterprise_support', 'Enterprise support');

const mountEditor = (modelValue: string[] = [], planPricingIds?: string[]) => {
    const wrapper = mount(AddonSingleEditor, {
        props: {
            pricings: [support, premiumSupport],
            planPricingIds,
            groupName: 'Support',
            billingPeriod: { type: 'MONTH' as const, value: 1 },
            currency: 'EUR',
            modelValue,
            'onUpdate:modelValue': (value: string[]) => wrapper.setProps({ modelValue: value }),
        },
    });
    return wrapper;
};

const toggles = (wrapper: ReturnType<typeof mountEditor>) => wrapper.findAllComponents(Toggle);

describe('AddonSingleEditor', () => {
    it('adds the add-on the customer turns on to the order', async () => {
        const wrapper = mountEditor();

        toggles(wrapper)[1]!.vm.$emit('update:modelValue', true);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_premium_support']);
        expect(toggles(wrapper).map((toggle) => toggle.props('modelValue'))).toEqual([false, true]);
    });

    it('replaces the add-on already chosen in the group, keeping the choices outside it', async () => {
        const wrapper = mountEditor(['pric_other', 'pric_support']);

        toggles(wrapper)[1]!.vm.$emit('update:modelValue', true);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_other', 'pric_premium_support']);
    });

    it('takes the add-on out of the order when it is turned off', async () => {
        const wrapper = mountEditor(['pric_support']);

        expect(toggles(wrapper).map((toggle) => toggle.props('modelValue'))).toEqual([true, false]);
        toggles(wrapper)[0]!.vm.$emit('update:modelValue', false);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual([]);
    });

    it('replaces within the group after the group is given other add-ons to offer', async () => {
        const wrapper = mountEditor(['pric_enterprise_support']);

        await wrapper.setProps({ pricings: [premiumSupport, enterpriseSupport] });
        toggles(wrapper)[0]!.vm.$emit('update:modelValue', true);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_premium_support']);
    });

    it('replaces within the group after the group stops offering the add-on already chosen', async () => {
        const wrapper = mountEditor(['pric_support']);

        await wrapper.setProps({ pricings: [premiumSupport, enterpriseSupport] });
        toggles(wrapper)[1]!.vm.$emit('update:modelValue', true);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_enterprise_support']);
    });

    it('leaves an add-on the group has given up to another group in the order', async () => {
        const wrapper = mountEditor(
            ['pric_support'],
            ['pric_support', 'pric_premium_support', 'pric_enterprise_support'],
        );

        await wrapper.setProps({ pricings: [premiumSupport, enterpriseSupport] });
        toggles(wrapper)[1]!.vm.$emit('update:modelValue', true);
        await wrapper.vm.$nextTick();

        expect(wrapper.props('modelValue')).toEqual(['pric_support', 'pric_enterprise_support']);
    });

    it('names every add-on in the group', () => {
        const wrapper = mountEditor();

        expect(wrapper.text()).toContain('Support');
        expect(wrapper.text()).toContain('Premium support');
    });
});
