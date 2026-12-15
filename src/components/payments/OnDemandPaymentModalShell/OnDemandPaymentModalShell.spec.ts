import { mount } from '@vue/test-utils';
import { Comment, defineComponent, Fragment, h, ref, type Ref, type VNode } from 'vue';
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
                // As `renderSlot` does: a footer slot that renders no element is not an empty
                // footer — the modal draws its own pair in its place.
                // Vue's own rule, which recurses: a fragment counts only for what is inside it,
                // so a `v-if` that is false leaves a comment and the slot reads as empty.
                const hasContent = (nodes: VNode[]): boolean =>
                    nodes.some((node) => {
                        if (node.type === Comment) return false;
                        if (node.type === Fragment) return hasContent(node.children as VNode[]);

                        return true;
                    });

                const footerContent = () => {
                    const rendered = slots.footer?.() ?? [];

                    return hasContent(rendered)
                        ? h('div', { class: 'modal__footer' }, rendered)
                        : h('div', { class: 'modal__own-actions' }, [
                              props.cancelButtonText,
                              props.confirmButtonText,
                          ]);
                };

                return () => h('div', [slots.body?.(), footerContent()]);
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
        // Neither the host's actions nor the dialog's own pair, which a confirm among them would
        // be refused until the challenge is answered.
        expect(wrapper.find('.host-action').exists()).toBe(false);
        expect(wrapper.find('.modal__own-actions').exists()).toBe(false);
    });

    // Never an empty footer: the modal draws its own pair in place of one that renders nothing,
    // and with the close button gone this is the only way out of a challenge nothing answers for.
    it('leaves one way out while the gateway waits on the customer', async () => {
        const wrapper = mountShell();
        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        const abandon = wrapper.find('.sv-on-demand-modal__abandon');
        expect(abandon.exists()).toBe(true);

        await abandon.trigger('click');

        expect(wrapper.emitted('cancel')).toHaveLength(1);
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
