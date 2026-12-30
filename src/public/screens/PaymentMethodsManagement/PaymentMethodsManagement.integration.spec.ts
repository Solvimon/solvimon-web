import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import type {
    CustomerPortalScope,
    Customer,
    PaymentMethod,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';
import PaymentMethodsManagement from './PaymentMethodsManagement.vue';
import PaymentMethodsList from '@/components/payments/PaymentMethodsList/PaymentMethodsList.vue';

// ─── Service mocks ────────────────────────────────────────────────────────────

const { mockSetDefaultPaymentMethod } = vi.hoisted(() => ({
    mockSetDefaultPaymentMethod: vi.fn().mockResolvedValue({ id: 'pm_1', is_default: true }),
}));

vi.mock('@/services/paymentMethods', () => ({
    createPaymentMethodsService: () => ({
        setDefaultPaymentMethod: mockSetDefaultPaymentMethod,
        getPaymentMethods: vi.fn().mockResolvedValue({ data: [] }),
        getPaymentMethodOptions: vi.fn().mockResolvedValue([]),
        tokenizePaymentMethod: vi.fn(),
    }),
}));

// ─── UI library mock ──────────────────────────────────────────────────────────

const scope = vi.hoisted(() => ({ current: undefined as CustomerPortalScope | undefined }));

vi.mock('@/composables/usePortalScope', async () => {
    const { isGranted } = await import('@/scopes');
    return {
        usePortalScope: () => ({
            isGranted: (check: Parameters<typeof isGranted>[1]) => isGranted(scope.current, check),
        }),
    };
});

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        PaymentMethod: defineComponent({
            name: 'PaymentMethodStub',
            props: ['paymentMethod', 'options'],
            setup(props) {
                return () =>
                    h(
                        'div',
                        { 'data-testid': 'payment-method-stub' },
                        (props as { paymentMethod?: { id?: string } }).paymentMethod?.id,
                    );
            },
        }),
        ContextMenu: defineComponent({
            name: 'ContextMenuStub',
            props: ['items'],
            template: '<div data-testid="context-menu-stub" />',
        }),
        Modal: defineComponent({
            name: 'ModalStub',
            props: ['showModal', 'title', 'confirmButtonText', 'cancelButtonText', 'isLoading'],
            emits: ['confirm', 'close'],
            template: '<div data-testid="modal-stub"><slot name="body" /></div>',
        }),
    });
});

// ─── Component stubs ──────────────────────────────────────────────────────────

vi.mock('@/components/payments/PaymentMethodsLoadFailedNotice.vue', () => ({
    default: defineComponent({
        name: 'PaymentMethodsLoadFailedNoticeStub',
        setup: () => () => h('div', { 'data-testid': 'load-failed-stub' }),
    }),
}));

vi.mock('@/public/components/PaymentMethodForm/PaymentMethodForm.vue', () => ({
    default: defineComponent({
        name: 'PaymentMethodFormStub',
        emits: ['success', 'failure'],
        template: '<div data-testid="payment-method-form" />',
    }),
}));

// ─── Test fixtures ────────────────────────────────────────────────────────────

const mockCustomer = {
    id: 'cus_123',
    email: 'test@example.com',
    reference: 'CUS-001',
    type: 'INDIVIDUAL',
} as unknown as Customer;

const createPaymentMethod = (overrides: Partial<PaymentMethod> = {}) =>
    ({
        id: 'pm_1',
        is_default: true,
        type: 'CARD',
        card: { brand: 'visa', last4: '4242', expiration_month: 12, expiration_year: 2030 },
        ...overrides,
    }) as unknown as PaymentMethod;

const mockPaymentMethodOptions: PaymentMethodOptionsResponse = [];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const mountComponent = (props: Record<string, unknown> = {}) =>
    mount(PaymentMethodsManagement, {
        props: {
            isLoading: false,
            customer: mockCustomer,
            paymentMethods: [createPaymentMethod()],
            paymentMethodOptions: mockPaymentMethodOptions,
            ...props,
        },
        global: { stubs: { teleport: true } },
    });

/** Whether an element renders before the list, which is what decides where a short screen opens. */
const isAboveTheList = (wrapper: ReturnType<typeof mountComponent>, element: Element) => {
    const list = wrapper.findComponent(PaymentMethodsList).element;

    return Boolean(element.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING);
};

const isFormAboveTheList = (wrapper: ReturnType<typeof mountComponent>) =>
    isAboveTheList(wrapper, wrapper.find('[data-testid="payment-method-form"]').element);

const getButtonByText = (wrapper: ReturnType<typeof mountComponent>, label: string) => {
    const button = wrapper.findAll('button').find((b) => b.text() === label);
    expect(button, `Button "${label}" not found`).toBeDefined();
    return button!;
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('PaymentMethodsManagement', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders a card for each payment method', () => {
        const wrapper = mountComponent({
            paymentMethods: [
                createPaymentMethod({ id: 'pm_1' }),
                createPaymentMethod({ id: 'pm_2' }),
            ],
        });

        expect(wrapper.findAll('[data-testid="payment-method-stub"]')).toHaveLength(2);
    });

    it('renders no cards when the payment methods list is empty', () => {
        const wrapper = mountComponent({ paymentMethods: [] });

        expect(wrapper.findAll('[data-testid="payment-method-stub"]')).toHaveLength(0);
    });

    it('says the methods could not be read, rather than showing none', () => {
        const wrapper = mountComponent({ paymentMethods: [], hasPaymentMethodsError: true });

        expect(wrapper.find('[data-testid="load-failed-stub"]').exists()).toBe(true);
        // Only reading them failed, so adding one is still offered.
        expect(wrapper.text()).toContain('Add payment method');
    });

    // A reload that fails leaves what was already read in place; hiding it would lose more.
    it('keeps the methods it has when a later read fails', () => {
        const wrapper = mountComponent({
            paymentMethods: [createPaymentMethod({ id: 'pm_1' })],
            hasPaymentMethodsError: true,
        });

        expect(wrapper.findAll('[data-testid="payment-method-stub"]')).toHaveLength(1);
        expect(wrapper.find('[data-testid="load-failed-stub"]').exists()).toBe(false);
    });

    it('shows the "Add payment method" button by default', () => {
        const wrapper = mountComponent();

        expect(wrapper.text()).toContain('Add payment method');
    });

    it('shows the payment method form when "Add payment method" is clicked', async () => {
        const wrapper = mountComponent();

        expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);

        await getButtonByText(wrapper, 'Add payment method').trigger('click');

        expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(true);
    });

    // The customer scrolled to that button, so the form opens where they already are.
    it('opens the form under the list when the customer asks for it', async () => {
        const wrapper = mountComponent();

        await getButtonByText(wrapper, 'Add payment method').trigger('click');

        expect(isFormAboveTheList(wrapper)).toBe(false);
    });

    it('shows "Cancel" and hides "Add payment method" while the form is open', async () => {
        const wrapper = mountComponent();

        await getButtonByText(wrapper, 'Add payment method').trigger('click');

        expect(wrapper.text()).not.toContain('Add payment method');
        expect(wrapper.text()).toContain('Cancel');
    });

    it('hides the form and shows the button again when "Cancel" is clicked', async () => {
        const wrapper = mountComponent();

        await getButtonByText(wrapper, 'Add payment method').trigger('click');
        await getButtonByText(wrapper, 'Cancel').trigger('click');

        expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);
        expect(wrapper.text()).toContain('Add payment method');
    });

    // Only the form confirms a method that went through 3DS; left closed, the return was dropped.
    describe('coming back from a gateway redirect', () => {
        afterEach(() => window.history.replaceState(null, '', '/'));

        const returnFromGateway = () =>
            window.history.replaceState(
                null,
                '',
                '/?payment_acceptor_id=paya_1&redirectResult=res_1&solvimon_intent=TOKENIZE',
            );

        it('opens the form so it can confirm the method', () => {
            returnFromGateway();

            const wrapper = mountComponent();

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(true);
        });

        // The page comes back at the top, so a confirmation under a list of several methods is one
        // the customer would have to go looking for.
        it('opens it above the list, where the page is restored', () => {
            returnFromGateway();

            expect(isFormAboveTheList(mountComponent())).toBe(true);
        });

        it('keeps the form closed on an ordinary visit', () => {
            const wrapper = mountComponent();

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);
        });

        // The confirmation is the first the customer sees of a method they authorised minutes ago
        // at their bank, and it lands a second after the page comes back.
        it('leaves the confirmation up for the customer to read, and to close', async () => {
            returnFromGateway();
            const wrapper = mountComponent();

            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(true);
            expect(wrapper.text()).toContain('Done');

            await getButtonByText(wrapper, 'Done').trigger('click');

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);
            expect(wrapper.text()).toContain('Add payment method');
        });

        // A return from before `solvimon_intent` existed is still this screen's to confirm.
        it('offers Cancel rather than Done while nothing is stored yet', () => {
            window.history.replaceState(
                null,
                '',
                '/?payment_acceptor_id=paya_1&redirectResult=res_1',
            );
            const wrapper = mountComponent();

            expect(wrapper.text()).toContain('Cancel');
            expect(wrapper.text()).not.toContain('Done');
        });

        // The return is answered once; what the customer adds afterwards is an ordinary add.
        it('is adding again once the gateway turns the return down', async () => {
            returnFromGateway();
            const wrapper = mountComponent();

            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('failure', 'refused');
            await nextTick();
            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);
        });

        // A confirmation at the top whose only action is under the list leaves the customer
        // scrolling past every stored method to dismiss what they came back to read.
        it('keeps the action that closes it beside the confirmation', async () => {
            returnFromGateway();
            const wrapper = mountComponent({
                paymentMethods: [
                    createPaymentMethod({ id: 'pm_1' }),
                    createPaymentMethod({ id: 'pm_2' }),
                ],
            });

            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();

            expect(isAboveTheList(wrapper, getButtonByText(wrapper, 'Done').element)).toBe(true);
        });

        it('keeps Cancel beside a form that is still waiting on the gateway', () => {
            returnFromGateway();
            const wrapper = mountComponent();

            expect(isAboveTheList(wrapper, getButtonByText(wrapper, 'Cancel').element)).toBe(true);
        });

        it('opens an ordinary add under the list again once the confirmation is closed', async () => {
            returnFromGateway();
            const wrapper = mountComponent();
            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();
            await getButtonByText(wrapper, 'Done').trigger('click');

            await getButtonByText(wrapper, 'Add payment method').trigger('click');

            expect(isFormAboveTheList(wrapper)).toBe(false);
        });

        it('opens under the list again when a refused return ends in an ordinary add', async () => {
            returnFromGateway();
            const wrapper = mountComponent();
            const form = () => wrapper.findComponent({ name: 'PaymentMethodFormStub' });

            form().vm.$emit('failure', 'refused');
            await nextTick();
            form().vm.$emit('success');
            await nextTick();
            await getButtonByText(wrapper, 'Add payment method').trigger('click');

            expect(isFormAboveTheList(wrapper)).toBe(false);
        });

        it('closes the form on a method added after the confirmation', async () => {
            returnFromGateway();
            const wrapper = mountComponent();
            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();
            await getButtonByText(wrapper, 'Done').trigger('click');

            await getButtonByText(wrapper, 'Add payment method').trigger('click');
            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);
            expect(wrapper.text()).toContain('Add payment method');
        });
    });

    describe('once a payment method is added', () => {
        const addPaymentMethod = async (wrapper: ReturnType<typeof mountComponent>) => {
            await getButtonByText(wrapper, 'Add payment method').trigger('click');
            wrapper.findComponent({ name: 'PaymentMethodFormStub' }).vm.$emit('success');
            await nextTick();
        };

        // The method now in the list is the confirmation; a spent form below it is not.
        it('closes the form', async () => {
            const wrapper = mountComponent();

            await addPaymentMethod(wrapper);

            expect(wrapper.find('[data-testid="payment-method-form"]').exists()).toBe(false);
            expect(wrapper.text()).toContain('Add payment method');
        });

        it('asks the host to reload the list', async () => {
            const wrapper = mountComponent();

            await addPaymentMethod(wrapper);

            expect(wrapper.emitted('added')).toHaveLength(1);
        });
    });

    it('emits "set-default" when the payment methods list signals a default was set', async () => {
        const wrapper = mountComponent();

        wrapper.findComponent(PaymentMethodsList).vm.$emit('set-default', createPaymentMethod());
        await nextTick();

        expect(wrapper.emitted('set-default')).toHaveLength(1);
    });
});

describe("PaymentMethodsManagement — the portal_url's scope", () => {
    afterEach(() => {
        scope.current = undefined;
    });

    it('offers adding a method only when it may store one', () => {
        const hasAddButton = () => mountComponent().text().includes('Add payment method');
        expect(hasAddButton()).toBe(true);

        scope.current = { payment_method: { view_list: {} } };
        expect(hasAddButton()).toBe(false);
    });
});
