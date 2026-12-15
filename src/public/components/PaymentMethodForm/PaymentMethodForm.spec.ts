import { mount } from '@vue/test-utils';
import { nextTick, ref } from 'vue';
import type { Customer } from '@solvimon/solvimon-types';
import PaymentMethodForm from './PaymentMethodForm.vue';
import { createPaymentMethodOptionEntry } from '@/test-utils/paymentMethodOptionsFixture';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const { mockSafeUrlRedirect, mockIntegrationSubmit } = vi.hoisted(() => ({
    mockSafeUrlRedirect: vi.fn(),
    mockIntegrationSubmit: vi.fn(),
}));

vi.mock('@/utils/url', async () => ({
    ...(await vi.importActual<typeof import('@/utils/url')>('@/utils/url')),
    safeUrlRedirect: mockSafeUrlRedirect,
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

vi.mock('@/components/providers', async () => {
    const { createProviderMock } = await import('@/test-utils/providerMock');
    return createProviderMock();
});

// Nothing provides it outside an entry component, and the form is mounted on its own here.
vi.mock(
    '@/components/providers/ExperimentalFeatureProvider/composables/useExperimentalFeature',
    async () => {
        const { ref } = await import('vue');
        return { useExperimentalFeature: () => ref(null) };
    },
);

// Starts up Adyen and Stripe, which is not what this form is about. Stubbed down to the two things
// the form talks to it through: a submit handle, and the outcome it reports back.
vi.mock('@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.vue', async () => {
    const { defineComponent, h } = await import('vue');

    return {
        default: defineComponent({
            name: 'PaymentIntegrationFormStub',
            emits: [
                'select',
                'payment-success',
                'payment-failed',
                'invalid',
                'ready',
                'submitting',
                'action-required',
            ],
            setup(_props, { expose }) {
                expose({ submit: mockIntegrationSubmit });

                return () => h('div', { 'data-testid': 'payment-integration-form' });
            },
        }),
    };
});

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const CUSTOMER = {
    id: 'cus_123',
    type: 'INDIVIDUAL',
    individual: {
        name: { first_name: 'John', last_name: 'Doe' },
        residential_address: { country: 'NL' },
    },
} as unknown as Customer;

const SUCCESS_REDIRECT_URL = 'https://merchant.example/payment-methods';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const mountForm = (props: Record<string, unknown> = {}) =>
    mount(PaymentMethodForm, {
        props: {
            customer: CUSTOMER,
            paymentMethodOptions: [createPaymentMethodOptionEntry()],
            ...props,
        },
    });

type Wrapper = ReturnType<typeof mountForm>;

const buttonLabels = (wrapper: Wrapper) => wrapper.findAll('button').map((button) => button.text());

/** Puts the form through, the way the gateway reports a stored method. */
const completeForm = async (wrapper: Wrapper) => {
    wrapper.findComponent({ name: 'PaymentIntegrationFormStub' }).vm.$emit('payment-success');
    await nextTick();
};

// ─── Specs ────────────────────────────────────────────────────────────────────

describe('PaymentMethodForm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('offers to save the payment method while there is one to save', () => {
        const wrapper = mountForm();

        expect(buttonLabels(wrapper)).toContain('Save payment method');
    });

    describe('once the payment method is stored', () => {
        it('stops offering a save that has nothing left to save', async () => {
            const wrapper = mountForm();

            await completeForm(wrapper);

            expect(buttonLabels(wrapper)).not.toContain('Save payment method');
        });

        it('reports the success to the host', async () => {
            const wrapper = mountForm();

            await completeForm(wrapper);

            expect(wrapper.emitted('success')).toHaveLength(1);
        });

        describe('the event the element dispatches', () => {
            const completeInHost = async (configuration?: Record<string, unknown>) => {
                const host = document.createElement('div');
                const heard: Event[] = [];
                host.addEventListener('solvimon-payment-method-added', (event) =>
                    heard.push(event),
                );
                host.addEventListener('solvimon-payment-succeeded', (event) => heard.push(event));
                const wrapper = mount(PaymentMethodForm, {
                    props: {
                        customer: CUSTOMER,
                        paymentMethodOptions: [createPaymentMethodOptionEntry()],
                        configuration,
                    },
                    global: {
                        provide: {
                            [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                                hostRef: ref(host),
                                customElementName: 'solvimon-payment-method-form',
                            },
                        },
                    },
                });
                await completeForm(wrapper);

                return heard;
            };

            it('is solvimon-payment-method-added once a method is stored', async () => {
                const heard = await completeInHost();

                expect(heard).toHaveLength(1);
                expect(heard[0]).toMatchObject({
                    type: 'solvimon-payment-method-added',
                    detail: { componentName: 'solvimon-payment-method-form' },
                    bubbles: true,
                    composed: true,
                });
            });

            it('is solvimon-payment-succeeded once a payment is authorized', async () => {
                const heard = await completeInHost({
                    mode: 'payment',
                    amount: { currency: 'EUR', quantity: '10.00' },
                    invoiceId: 'inv_1',
                });

                expect(heard).toHaveLength(1);
                expect(heard[0]).toMatchObject({
                    type: 'solvimon-payment-succeeded',
                    detail: { componentName: 'solvimon-payment-method-form', invoiceId: 'inv_1' },
                });
            });
        });

        describe('the mode', () => {
            const gatewayAttrs = (configuration?: Record<string, unknown>) =>
                mountForm({ configuration }).findComponent({ name: 'PaymentIntegrationFormStub' })
                    .vm.$attrs;

            it('saves a method by default', () => {
                expect(gatewayAttrs()).toMatchObject({ variant: 'TOKENIZE' });
            });

            it('pays the invoice it is given in payment mode', () => {
                expect(
                    gatewayAttrs({
                        mode: 'payment',
                        invoiceId: 'inv_1',
                        amount: { currency: 'EUR', quantity: '10.00' },
                    }),
                ).toMatchObject({
                    variant: 'AUTHORIZE',
                    invoiceId: 'inv_1',
                    customerId: CUSTOMER.id,
                    context: {
                        type: 'INVOICE',
                        related_resource_ids: [{ type: 'INVOICE', id: 'inv_1' }],
                    },
                });
            });
        });

        // Where "back" leads is the host's to know, so the form ends on the confirmation alone.
        it('offers nowhere to go when the host configured no destination', async () => {
            const wrapper = mountForm();

            await completeForm(wrapper);

            expect(wrapper.findAll('button')).toHaveLength(0);
        });

        it('offers the way onward the host configured', async () => {
            const wrapper = mountForm({
                configuration: { mode: 'setup', successRedirectUrl: SUCCESS_REDIRECT_URL },
            });

            await completeForm(wrapper);

            expect(buttonLabels(wrapper)).toEqual(['Continue']);
        });

        it("takes the host's own wording for that button", async () => {
            const wrapper = mountForm({
                configuration: {
                    mode: 'setup',
                    successRedirectUrl: SUCCESS_REDIRECT_URL,
                    successRedirectLabel: 'Back to payment methods',
                },
            });

            await completeForm(wrapper);

            expect(buttonLabels(wrapper)).toEqual(['Back to payment methods']);
        });

        // Leaving on its own would take away the confirmation before it has been read.
        it('stays put until the customer asks to leave', async () => {
            const wrapper = mountForm({
                configuration: { mode: 'setup', successRedirectUrl: SUCCESS_REDIRECT_URL },
            });

            await completeForm(wrapper);

            expect(mockSafeUrlRedirect).not.toHaveBeenCalled();

            await wrapper.get('[data-testid="payment-method-form-continue"]').trigger('click');

            expect(mockSafeUrlRedirect).toHaveBeenCalledWith(SUCCESS_REDIRECT_URL);
        });

        // The footer is the host's, and so is whatever replaces its button.
        it('draws no button of its own for a host that hid the submit button', async () => {
            const wrapper = mountForm({
                hideSubmitButton: true,
                configuration: { mode: 'setup', successRedirectUrl: SUCCESS_REDIRECT_URL },
            });

            await completeForm(wrapper);

            expect(wrapper.findAll('button')).toHaveLength(0);
        });

        it('tells a host driving its own footer that the form is through', async () => {
            const wrapper = mountForm({ hideSubmitButton: true });

            expect(wrapper.vm.isCompleted).toBe(false);

            await completeForm(wrapper);

            expect(wrapper.vm.isCompleted).toBe(true);
        });
    });

    describe('when the details are missing or invalid', () => {
        it('stops saving, so the customer can fix them and try again', async () => {
            const wrapper = mountForm({ hideSubmitButton: true });

            wrapper.vm.submit();
            expect(wrapper.vm.isPaymentPending).toBe(true);

            wrapper.findComponent({ name: 'PaymentIntegrationFormStub' }).vm.$emit('invalid');
            await nextTick();

            expect(wrapper.vm.isPaymentPending).toBe(false);
        });
    });

    it('shows it is saving when the form submits on its own', async () => {
        const wrapper = mountForm();

        wrapper.findComponent({ name: 'PaymentIntegrationFormStub' }).vm.$emit('submitting');
        await nextTick();

        expect(wrapper.vm.isPaymentPending).toBe(true);
    });

    // Pointer events alone left the keyboard reaching the gateway's own fields and wallet button.
    it('holds the form out of the keyboard’s reach too while a payment is on its way', async () => {
        const wrapper = mountForm();

        wrapper.findComponent({ name: 'PaymentIntegrationFormStub' }).vm.$emit('submitting');
        await nextTick();

        expect(wrapper.find('[inert]').exists()).toBe(true);
    });

    it('leaves the form within reach while the gateway waits on the customer', async () => {
        const wrapper = mountForm();
        const integration = wrapper.findComponent({ name: 'PaymentIntegrationFormStub' });

        integration.vm.$emit('submitting');
        await nextTick();
        expect(wrapper.find('.pointer-events-none').exists()).toBe(true);

        integration.vm.$emit('action-required');
        await nextTick();

        expect(wrapper.find('.pointer-events-none').exists()).toBe(false);
        expect(wrapper.find('[inert]').exists()).toBe(false);
        expect(wrapper.vm.isPaymentPending).toBe(true);
        // What a host stands back by, so its cover and its actions make way for the challenge.
        expect(wrapper.vm.isAwaitingCustomer).toBe(true);
    });

    describe('while the form is still loading', () => {
        it('does not start saving, since nothing would ever finish it', () => {
            const wrapper = mountForm({ isLoading: true, hideSubmitButton: true });

            wrapper.vm.submit();

            expect(mockIntegrationSubmit).not.toHaveBeenCalled();
            expect(wrapper.vm.isPaymentPending).toBe(false);
        });
    });

    describe('when the payment fails', () => {
        it('keeps the save button, so the customer can try again', async () => {
            const wrapper = mountForm();

            wrapper
                .findComponent({ name: 'PaymentIntegrationFormStub' })
                .vm.$emit('payment-failed', new Error('declined'));
            await nextTick();

            expect(buttonLabels(wrapper)).toContain('Save payment method');
        });
    });
});
