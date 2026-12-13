import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import type { Customer } from '@solvimon/solvimon-types';
import BillingInformation from './BillingInformation.vue';
import type { BillingInformationConfiguration } from './BillingInformation.types';

const { mockDispatchAction } = vi.hoisted(() => ({
    mockDispatchAction: vi.fn(),
}));

vi.mock('@/components/providers', () => ({
    useActionDispatchProvider: () => ({
        canRequestAction: () => true,
        dispatchAction: mockDispatchAction,
    }),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        CustomerBillingInformation: defineComponent({
            name: 'CustomerBillingInformationStub',
            props: {
                customer: { type: Object, required: true },
                fallbackToReference: { type: Boolean, default: true },
            },
            setup(props, { slots }) {
                return () =>
                    h('section', { 'data-testid': 'customer-billing-information' }, [
                        h(
                            'div',
                            { 'data-testid': 'customer-email' },
                            String((props.customer as { email?: string }).email),
                        ),
                        slots.settings?.(),
                    ]);
            },
        }),
    });
});

describe('BillingInformation component', () => {
    const customer = {
        id: 'cus_123',
        email: 'billing@example.com',
        reference: 'CUS-001',
        organization: {
            legal_name: 'Solvimon BV',
            tax_id: 'NL123456789B01',
            registered_address: {
                line1: 'Main street 1',
                postal_code: '1000AA',
                city: 'Amsterdam',
                country: 'NL',
            },
        },
    } as unknown as Customer;

    const mountComponent = ({
        isLoading = false,
        configuration,
        onEdit,
        customer: shownCustomer = customer,
    }: {
        isLoading?: boolean;
        configuration?: BillingInformationConfiguration;
        onEdit?: () => void;
        customer?: Customer;
    } = {}) =>
        mount(BillingInformation, {
            props: {
                customer: shownCustomer,
                isLoading,
                configuration,
                onEdit,
            },
            global: {
                stubs: {
                    teleport: true,
                },
            },
        });

    const getButtonByText = (wrapper: ReturnType<typeof mountComponent>, label: string) => {
        const button = wrapper.findAll('button').find((item) => item.text() === label);

        expect(button).toBeDefined();

        return button!;
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the skeleton when isLoading is true', () => {
        const wrapper = mountComponent({
            isLoading: true,
        });

        expect(wrapper.get('[data-testid="billing-information-skeleton"]')).toBeTruthy();
        expect(wrapper.text()).toBe('');
        expect(wrapper.findAll('button')).toHaveLength(0);
    });

    it('renders the billing information content', () => {
        const wrapper = mountComponent();

        expect(wrapper.get('[data-testid="customer-billing-information"]')).toBeTruthy();
        expect(wrapper.get('[data-testid="customer-email"]').text()).toBe('billing@example.com');
    });

    it('renders the edit button when showEditButton is true', () => {
        const wrapper = mountComponent({
            configuration: {
                showEditButton: true,
            },
        });

        expect(wrapper.text()).toContain('Edit');
    });

    it('does not render the edit button when showEditButton is false', () => {
        const wrapper = mountComponent({
            configuration: {
                showEditButton: false,
            },
        });

        expect(wrapper.text()).not.toContain('Edit');
    });

    it('dispatches the edit billing information action when clicked', async () => {
        const wrapper = mountComponent({
            configuration: {
                showEditButton: true,
            },
        });

        await getButtonByText(wrapper, 'Edit').trigger('click');

        expect(mockDispatchAction).toHaveBeenCalledWith({
            action: 'edit-billing-information',
        });
    });

    it('edits in place instead of asking the host, when the screen around it does', async () => {
        const onEdit = vi.fn();
        const wrapper = mountComponent({ onEdit });

        await getButtonByText(wrapper, 'Edit').trigger('click');

        expect(onEdit).toHaveBeenCalledOnce();
        expect(mockDispatchAction).not.toHaveBeenCalled();
    });

    it('offers to add a billing address to a customer who has none yet', async () => {
        const onEdit = vi.fn();
        const wrapper = mountComponent({
            onEdit,
            customer: {
                ...customer,
                organization: { legal_name: 'Solvimon BV', registered_address: { country: 'NL' } },
            } as unknown as Customer,
        });

        await getButtonByText(wrapper, 'Add billing address').trigger('click');

        expect(onEdit).toHaveBeenCalledOnce();
    });

    it('keeps the options a partial configuration leaves out at their default', () => {
        const wrapper = mountComponent({
            configuration: {},
        });

        expect(wrapper.text()).toContain('Edit');
    });
});
