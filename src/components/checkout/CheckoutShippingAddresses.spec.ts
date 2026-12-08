import { mount } from '@vue/test-utils';
import { computed, defineComponent, h, ref } from 'vue';
import CheckoutShippingAddresses from './CheckoutShippingAddresses.vue';
import type { CheckoutShippingAddresses as Addresses } from '@/public/screens/Checkout/Checkout.source.types';
import { useShippingAddressFields } from '@/components/customer/ShippingAddressForm/useShippingAddressFields';

// The fields and the notifications bring the whole form stack with them; each has its own spec.
vi.mock('@/components/customer/ShippingAddressForm/ShippingAddressFields.vue', () => ({
    default: defineComponent({
        name: 'ShippingAddressFields',
        props: { fields: Object, disabled: Boolean },
        setup: () => () => h('div', { class: 'sv-shipping-address-form__fields' }),
    }),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            setup: (props) => () => h('div', { class: 'error-notification' }, props.title),
        }),
        RadioGroupExtended: defineComponent({
            name: 'RadioGroupExtendedStub',
            props: { label: String, options: Array, modelValue: String, error: String },
            setup: (props) => () => h('div', { class: 'radio-group' }, props.label),
        }),
    });
});

const stored = (reference: string) => ({
    reference,
    recipient: { type: 'ORGANIZATION' as const, organization: { company_name: 'Acme' } },
    address: { line1: 'Oudegracht 1', city: 'Utrecht', country: 'NL' },
});

const add = vi.fn();
const remove = vi.fn();

const section = (overrides: Partial<Addresses> = {}): Addresses => ({
    isEditable: computed(() => true),
    addresses: computed(() => [
        { key: '0-1', stored: stored('a'), fields: undefined, canRemove: false },
    ]),
    canAdd: computed(() => true),
    add,
    remove,
    isMissing: computed(() => false),
    choices: computed(() => []),
    ...overrides,
});

const mountSection = (overrides: Partial<Addresses> = {}) =>
    mount(CheckoutShippingAddresses, { props: { shippingAddresses: section(overrides) } });

describe('CheckoutShippingAddresses', () => {
    beforeEach(() => {
        add.mockReset();
        remove.mockReset();
    });

    it('shows the fields of an address the buyer may change', () => {
        const fields = useShippingAddressFields({ type: 'ORGANIZATION', shippingCountry: 'NL' });
        const wrapper = mountSection({
            addresses: computed(() => [
                { key: '0-1', stored: stored('a'), fields, canRemove: true },
            ]),
        });

        expect(wrapper.find('.sv-shipping-address-form__fields').exists()).toBe(true);
        expect(wrapper.find('.sv-shipping-address').exists()).toBe(false);
    });

    it('shows an address without fields as text', () => {
        const wrapper = mountSection();

        expect(wrapper.find('.sv-shipping-address').exists()).toBe(true);
        expect(wrapper.find('.sv-shipping-address-form__fields').exists()).toBe(false);
    });

    it('offers to remove only an address the buyer may take off the order', async () => {
        const fields = useShippingAddressFields({ type: 'ORGANIZATION' });
        const wrapper = mountSection({
            addresses: computed(() => [
                { key: '0-1', stored: stored('a'), fields, canRemove: false },
                { key: '0-2', stored: stored('b'), fields, canRemove: true },
            ]),
        });
        const buttons = wrapper.findAll('.sv-checkout__shipping-address-remove');

        expect(buttons).toHaveLength(1);
        await buttons[0].trigger('click');
        expect(remove).toHaveBeenCalledWith('0-2');
    });

    it('offers no more addresses once the order holds as many as the API keeps', () => {
        const wrapper = mountSection({ canAdd: computed(() => false) });

        expect(wrapper.find('.sv-checkout__shipping-address-add').exists()).toBe(false);
    });

    it('asks for a choice per subscription that needs one', () => {
        const reference = ref<string | undefined>(undefined);
        const wrapper = mountSection({
            choices: computed(() => [
                { key: '0', title: 'Pro', reference, isMissing: computed(() => true) },
            ]),
        });

        expect(wrapper.find('.sv-checkout__shipping-address-choice').exists()).toBe(true);
        expect(wrapper.text()).toContain('Pro');
    });

    it('says when the order still needs an address', () => {
        const wrapper = mountSection({ isMissing: computed(() => true) });

        expect(wrapper.find('.sv-checkout__shipping-addresses-missing').exists()).toBe(true);
    });
});
