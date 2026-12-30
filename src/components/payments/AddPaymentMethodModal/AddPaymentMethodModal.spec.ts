import { flushPromises, mount } from '@vue/test-utils';
import { Comment, defineComponent, Fragment, h, ref, type Ref, isVNode } from 'vue';
import type { Customer, PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import AddPaymentMethodModal from './AddPaymentMethodModal.vue';

const { mockUseOptions, mockSubmit, paneState } = vi.hoisted(() => ({
    mockUseOptions: vi.fn(),
    mockSubmit: vi.fn(),
    /** Stands in for the pane's own state. Refs, as the real pane's are, so a toggle re-renders. */
    paneState: {} as {
        isSaving: Ref<boolean>;
        isAwaitingCustomer: Ref<boolean>;
        isCompleted: Ref<boolean>;
    },
}));

vi.mock('@/composables/useCustomerPaymentMethodOptions', () => ({
    useCustomerPaymentMethodOptions: mockUseOptions,
}));

// Starts a payment gateway; its own spec covers storing the method.
vi.mock('@/components/payments/AddPaymentMethodPane/AddPaymentMethodPane.vue', () => {
    // Made here rather than in `setup`, so a test can set them before the first mount.
    paneState.isSaving = ref(false);
    paneState.isAwaitingCustomer = ref(false);
    paneState.isCompleted = ref(false);

    return {
        default: defineComponent({
            name: 'AddPaymentMethodPane',
            props: {
                customer: Object,
                paymentMethodOptions: Array,
                hasOptionsHiddenByScope: Boolean,
                isLoading: Boolean,
                isActive: Boolean,
            },
            emits: ['success', 'failure'],
            setup(_, { expose }) {
                expose({
                    submit: mockSubmit,
                    isSaving: paneState.isSaving,
                    isAwaitingCustomer: paneState.isAwaitingCustomer,
                    isCompleted: paneState.isCompleted,
                });
                return () => h('div', { class: 'add-payment-method-pane-stub' });
            },
        }),
    };
});

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        Modal: defineComponent({
            name: 'ModalStub',
            props: {
                showModal: Boolean,
                title: String,
                subTitle: String,
                confirmButtonText: String,
                cancelButtonText: String,
                isLoading: Boolean,
                noCloseButton: Boolean,
                noBackdropClose: Boolean,
            },
            emits: ['confirm', 'close'],
            setup(props, { slots, emit }) {
                // Vue's own rule, which recurses: a footer slot that renders no element is not an
                // empty footer — the modal draws its own pair in its place.
                const hasContent = (nodes: unknown[]): boolean =>
                    nodes.some((node) => {
                        if (!isVNode(node)) return false;
                        if (node.type === Comment) return false;
                        if (node.type === Fragment) {
                            return Array.isArray(node.children) && hasContent(node.children);
                        }

                        return true;
                    });

                const footer = () => {
                    const rendered = slots.footer?.() ?? [];

                    return hasContent(rendered)
                        ? [h('div', { class: 'modal__footer' }, rendered)]
                        : [
                              h(
                                  'button',
                                  { class: 'modal__confirm', onClick: () => emit('confirm') },
                                  props.confirmButtonText,
                              ),
                              h(
                                  'button',
                                  { class: 'modal__cancel', onClick: () => emit('close') },
                                  props.cancelButtonText,
                              ),
                          ];
                };

                return () =>
                    props.showModal
                        ? h('div', { class: 'modal' }, [
                              h('h1', { class: 'modal__title' }, props.title),
                              h('p', { class: 'modal__subtitle' }, props.subTitle),
                              h('div', { class: 'modal__body' }, slots.body?.()),
                              ...footer(),
                          ])
                        : null;
            },
        }),
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            setup: (props) => () => h('div', { class: 'error-notification-stub' }, props.title),
        }),
    });
});

const customer = { id: 'cus_1', type: 'INDIVIDUAL' } as unknown as Customer;

const option = (acceptorId: string) => ({ payment_acceptor: { id: acceptorId } });

const options = [
    option('paya_subscription'),
    option('paya_other'),
] as unknown as PaymentMethodOptionsResponse;

const mountComponent = (props: Record<string, unknown> = {}) =>
    mount(AddPaymentMethodModal, {
        props: { showModal: true, customer, ...props },
    });

describe('AddPaymentMethodModal', () => {
    let onError: ((error: unknown) => void) | undefined;

    beforeEach(() => {
        vi.clearAllMocks();
        paneState.isSaving.value = false;
        paneState.isAwaitingCustomer.value = false;
        paneState.isCompleted.value = false;
        onError = undefined;
        mockUseOptions.mockImplementation((args: { onError?: (error: unknown) => void }) => {
            onError = args.onError;
            return {
                settledOptions: ref(options),
                optionsHiddenByScope: ref([]),
                isPending: ref(false),
            };
        });
    });

    const pane = (wrapper: ReturnType<typeof mountComponent>) =>
        wrapper.findComponent({ name: 'AddPaymentMethodPane' });

    it('asks for a method to store, with what it is for underneath', () => {
        const wrapper = mountComponent({
            subTitle: 'Add a payment method to pay for your subscription.',
        });

        expect(wrapper.find('.modal__title').text()).toBe('Add payment method');
        expect(wrapper.find('.modal__subtitle').text()).toBe(
            'Add a payment method to pay for your subscription.',
        );
        expect(wrapper.find('.modal__confirm').text()).toBe('Save payment method');
    });

    it('falls back to a generic line when the host says nothing about what it is for', () => {
        const wrapper = mountComponent();

        expect(wrapper.find('.modal__subtitle').text()).toBe('Add a new payment method.');
    });

    it('offers the ways the customer can pay', () => {
        const wrapper = mountComponent();

        expect(pane(wrapper).props('customer')).toEqual(customer);
        expect(pane(wrapper).props('paymentMethodOptions')).toEqual(options);
    });

    it('offers only the ways a subscription accepts, when it is for one', () => {
        const wrapper = mountComponent({
            subscription: { id: 'ppsu_1', payment_acceptor_ids: ['paya_subscription'] },
        });

        expect(pane(wrapper).props('paymentMethodOptions')).toEqual([option('paya_subscription')]);
        expect(mockUseOptions).toHaveBeenCalledWith(
            expect.objectContaining({
                subscriptionId: expect.objectContaining({ value: 'ppsu_1' }),
            }),
        );
    });

    it('blames the scope only for hidden options the subscription accepts', () => {
        mockUseOptions.mockReturnValue({
            settledOptions: ref([]),
            optionsHiddenByScope: ref([option('paya_other')]),
            isPending: ref(false),
        });
        const isBlamed = (acceptorId: string) =>
            pane(
                mountComponent({
                    subscription: { id: 'ppsu_1', payment_acceptor_ids: [acceptorId] },
                }),
            ).props('hasOptionsHiddenByScope');

        expect(isBlamed('paya_other')).toBe(true);
        expect(isBlamed('paya_subscription')).toBe(false);
        expect(pane(mountComponent()).props('hasOptionsHiddenByScope')).toBe(true);
    });

    it('saves through the form when the customer confirms', async () => {
        const wrapper = mountComponent();

        await wrapper.find('.modal__confirm').trigger('click');

        expect(mockSubmit).toHaveBeenCalledTimes(1);
    });

    it('reports a stored method, so the host can pick it up', async () => {
        const wrapper = mountComponent();

        pane(wrapper).vm.$emit('success');
        await flushPromises();

        expect(wrapper.emitted('stored')).toHaveLength(1);
    });

    it('reports a refused method, so a host confirming a return can settle it', async () => {
        const wrapper = mountComponent();
        const error = new Error('Refused');

        pane(wrapper).vm.$emit('failure', error);
        await flushPromises();

        expect(wrapper.emitted('payment-failed')).toEqual([[error]]);
    });

    it('closes when the customer cancels', async () => {
        const wrapper = mountComponent();

        await wrapper.find('.modal__cancel').trigger('click');

        expect(wrapper.emitted('close')).toHaveLength(1);
    });

    // The gateway owns the save once it is out, so leaving would abandon it half done.
    it('stays open while a save is in flight', async () => {
        const wrapper = mountComponent();
        paneState.isSaving.value = true;
        await wrapper.setProps({ subTitle: 'refresh' });

        await wrapper.find('.modal__cancel').trigger('click');

        expect(wrapper.emitted('close')).toBeUndefined();
    });

    describe('the cover over the dialog', () => {
        const cover = async (wrapper: ReturnType<typeof mountComponent>) => {
            await wrapper.setProps({ subTitle: 'refresh' });

            return wrapper.findComponent({ name: 'ModalStub' }).props('isLoading');
        };

        it('covers the dialog while the gateway is working on the save', async () => {
            const wrapper = mountComponent();
            paneState.isSaving.value = true;

            expect(await cover(wrapper)).toBe(true);
        });

        // A 3DS challenge or a QR code is drawn inside the form, and the cover swallows the clicks.
        it('lifts while the gateway waits on the customer', async () => {
            const wrapper = mountComponent();
            paneState.isSaving.value = true;
            paneState.isAwaitingCustomer.value = true;

            expect(await cover(wrapper)).toBe(false);
        });

        it('covers again once the gateway takes the answer', async () => {
            const wrapper = mountComponent();
            paneState.isSaving.value = true;
            paneState.isAwaitingCustomer.value = true;
            expect(await cover(wrapper)).toBe(false);

            paneState.isAwaitingCustomer.value = false;

            expect(await cover(wrapper)).toBe(true);
        });

        // A Save would be refused until the challenge is answered, and the X is gone — so the one
        // action left is the way out, which a footer rendering nothing would not have given.
        // `no-click-away` guards only Escape; the backdrop has a prop of its own, and without it a
        // stray click beside the dialog would drop a save the gateway is still working on.
        it('does not let the backdrop drop a save that is out', async () => {
            const wrapper = mountComponent();
            paneState.isSaving.value = true;
            await wrapper.setProps({ subTitle: 'refresh' });

            expect(wrapper.findComponent({ name: 'ModalStub' }).props('noBackdropClose')).toBe(
                true,
            );

            paneState.isAwaitingCustomer.value = true;
            await wrapper.setProps({ subTitle: 'again' });

            // Still out, challenge or not: only the action the customer presses abandons it.
            expect(wrapper.findComponent({ name: 'ModalStub' }).props('noBackdropClose')).toBe(
                true,
            );
        });

        it('offers one way out while the gateway waits on the customer', async () => {
            const wrapper = mountComponent();
            paneState.isSaving.value = true;
            paneState.isAwaitingCustomer.value = true;
            await wrapper.setProps({ subTitle: 'refresh' });

            expect(wrapper.findComponent({ name: 'ModalStub' }).props('noCloseButton')).toBe(true);
            expect(wrapper.find('.modal__confirm').exists()).toBe(false);

            await wrapper.find('.sv-add-payment-method-modal__abandon').trigger('click');

            expect(wrapper.emitted('close')).toHaveLength(1);
        });
    });

    // Save had nothing left to save, and Cancel read as undoing what the gateway had just done.
    describe('once the gateway has confirmed the method', () => {
        const completed = async () => {
            const wrapper = mountComponent();
            paneState.isCompleted.value = true;
            await wrapper.setProps({ subTitle: 'refresh' });

            return wrapper;
        };

        it('offers leaving it rather than saving what is already stored', async () => {
            const wrapper = await completed();

            expect(wrapper.find('.modal__confirm').exists()).toBe(false);
            expect(wrapper.find('.sv-add-payment-method-modal__done').text()).toBe('Done');
        });

        it('closes on that one action', async () => {
            const wrapper = await completed();

            await wrapper.find('.sv-add-payment-method-modal__done').trigger('click');

            expect(wrapper.emitted('close')).toHaveLength(1);
        });
    });

    it('keeps Save and Cancel while the form is still a form', () => {
        const wrapper = mountComponent();

        expect(wrapper.find('.modal__confirm').text()).toBe('Save payment method');
        expect(wrapper.find('.modal__cancel').text()).toBe('Cancel');
    });

    it('says so when the ways to pay cannot be loaded', async () => {
        const wrapper = mountComponent();

        onError?.(new Error('down'));
        await flushPromises();

        expect(wrapper.find('.error-notification-stub').exists()).toBe(true);
        expect(pane(wrapper).exists()).toBe(false);
    });
});
