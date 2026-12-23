import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import type { PaymentMethod, PaymentMethodOption } from '@solvimon/solvimon-types';
import CustomerPaymentMethods from './CustomerPaymentMethods.vue';
import type { CustomerPaymentMethodsConfiguration } from './CustomerPaymentMethods.types';

const { mockDispatchAction } = vi.hoisted(() => ({
    mockDispatchAction: vi.fn(),
}));

vi.mock('@/components/providers', () => ({
    useActionDispatchProvider: () => ({
        canRequestAction: () => true,
        dispatchAction: mockDispatchAction,
    }),
}));

vi.mock('@/services/paymentMethods', () => ({
    createPaymentMethodsService: () => ({
        setDefaultPaymentMethod: vi.fn().mockResolvedValue({}),
    }),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    const { mockUseIntl } = await import('@/test-utils/useIntlMock');
    return createSolvimonUiMock({
        useIntl: () => ({
            ...mockUseIntl(),
            $t: (message: { defaultMessage: string }, values?: Record<string, unknown>) => {
                if (values?.count && message.defaultMessage.includes('Payment method')) {
                    return values.count === '1' ? 'Payment method' : 'Payment methods';
                }
                const link = values?.link;
                if (typeof link === 'function') {
                    const [before, inner, after] = message.defaultMessage.split(/<\/?link>/);
                    return [before, link([inner]), after];
                }
                return message.defaultMessage;
            },
        }),
        PaymentMethod: defineComponent({
            name: 'PaymentMethodStub',
            props: {
                paymentMethod: { type: Object, required: true },
            },
            setup(props) {
                return () =>
                    h(
                        'div',
                        { 'data-testid': 'payment-method-stub' },
                        String((props.paymentMethod as { id?: string }).id),
                    );
            },
        }),
        Modal: defineComponent({
            name: 'ModalStub',
            props: ['showModal', 'title', 'confirmButtonText', 'cancelButtonText'],
            emits: ['confirm', 'close'],
            template: '<div data-testid="modal-stub"><slot name="body" /></div>',
        }),
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: ['title'],
            template: '<div data-testid="error-notification">{{ title }}</div>',
        }),
    });
});

describe('CustomerPaymentMethods component', () => {
    const createPaymentMethod = ({
        id = 'pm_123',
    }: {
        id?: string;
    } = {}) =>
        ({
            id,
            type: 'CARD',
            card: {
                brand: 'visa',
                last4: '4242',
                expiration_month: 12,
                expiration_year: 2030,
            },
        }) as unknown as PaymentMethod;

    const paymentMethodsOptions = [
        {
            type: 'CARD',
        } as unknown as PaymentMethodOption,
    ];

    const mountComponent = ({
        paymentMethods = [createPaymentMethod()],
        configuration,
        isLoading = false,
        onViewAll,
        onAdd,
    }: {
        paymentMethods?: PaymentMethod[];
        configuration?: CustomerPaymentMethodsConfiguration;
        isLoading?: boolean;
        onViewAll?: () => void;
        onAdd?: () => void;
    } = {}) =>
        mount(CustomerPaymentMethods, {
            props: {
                isLoading,
                paymentMethods,
                paymentMethodsOptions,
                configuration,
                onViewAll,
                onAdd,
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

        expect(wrapper.get('[data-testid="customer-payment-methods-skeleton"]')).toBeTruthy();
        expect(wrapper.text()).toBe('');
        expect(wrapper.findAll('button')).toHaveLength(0);
    });

    it('renders the payment methods title and payment method content', () => {
        const wrapper = mountComponent();

        expect(wrapper.text()).toContain('Payment method');
        expect(wrapper.findComponent({ name: 'PaymentMethodStub' }).exists()).toBe(true);
    });

    it('dispatches the view all payment methods action when clicked', async () => {
        const wrapper = mountComponent({
            configuration: {
                showViewAllButton: true,
            },
        });

        await getButtonByText(wrapper, 'View all').trigger('click');

        expect(mockDispatchAction).toHaveBeenCalledWith({
            action: 'view-all-payment-methods',
        });
    });

    it('does not render the view all button when showViewAllButton is false', () => {
        const wrapper = mountComponent({
            configuration: {
                showViewAllButton: false,
            },
        });

        expect(wrapper.text()).not.toContain('View all');
    });

    it('renders the add payment method button when there are no payment methods and showAddButton is true', () => {
        const wrapper = mountComponent({
            paymentMethods: [],
            configuration: {
                showAddButton: true,
            },
        });

        expect(wrapper.text()).toContain('Add payment method');
        expect(wrapper.text()).toContain('Add a payment method for recurring invoice payments.');
    });

    it('does not render the add payment method button when there are no payment methods and showAddButton is false', () => {
        const wrapper = mountComponent({
            paymentMethods: [],
            configuration: {
                showAddButton: false,
            },
        });

        expect(wrapper.text()).not.toContain('Add payment method');
    });

    it('dispatches the add payment method action when clicked', async () => {
        const wrapper = mountComponent({
            paymentMethods: [],
            configuration: {
                showAddButton: true,
            },
        });

        await getButtonByText(wrapper, 'Add payment method').trigger('click');

        expect(mockDispatchAction).toHaveBeenCalledWith({
            action: 'add-payment-method',
        });
    });

    it('shows every method and adds one in place, instead of asking the host, when the screen around it does', async () => {
        const onViewAll = vi.fn();
        const onAdd = vi.fn();

        await getButtonByText(mountComponent({ onViewAll }), 'Manage').trigger('click');
        await getButtonByText(
            mountComponent({ paymentMethods: [], onAdd }),
            'Add payment method',
        ).trigger('click');

        expect(onViewAll).toHaveBeenCalledOnce();
        expect(onAdd).toHaveBeenCalledOnce();
        expect(mockDispatchAction).not.toHaveBeenCalled();
    });

    it('says no online payment methods are available, without an add button, when none can be added', () => {
        const wrapper = mount(CustomerPaymentMethods, {
            props: { isLoading: false, paymentMethods: [], hasNoPaymentMethodOptions: true },
            global: { stubs: { teleport: true } },
        });

        expect(wrapper.text()).toContain('No online payment methods are available.');
        expect(wrapper.text()).not.toContain('Add payment method');
    });

    it.each([
        { paymentMethods: [], hasNoPaymentMethodOptions: true, isShown: false },
        { paymentMethods: [], hasNoPaymentMethodOptions: false, isShown: false },
        { paymentMethods: [createPaymentMethod()], hasNoPaymentMethodOptions: true, isShown: true },
    ])(
        'offers Manage only with a method to manage: $isShown for $paymentMethods.length methods, no options $hasNoPaymentMethodOptions',
        ({ paymentMethods, hasNoPaymentMethodOptions, isShown }) => {
            const wrapper = mount(CustomerPaymentMethods, {
                props: {
                    isLoading: false,
                    paymentMethods,
                    hasNoPaymentMethodOptions,
                    onViewAll: vi.fn(),
                },
                global: { stubs: { teleport: true } },
            });

            expect(wrapper.text().includes('Manage')).toBe(isShown);
        },
    );

    it('leaves the card menus to the modal when the screen around it manages the methods', () => {
        const hidesOptions = (onViewAll?: () => void) =>
            mountComponent({ onViewAll })
                .findComponent({ name: 'PaymentMethodsList' })
                .props('hideOptions');

        expect(hidesOptions(vi.fn())).toBe(true);
        expect(hidesOptions()).toBe(false);
    });

    it('offers adding the first method from a link in its message when managed in place', async () => {
        const onAdd = vi.fn();
        const wrapper = mount(CustomerPaymentMethods, {
            props: { isLoading: false, paymentMethods: [], onViewAll: vi.fn(), onAdd },
            global: { stubs: { teleport: true } },
        });
        const message = wrapper.get('.sv-payment-methods__empty-message');

        expect(message.text()).toBe(
            "You don't have any payment methods yet, add a payment method.",
        );
        expect(wrapper.findAll('button').map((button) => button.text())).toEqual([
            'add a payment method',
        ]);

        await message.get('button').trigger('click');
        expect(onAdd).toHaveBeenCalledOnce();
    });

    it('links to all the methods when it leaves some out', async () => {
        const onViewAll = vi.fn();
        const wrapper = mount(CustomerPaymentMethods, {
            props: {
                isLoading: false,
                paymentMethods: [createPaymentMethod()],
                hasMorePaymentMethods: true,
                onViewAll,
            },
            global: { stubs: { teleport: true } },
        });
        const showAll = wrapper.get('.sv-payment-methods__show-more');

        expect(showAll.text()).toBe('Show all payment methods');

        await showAll.trigger('click');
        expect(onViewAll).toHaveBeenCalledOnce();
    });

    it('has no link to all the methods when the host hides View all', () => {
        const wrapper = mount(CustomerPaymentMethods, {
            props: {
                isLoading: false,
                paymentMethods: [createPaymentMethod()],
                hasMorePaymentMethods: true,
                configuration: { showViewAllButton: false },
                onViewAll: vi.fn(),
            },
            global: { stubs: { teleport: true } },
        });

        expect(wrapper.find('.sv-payment-methods__show-more').exists()).toBe(false);
    });

    it('has no link to all the methods when it shows every one', () => {
        const wrapper = mountComponent({ onViewAll: vi.fn() });

        expect(wrapper.find('.sv-payment-methods__show-more').exists()).toBe(false);
    });

    it('says the methods could not be read, rather than offering to add a first one', () => {
        const wrapper = mount(CustomerPaymentMethods, {
            props: { isLoading: false, paymentMethods: [], hasError: true },
            global: { stubs: { teleport: true } },
        });

        expect(wrapper.text()).toContain('Your saved payment methods could not be loaded');
        expect(wrapper.text()).not.toContain('Add payment method');
    });

    // A reload that fails leaves what was already read in place; hiding it would lose more.
    it('keeps the methods it has when a later read fails', () => {
        const wrapper = mount(CustomerPaymentMethods, {
            props: { isLoading: false, paymentMethods: [createPaymentMethod()], hasError: true },
            global: { stubs: { teleport: true } },
        });

        expect(wrapper.findComponent({ name: 'PaymentMethodStub' }).exists()).toBe(true);
        expect(wrapper.text()).not.toContain('Your saved payment methods could not be loaded');
    });

    it('keeps the options a partial configuration leaves out at their default', () => {
        const wrapper = mountComponent({
            paymentMethods: [],
            configuration: {
                maxItems: 5,
            },
        });

        expect(wrapper.text()).toContain('Add payment method');
        expect(wrapper.text()).toContain('View all');
    });
});
