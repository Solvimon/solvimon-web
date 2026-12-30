import { mount } from '@vue/test-utils';
import { Comment, defineComponent, Fragment, h, nextTick, ref, type Ref, isVNode } from 'vue';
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
            props: {
                customer: Object,
                paymentMethodOptions: Object,
                hasOptionsHiddenByScope: Boolean,
                isActive: Boolean,
            },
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
                noBackdropClose: Boolean,
            },
            setup(props, { slots }) {
                // As `renderSlot` does: a footer slot that renders no element is not an empty
                // footer — the modal draws its own pair in its place.
                // Vue's own rule, which recurses: a fragment counts only for what is inside it,
                // so a `v-if` that is false leaves a comment and the slot reads as empty.
                const hasContent = (nodes: unknown[]): boolean =>
                    nodes.some((node) => {
                        if (!isVNode(node)) return false;
                        if (node.type === Comment) return false;
                        if (node.type === Fragment) {
                            return Array.isArray(node.children) && hasContent(node.children);
                        }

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

const mountShell = (options: { withFooter?: boolean } = {}) =>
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
        slots:
            options.withFooter === false
                ? {}
                : { footer: () => h('button', { class: 'host-action' }, 'Pay now') },
    });

const modalOf = (wrapper: ReturnType<typeof mountShell>) =>
    wrapper.findComponent({ name: 'ModalStub' });

describe('OnDemandPaymentModalShell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        paneState.isSaving.value = false;
        paneState.isAwaitingCustomer.value = false;
    });

    it('tells the pane that the scope hides options', async () => {
        const wrapper = mountShell();
        await wrapper.setProps({ hasOptionsHiddenByScope: true });

        expect(
            wrapper
                .findComponent({ name: 'AddPaymentMethodPane' })
                .props('hasOptionsHiddenByScope'),
        ).toBe(true);
    });

    it('covers the dialog while the gateway is working on the save', async () => {
        const wrapper = mountShell();
        await wrapper.setProps({ isPending: true });

        expect(modalOf(wrapper).props('isLoading')).toBe(true);
    });

    // A 3DS challenge or a QR code is drawn inside the pane, and the cover swallows the clicks.
    it('lifts the cover while the gateway waits on the customer', async () => {
        const wrapper = mountShell();
        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        expect(modalOf(wrapper).props('isLoading')).toBe(false);
    });

    // The host's cancel is refused for as long as its save is out, which is the whole of this
    // state, so the way out is an event of its own.
    it('offers a way out while the gateway waits, in place of the actions that are refused', async () => {
        const wrapper = mountShell();
        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        expect(modalOf(wrapper).props('noCloseButton')).toBe(true);
        expect(wrapper.find('.host-action').exists()).toBe(false);
        expect(wrapper.find('.modal__own-actions').exists()).toBe(false);

        await wrapper.find('.sv-on-demand-modal__abandon').trigger('click');

        expect(wrapper.emitted('abandon')).toHaveLength(1);
        expect(wrapper.emitted('cancel')).toBeUndefined();
    });

    // Three of the four hosts fill no footer while adding a method, so the modal would draw its
    // own pair there — which the way out has to stand in for just the same.
    it("stands in for the modal's own actions when the host fills no footer", async () => {
        const wrapper = mountShell({ withFooter: false });
        expect(wrapper.find('.modal__own-actions').exists()).toBe(true);

        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        expect(wrapper.find('.modal__own-actions').exists()).toBe(false);
        expect(wrapper.find('.sv-on-demand-modal__abandon').exists()).toBe(true);
    });

    // `no-click-away` guards only Escape; the backdrop has a prop of its own.
    it('does not let the backdrop drop a save that is out', async () => {
        const wrapper = mountShell();
        expect(modalOf(wrapper).props('noBackdropClose')).toBe(false);

        paneState.isSaving.value = true;
        await nextTick();

        expect(modalOf(wrapper).props('noBackdropClose')).toBe(true);
    });

    it('covers the dialog again once the gateway takes the answer', async () => {
        const wrapper = mountShell();
        paneState.isAwaitingCustomer.value = true;
        await wrapper.setProps({ isPending: true });

        paneState.isSaving.value = false;
        paneState.isAwaitingCustomer.value = false;
        await nextTick();

        expect(modalOf(wrapper).props('isLoading')).toBe(true);
    });
});
