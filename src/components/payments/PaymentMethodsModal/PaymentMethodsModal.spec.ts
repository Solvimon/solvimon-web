import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import type {
    Customer,
    PaymentMethod,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';
import PaymentMethodsModal from './PaymentMethodsModal.vue';
import type { PaymentMethodsModalStep } from './PaymentMethodsModal.types';

const { mockSubmit, optionsState } = vi.hoisted(() => ({
    mockSubmit: vi.fn(),
    optionsState: {
        options: [{ type: 'CARD' }] as unknown[],
        isOpen: undefined as { value: boolean } | undefined,
    },
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

vi.mock('@/composables/useCustomerPaymentMethodOptions', async () => {
    const { ref } = await import('vue');
    return {
        useCustomerPaymentMethodOptions: ({ isOpen }: { isOpen: { value: boolean } }) => {
            optionsState.isOpen = isOpen;
            return {
                settledOptions: ref(optionsState.options),
                hasOptionsHiddenByScope: ref(true),
                isPending: ref(false),
                hasNoOptions: ref(optionsState.options.length === 0),
            };
        },
    };
});

vi.mock('@/components/payments/PaymentMethodsList/PaymentMethodsList.vue', () => ({
    default: defineComponent({
        name: 'PaymentMethodsListStub',
        emits: ['set-default', 'delete'],
        template: '<ul class="list-stub" />',
    }),
}));

vi.mock('@/components/payments/OnDemandPaymentModalShell/OnDemandPaymentModalShell.vue', () => ({
    default: defineComponent({
        name: 'OnDemandPaymentModalShellStub',
        props: {
            showModal: Boolean,
            step: String,
            title: String,
            cancelButtonText: String,
            confirmButtonText: String,
            noBottomSpacing: Boolean,
            paymentMethodOptions: Array,
            hasOptionsHiddenByScope: Boolean,
        },
        emits: ['confirm', 'cancel', 'payment-success', 'payment-failed'],
        setup: (_, { expose }) => expose({ submit: mockSubmit, isSaving: false }),
        template: `<div v-if="showModal" role="dialog" :data-step="step" :aria-label="title">
            <div v-if="step === 'LIST'"><slot name="LIST" /></div>
            <slot v-if="$slots.footer" name="footer" />
            <template v-else>
                <button data-testid="confirm" @click="$emit('confirm')">{{ confirmButtonText }}</button>
                <button data-testid="cancel" @click="$emit('cancel')">{{ cancelButtonText }}</button>
            </template>
        </div>`,
    }),
}));

const mountModal = (
    start?: PaymentMethodsModalStep,
    paymentMethods = [{ id: 'pame_1' }] as PaymentMethod[],
    closeOnSuccess?: boolean,
) =>
    mount(PaymentMethodsModal, {
        props: {
            showModal: true,
            start,
            closeOnSuccess,
            customer: { id: 'cus_1' } as Customer,
            paymentMethods,
        },
    });

const shell = (wrapper: ReturnType<typeof mountModal>) =>
    wrapper.findComponent({ name: 'OnDemandPaymentModalShellStub' });

describe('PaymentMethodsModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        optionsState.options = [{ type: 'CARD' }];
    });

    it('lists the payment methods, and closes from the list with one button', async () => {
        const wrapper = mountModal();

        expect(shell(wrapper).props('step')).toBe('LIST');
        expect(wrapper.find('.list-stub').exists()).toBe(true);
        expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(false);

        await wrapper.find('.sv-payment-methods-modal__close').trigger('click');

        expect(wrapper.emitted('close')).toHaveLength(1);
    });

    it('takes whether the scope hides options from whoever looked them up', async () => {
        const wrapper = mountModal();
        expect(shell(wrapper).props('hasOptionsHiddenByScope')).toBe(true);

        await wrapper.setProps({ paymentMethodOptions: [], hasOptionsHiddenByScope: false });
        expect(shell(wrapper).props('hasOptionsHiddenByScope')).toBe(false);

        await wrapper.setProps({ hasOptionsHiddenByScope: true });
        expect(shell(wrapper).props('hasOptionsHiddenByScope')).toBe(true);
    });

    it('ends the list on its add link, keeping the space below the add pane', async () => {
        const wrapper = mountModal();

        expect(shell(wrapper).props('noBottomSpacing')).toBe(true);

        await wrapper.find('.sv-payment-methods-modal__add').trigger('click');
        expect(shell(wrapper).props('noBottomSpacing')).toBe(false);
    });

    it('adds a method from the list, saving it from the footer, and goes back to the list', async () => {
        const wrapper = mountModal();

        await wrapper.find('.sv-payment-methods-modal__add').trigger('click');
        expect(shell(wrapper).props('step')).toBe('ADD_PAYMENT_METHOD');
        expect(wrapper.find('[data-testid="cancel"]').text()).toBe('Back');

        await wrapper.find('[data-testid="confirm"]').trigger('click');
        expect(mockSubmit).toHaveBeenCalledOnce();

        shell(wrapper).vm.$emit('payment-success');
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('changed')).toHaveLength(1);
        expect(shell(wrapper).props('step')).toBe('LIST');
        expect(wrapper.emitted('close')).toBeUndefined();
    });

    it('steps back to the list rather than closing while adding from it', async () => {
        const wrapper = mountModal();

        await wrapper.find('.sv-payment-methods-modal__add').trigger('click');
        await wrapper.find('[data-testid="cancel"]').trigger('click');

        expect(shell(wrapper).props('step')).toBe('LIST');
        expect(wrapper.emitted('close')).toBeUndefined();
    });

    it('closes once the method is stored, when it was opened just to add one', async () => {
        const wrapper = mountModal('ADD_PAYMENT_METHOD');

        expect(shell(wrapper).props('step')).toBe('ADD_PAYMENT_METHOD');
        expect(wrapper.find('[data-testid="cancel"]').text()).toBe('Close');

        shell(wrapper).vm.$emit('payment-success');

        expect(wrapper.emitted('changed')).toHaveLength(1);
        expect(wrapper.emitted('close')).toHaveLength(1);
    });

    it('shows the stored method in the list instead of closing when the host says so', async () => {
        const wrapper = mountModal(
            'ADD_PAYMENT_METHOD',
            [{ id: 'pame_1' }] as PaymentMethod[],
            false,
        );

        shell(wrapper).vm.$emit('payment-success');
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('changed')).toHaveLength(1);
        expect(wrapper.emitted('close')).toBeUndefined();
        expect(shell(wrapper).props('step')).toBe('LIST');

        // The list is where the modal now stands, so adding from it steps back rather than closing.
        await wrapper.find('.sv-payment-methods-modal__add').trigger('click');
        expect(wrapper.find('[data-testid="cancel"]').text()).toBe('Back');

        await wrapper.find('[data-testid="cancel"]').trigger('click');
        expect(shell(wrapper).props('step')).toBe('LIST');
        expect(wrapper.emitted('close')).toBeUndefined();
    });

    it('reports every stored method, whichever step it was stored from', async () => {
        // A host confirming a gateway return settles it on the first method and has an ordinary
        // add to hear about after that. Told of only one of the two, it is left waiting for a
        // confirmation that has already been and gone.
        const wrapper = mountModal(
            'ADD_PAYMENT_METHOD',
            [{ id: 'pame_1' }] as PaymentMethod[],
            false,
        );

        shell(wrapper).vm.$emit('payment-success');
        await wrapper.vm.$nextTick();
        await wrapper.find('.sv-payment-methods-modal__add').trigger('click');
        shell(wrapper).vm.$emit('payment-success');
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted('stored')).toHaveLength(2);
        // The second was stored from the list, where the modal steps back whatever the host says.
        expect(shell(wrapper).props('step')).toBe('LIST');
        expect(wrapper.emitted('close')).toBeUndefined();
    });

    it('closes on the stored method for a host that says nothing about it', () => {
        const wrapper = mount(PaymentMethodsModal, {
            props: {
                showModal: true,
                start: 'ADD_PAYMENT_METHOD' as PaymentMethodsModalStep,
                customer: { id: 'cus_1' } as Customer,
                paymentMethods: [{ id: 'pame_1' }] as PaymentMethod[],
            },
        });

        shell(wrapper).vm.$emit('payment-success');

        expect(wrapper.emitted('close')).toHaveLength(1);
    });

    it('waits for a reload rather than saying the customer has no methods', () => {
        const wrapper = mount(PaymentMethodsModal, {
            props: {
                showModal: true,
                customer: { id: 'cus_1' } as Customer,
                paymentMethods: [] as PaymentMethod[],
                isPaymentMethodsPending: true,
            },
        });

        expect(wrapper.find('.sv-payment-methods-modal__empty').exists()).toBe(false);
        expect(wrapper.find('.sv-payment-methods-modal__add').exists()).toBe(true);
    });

    it('says the customer has none yet above the add link, rather than an empty list', () => {
        const empty = mountModal('LIST', []);

        expect(empty.find('.sv-payment-methods-modal__empty').text()).toBe(
            'You have no payment methods yet.',
        );
        expect(empty.find('.sv-payment-methods-modal__add').exists()).toBe(true);
        expect(mountModal().find('.sv-payment-methods-modal__empty').exists()).toBe(false);
    });

    it('uses the options it is given rather than looking them up again', () => {
        const given = [{ type: 'IDEAL' }] as unknown as PaymentMethodOptionsResponse;
        const wrapper = mount(PaymentMethodsModal, {
            props: {
                showModal: true,
                customer: { id: 'cus_1' } as Customer,
                paymentMethods: [],
                paymentMethodOptions: given,
            },
        });

        expect(optionsState.isOpen?.value).toBe(false);
        expect(shell(wrapper).props('paymentMethodOptions')).toEqual(given);
    });

    it('offers no way to add a method when the gateway offers none', () => {
        optionsState.options = [];
        const wrapper = mountModal();

        expect(wrapper.find('.sv-payment-methods-modal__add').exists()).toBe(false);
    });

    it.each(['set-default', 'delete'])(
        'says the methods changed when one is %s in the list',
        async (event) => {
            const wrapper = mountModal();

            wrapper.findComponent({ name: 'PaymentMethodsListStub' }).vm.$emit(event);

            expect(wrapper.emitted('changed')).toHaveLength(1);
        },
    );
});
