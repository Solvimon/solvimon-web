import { mount } from '@vue/test-utils';
import type {
    ConfiguredMeterValue,
    PricingExtended,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import PlanCustomizationEditor from './PlanCustomizationEditor.vue';
import SeatsEditor from './SeatsEditor.vue';
import SeatsEditorItem from './SeatsEditorItem.vue';
import UnitsEditorItem from './UnitsEditorItem.vue';
import AddonSingleEditor from './AddonSingleEditor.vue';
import AddonMultipleEditor from './AddonMultipleEditor.vue';
import PricingGroupSingleEditor from './PricingGroupSingleEditor.vue';

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

vi.mock('./usePricingDescription', () => ({
    usePricingDescription: () => ({ describePricing: () => '' }),
}));

const pricing = (id: string, name: string, productType = 'DEFAULT') =>
    ({
        id,
        product_type: productType,
        products: [{ name }],
        items: [],
    }) as unknown as PricingExtended;

const seatAddon = {
    id: 'pric_seat_addon',
    product_type: 'ADDON',
    products: [{ name: 'Extra seats' }],
    items: [
        {
            object_type: 'PRICING_ITEM',
            id: 'prii_seat_addon',
            product_items: [{ model_type: 'PER_SEAT' }],
            configs: [{ id: 'pico_addon_seat', details: { pricing_type: 'FLAT', bands: [] } }],
        },
    ],
} as unknown as PricingExtended;

interface GroupSpec {
    name: string;
    product_type: string;
    selection_constraint: string;
    pricings: PricingExtended[];
}

const subscriptionWith = ({
    pricings = [],
    groups = [],
}: { pricings?: PricingExtended[]; groups?: GroupSpec[] } = {}) =>
    ({
        pricing_plan_schedule_infos: [
            {
                type: 'DEFAULT',
                pricing_plan_version: {
                    pricing_categories: [{ pricings, pricing_groups: groups }],
                },
            },
        ],
    }) as unknown as PricingPlanSubscriptionExpanded;

const planSeat: ConfiguredMeterValue = { pricing_item_config_id: 'pico_plan_seat', number: '3' };
const planUnit: ConfiguredMeterValue = { pricing_item_config_id: 'pico_plan_unit', number: '2' };
const addonSeat: ConfiguredMeterValue = { pricing_item_config_id: 'pico_addon_seat', number: '5' };

const mountEditor = (props: Record<string, unknown> = {}) => {
    const wrapper = mount(PlanCustomizationEditor, {
        props: {
            subscription: subscriptionWith(),
            enabledPricingIds: [],
            seatsValues: [],
            unitsValues: [],
            billingPeriod: { type: 'MONTH' as const, value: 1 },
            currency: 'EUR',
            ...props,
        } as never,
    });
    return wrapper;
};

describe('PlanCustomizationEditor', () => {
    it("shows a stepper for each of the plan's seats", () => {
        const wrapper = mountEditor({ seatsValues: [planSeat] });

        expect(wrapper.findAllComponents(SeatsEditorItem)).toHaveLength(1);
        expect(wrapper.findAllComponents(UnitsEditorItem)).toHaveLength(0);
    });

    it("shows a field for each of the plan's one-off unit values", () => {
        const wrapper = mountEditor({ unitsValues: [planUnit] });

        expect(wrapper.findAllComponents(UnitsEditorItem)).toHaveLength(1);
        expect(wrapper.findAllComponents(SeatsEditorItem)).toHaveLength(0);
    });

    it("leaves an add-on's own seats to the add-on editor", () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({ pricings: [seatAddon] }),
            seatsValues: [planSeat, addonSeat],
        });

        expect(wrapper.findComponent(SeatsEditor).props('modelValue')).toEqual([planSeat]);
    });

    it("keeps an add-on's seats when the plan's own seats change", async () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({ pricings: [seatAddon] }),
            seatsValues: [planSeat, addonSeat],
        });

        wrapper
            .findComponent(SeatsEditor)
            .vm.$emit('update:modelValue', [{ ...planSeat, number: '8' }]);
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('update:seatsValues')?.at(-1)).toEqual([
            [{ ...planSeat, number: '8' }, addonSeat],
        ]);
    });

    it('shows a single-choice editor for a group that requires one of its pricings', () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({
                groups: [
                    {
                        name: 'Plan size',
                        product_type: 'DEFAULT',
                        selection_constraint: 'EXACTLY_ONE',
                        pricings: [pricing('pric_small', 'Small'), pricing('pric_large', 'Large')],
                    },
                ],
            }),
        });

        expect(wrapper.findComponent(PricingGroupSingleEditor).props('groupName')).toBe(
            'Plan size',
        );
        expect(wrapper.findComponent(AddonSingleEditor).exists()).toBe(false);
    });

    it("passes a group's chosen pricing on to the order", async () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({
                groups: [
                    {
                        name: 'Plan size',
                        product_type: 'DEFAULT',
                        selection_constraint: 'EXACTLY_ONE',
                        pricings: [pricing('pric_small', 'Small'), pricing('pric_large', 'Large')],
                    },
                ],
            }),
        });

        wrapper
            .findComponent(PricingGroupSingleEditor)
            .vm.$emit('update:modelValue', ['pric_large']);
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('update:enabledPricingIds')?.at(-1)).toEqual([['pric_large']]);
    });

    it('shows a toggle editor for an add-on group that takes at most one add-on', () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({
                groups: [
                    {
                        name: 'Support',
                        product_type: 'ADDON',
                        selection_constraint: 'AT_MOST_ONE',
                        pricings: [pricing('pric_support', 'Support', 'ADDON')],
                    },
                ],
            }),
        });

        expect(wrapper.findComponent(AddonSingleEditor).props('groupName')).toBe('Support');
        expect(wrapper.findComponent(PricingGroupSingleEditor).exists()).toBe(false);
    });

    it('shows an add-on editor for a group that takes any number of add-ons', () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({
                groups: [
                    {
                        name: 'Extras',
                        product_type: 'ADDON',
                        selection_constraint: 'ANY',
                        pricings: [pricing('pric_extra', 'Extra', 'ADDON')],
                    },
                ],
            }),
        });

        const editors = wrapper.findAllComponents(AddonMultipleEditor);

        expect(editors.map((editor) => editor.props('groupName'))).toEqual(['Extras', undefined]);
    });

    it("shows the plan's add-on products in the add-on editor", () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({
                pricings: [
                    pricing('pric_plan', 'Plan'),
                    pricing('pric_terminal', 'Terminal', 'ADDON'),
                ],
            }),
        });

        expect(
            wrapper
                .findComponent(AddonMultipleEditor)
                .props('pricings')
                .map(({ id }) => id),
        ).toEqual(['pric_terminal']);
    });

    it('shows nothing to customize for a plan without seats, units, groups or add-ons', () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({ pricings: [pricing('pric_plan', 'Plan')] }),
        });

        expect(wrapper.find('.sv-plan-customization__body').text()).toBe('');
    });

    it('leaves out the pricing choices for an order whose pricings are fixed', () => {
        const wrapper = mountEditor({
            subscription: subscriptionWith({
                pricings: [pricing('pric_terminal', 'Terminal', 'ADDON')],
                groups: [
                    {
                        name: 'Plan size',
                        product_type: 'DEFAULT',
                        selection_constraint: 'EXACTLY_ONE',
                        pricings: [pricing('pric_small', 'Small')],
                    },
                ],
            }),
            seatsValues: [planSeat],
            hidePricingChoices: true,
        });

        expect(wrapper.findComponent(PricingGroupSingleEditor).exists()).toBe(false);
        expect(wrapper.findComponent(AddonMultipleEditor).exists()).toBe(false);
        expect(wrapper.findAllComponents(SeatsEditorItem)).toHaveLength(1);
    });

    it('takes the title the screen gives it', () => {
        const wrapper = mountEditor({ title: 'Your order' });

        expect(wrapper.text()).toContain('Your order');
    });
});
