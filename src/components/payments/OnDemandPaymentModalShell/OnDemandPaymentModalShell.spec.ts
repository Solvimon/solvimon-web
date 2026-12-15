import { mount } from '@vue/test-utils';
import { defineComponent, h, ref, type Ref } from 'vue';
import OnDemandPaymentModalShell from './OnDemandPaymentModalShell.vue';

const { paneState } = vi.hoisted(() => ({
    /** Stands in for the pane's own state. Refs, as the real pane's are, so a toggle re-renders. */
    paneState: {} as { isSaving: Ref<boolean>; isAwaitingCustomer: Ref<boolean> },
}));

// Starts a payment gateway; its own spec covers storing the method.
vi.mock('@/components/payments/AddPaymentMethodPane/AddPaymentMethodPane.vue', () => {
    // Made here rather than in `setup`, so a test can set them before the first mount.
    paneState.isSaving = ref(false);
    paneState.isAwaitingCustomer = ref(false);

    return {
        default: defineComponent({
            name: 'AddPaymentMethodPane',
            props: { customer: Object, paymentMethodOptions: Object, isActive: Boolean },
            setup(_, { expose }) {
                expose({ submit: vi.fn(), ...paneState });

                return () => h('div', { 'data-testid': 'pane-stub' });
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
                cancelButtonText: String,
                confirmButtonText: String,
                isLoading: Boolean,
                noCloseButton: Boolean,
            },
            setup(props, { slots }) {
                // The real modal draws its own two buttons only for a caller that fills no footer.
                return () =>
                    h('div', [
                        slots.body?.(),
                        slots.footer
                            ? h('div', { class: 'modal__footer' }, slots.footer())
                            : h('div', { class: 'modal__own-actions' }, [
                                  props.cancelButtonText,
                                  props.confirmButtonText,
                              ]),
                    ]);
            },
        }),
    });
});

const mountShell = () =>
    mount(OnDemandPaymentModalShell, {
        props: {
            showModal: true,
            title: 'Top up',
            cancelButtonText: 'Cancel',
            confirmButtonText: 'Pay',
            isPending: false,
            panes: ['amount', 'add-method'],
            step: 'add-method',
            addPaymentMethodPane: 'add-method',
        },
        slots: { footer: () => h('button', { class: 'host-action' }, 'Pay now') },
    });

const modalOf = (wrapper: ReturnType<typeof mountShell>) =>
    wrapper.findComponent({ name: 'ModalStub' });

describe('OnDemandPaymentModalShell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        paneState.isSaving.value = false;
        paneState.isAwaitingCustomer.value = false;
    });

    it('covers the dialog while the gateway is working on the save', async () => {
        const wrapper = mountShell();
        await wrapper.setProps({ isPending: true });

        expect(modalOf(wrapper).props('isLoading')).toBe(true);
        expect(wrapper.find('.host-action').exists()).toBe(true);
    });

    // A 3DS challenge or a QR code is drawn inside the pane, and the cover swallows the clicks.
    it('stands back entirely while the gateway waits on the customer', async () => {
        const wrapper = mountShell();
        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        expect(modalOf(wrapper).props('isLoading')).toBe(false);
        expect(modalOf(wrapper).props('noCloseButton')).toBe(true);
        // Neither the host's actions nor the dialog's own: both would be refused until it is
        // answered, so the footer is filled and empty rather than left to the modal.
        expect(wrapper.find('.host-action').exists()).toBe(false);
        expect(wrapper.find('.modal__own-actions').exists()).toBe(false);
    });

    it('offers its actions again once the gateway takes the answer', async () => {
        const wrapper = mountShell();
        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        paneState.isAwaitingCustomer.value = false;
        await wrapper.setProps({ subTitle: 'refresh' });

        expect(modalOf(wrapper).props('isLoading')).toBe(true);
        expect(modalOf(wrapper).props('noCloseButton')).toBe(false);
        expect(wrapper.find('.host-action').exists()).toBe(true);
    });
});
