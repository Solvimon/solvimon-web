import type { Customer, PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import type { Ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import AddPaymentMethodPane from './AddPaymentMethodPane.vue';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const { mockSubmit, gateway } = vi.hoisted(() => ({
    mockSubmit: vi.fn(),
    /** Stands in for the payment gateway's own state, which the form owns. */
    gateway: {} as {
        isPaymentPending: Ref<boolean>;
        isCompleted: Ref<boolean>;
        isAwaitingCustomer: Ref<boolean>;
    },
}));

// Starts up the Adyen and Stripe integrations, which are not what this pane is about. Stubbed so the
// handle the pane drives it through — submit, and whether a request is out — can be steered.
vi.mock('@/public/components/PaymentMethodForm/PaymentMethodForm.vue', async () => {
    const { defineComponent, h, ref } = await import('vue');

    return {
        default: defineComponent({
            name: 'PaymentMethodFormStub',
            props: {
                customer: { type: Object, default: undefined },
                paymentMethodOptions: { type: Array, default: undefined },
                hasOptionsHiddenByScope: { type: Boolean, default: false },
                isLoading: { type: Boolean, default: false },
                configuration: { type: Object, default: undefined },
                hideSubmitButton: { type: Boolean, default: false },
            },
            emits: ['success', 'failure'],
            setup(_props, { expose }) {
                // A ref, as the real form's is, so what the pane reports off it stays reactive.
                gateway.isPaymentPending = ref(false);
                gateway.isCompleted = ref(false);
                gateway.isAwaitingCustomer = ref(false);

                expose({
                    submit: mockSubmit,
                    isPaymentPending: gateway.isPaymentPending,
                    isCompleted: gateway.isCompleted,
                    isAwaitingCustomer: gateway.isAwaitingCustomer,
                });

                return () => h('div', { 'data-testid': 'payment-method-form' });
            },
        }),
    };
});

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const CUSTOMER = { id: 'cust_1' } as Customer;

/** One way to pay, as the gateway answers with it. What it holds is the form's business, not this. */
const PAYMENT_METHOD_OPTIONS = [
    { payment_acceptor: 'pacc_1', integration: 'ADYEN', options: [{ type: 'card' }] },
] as unknown as PaymentMethodOptionsResponse;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const mountPane = async (props: Record<string, unknown> = {}) => {
    const wrapper = mount(AddPaymentMethodPane, {
        props: { customer: CUSTOMER, paymentMethodOptions: PAYMENT_METHOD_OPTIONS, ...props },
    });

    await flushPromises();

    return wrapper;
};

type Wrapper = Awaited<ReturnType<typeof mountPane>>;

const form = (wrapper: Wrapper) => wrapper.find('[data-testid="payment-method-form"]');

const formStub = (wrapper: Wrapper) => wrapper.findComponent({ name: 'PaymentMethodFormStub' });

/** Identifies the mounted form, so a rebuilt one can be told from the one that was there before. */
const formInstanceId = (wrapper: Wrapper) => formStub(wrapper).vm.$.uid;

// ─── Specs ────────────────────────────────────────────────────────────────────

describe('AddPaymentMethodPane', () => {
    beforeEach(() => {
        mockSubmit.mockReset();
    });

    // The form starts up a payment gateway, so a customer who never comes here never pays for one.
    it('builds nothing until the pane is first shown', async () => {
        const wrapper = await mountPane({ isActive: false });

        expect(form(wrapper).exists()).toBe(false);

        await wrapper.setProps({ isActive: true });
        await flushPromises();

        expect(form(wrapper).exists()).toBe(true);
    });

    it('keeps the form once built, so stepping away and back does not start over', async () => {
        const wrapper = await mountPane({ isActive: true });

        await wrapper.setProps({ isActive: false });

        expect(form(wrapper).exists()).toBe(true);
    });

    it('builds nothing without a customer to store the method for', async () => {
        expect(form(await mountPane({ isActive: true, customer: undefined })).exists()).toBe(false);
    });

    // The method is stored for later rather than paid with now, which is a different flow entirely.
    it('runs the tokenization flow', async () => {
        const wrapper = await mountPane({ isActive: true });

        expect(formStub(wrapper).props('configuration')).toEqual({ mode: 'setup' });
        expect(formStub(wrapper).props('hideSubmitButton')).toBe(true);
    });

    it('tells the form that the scope hides options', async () => {
        const wrapper = await mountPane({ isActive: true, hasOptionsHiddenByScope: true });

        expect(formStub(wrapper).props('hasOptionsHiddenByScope')).toBe(true);
    });

    it('submits the form for a host whose own chrome owns the button', async () => {
        const wrapper = await mountPane({ isActive: true });

        wrapper.vm.submit();

        expect(mockSubmit).toHaveBeenCalled();
    });

    it('reports the gateway working, so the host can show it', async () => {
        const wrapper = await mountPane({ isActive: true });

        expect(wrapper.vm.isSaving).toBe(false);

        gateway.isPaymentPending.value = true;

        expect(wrapper.vm.isSaving).toBe(true);
    });

    // The gateway draws a challenge inside the form, so a host covering it would swallow the answer.
    it('reports the customer being waited on, with the save still going', async () => {
        const wrapper = await mountPane({ isActive: true });
        gateway.isPaymentPending.value = true;

        expect(wrapper.vm.isAwaitingCustomer).toBe(false);

        gateway.isAwaitingCustomer.value = true;

        expect(wrapper.vm.isAwaitingCustomer).toBe(true);
        expect(wrapper.vm.isSaving).toBe(true);
    });

    it('reports nobody being waited on once the host has moved on', async () => {
        const wrapper = await mountPane({ isActive: true });
        gateway.isPaymentPending.value = true;
        gateway.isAwaitingCustomer.value = true;

        await wrapper.setProps({ isActive: false });

        expect(wrapper.vm.isAwaitingCustomer).toBe(false);
    });

    // A host that owns the footer has to retire its save: under the confirmation nothing is left.
    it('reports the form through once the gateway has stored the method', async () => {
        const wrapper = await mountPane({ isActive: true });

        expect(wrapper.vm.isCompleted).toBe(false);

        gateway.isCompleted.value = true;

        expect(wrapper.vm.isCompleted).toBe(true);
    });

    // A form left behind on a pane nobody is looking at is not what the host is waiting for.
    it('reports nothing pending once the host has moved on', async () => {
        const wrapper = await mountPane({ isActive: true });
        gateway.isPaymentPending.value = true;

        await wrapper.setProps({ isActive: false });

        expect(wrapper.vm.isSaving).toBe(false);
    });

    // The gateway leaves its own confirmation behind, and offers no way back to its fields.
    it('builds a fresh form for a method added after one already was', async () => {
        const wrapper = await mountPane({ isActive: true });
        const first = formInstanceId(wrapper);

        await formStub(wrapper).vm.$emit('success');
        await wrapper.setProps({ isActive: false });
        await wrapper.setProps({ isActive: true });
        await flushPromises();

        expect(form(wrapper).exists()).toBe(true);
        expect(formInstanceId(wrapper)).not.toBe(first);
    });

    // The rebuild answers one stored method; what comes after it is a form like any other.
    it('keeps the rebuilt form until another method is stored', async () => {
        const wrapper = await mountPane({ isActive: true });

        await formStub(wrapper).vm.$emit('success');
        await wrapper.setProps({ isActive: false });
        await wrapper.setProps({ isActive: true });
        await flushPromises();
        const rebuilt = formInstanceId(wrapper);

        await wrapper.setProps({ isActive: false });
        await wrapper.setProps({ isActive: true });
        await flushPromises();

        expect(formInstanceId(wrapper)).toBe(rebuilt);
    });

    // Stepping away from a part-filled form and back is not the same as finishing with it.
    it('keeps a form the customer never finished', async () => {
        const wrapper = await mountPane({ isActive: true });
        const first = formInstanceId(wrapper);

        await wrapper.setProps({ isActive: false });
        await wrapper.setProps({ isActive: true });
        await flushPromises();

        expect(formInstanceId(wrapper)).toBe(first);
    });

    it('passes on what the form reports', async () => {
        const wrapper = await mountPane({ isActive: true });

        await formStub(wrapper).vm.$emit('success');
        await formStub(wrapper).vm.$emit('failure', new Error('declined'));

        expect(wrapper.emitted('success')).toHaveLength(1);
        expect(wrapper.emitted('failure')?.[0]).toEqual([new Error('declined')]);
    });
});
