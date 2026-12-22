import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import type { PaymentMethodOptionResponseEntry } from '@solvimon/solvimon-types';
import PaymentIntegrationForm from './PaymentIntegrationForm.vue';
import { createPaymentMethodOptionEntry } from '@/test-utils/paymentMethodOptionsFixture';

vi.mock('@/components/providers', () => ({
    useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));

const mountForm = (props: Record<string, unknown> = {}) =>
    mount(PaymentIntegrationForm, {
        props: {
            countryCode: 'NL',
            variant: 'AUTHORIZE',
            amount: { quantity: '10.00', currency: 'EUR' },
            context: { type: 'INVOICE', invoice: { id: 'inv_1' } },
            paymentMethodOptions: [createPaymentMethodOptionEntry({ gateway: 'ADYEN' })],
            ...props,
        } as never,
        global: {
            stubs: {
                PaymentIntegrationFormAdyen: true,
                PaymentIntegrationFormStripe: true,
                FormMessage: true,
            },
        },
    });

/**
 * Asserted on the rendered attribute rather than `props()`. The gateway forms are async
 * components, so a `true` stub of one declares no props at all and `props()` reads undefined for
 * every one of them — including props that have always worked, which makes it a test that cannot
 * fail for the right reason.
 */
const adyenStub = (wrapper: ReturnType<typeof mountForm>) =>
    wrapper.find('payment-integration-form-adyen-stub');

type Wrapper = ReturnType<typeof mountForm>;

/** The gateway forms in the order the screen lists them, whichever gateway each one is. */
function forms(wrapper: Wrapper) {
    return [
        ...wrapper.findAllComponents({ name: 'PaymentIntegrationFormAdyen' }),
        ...wrapper.findAllComponents({ name: 'PaymentIntegrationFormStripe' }),
    ].sort((a, b) =>
        a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
}

const validate = (form: ReturnType<typeof forms>[number]) =>
    (form.vm.$attrs['validate-on-submit'] ??
        form.vm.$attrs['validateOnSubmit']) as () => Promise<boolean>;

const adyen = (id: string) =>
    createPaymentMethodOptionEntry({ paymentAcceptorId: `pa_${id}`, integrationId: id });
const stripe = (id: string) =>
    createPaymentMethodOptionEntry({
        paymentAcceptorId: `pa_${id}`,
        integrationId: id,
        gateway: 'STRIPE',
    });

describe('PaymentIntegrationForm', () => {
    // The SEPA mandate is rendered by the gateway form, but only the screen above knows who is
    // collecting the money, so this hand-off is the one that has to hold.
    it('passes the billing entity name to the gateway form', () => {
        const wrapper = mountForm({ billingEntityName: 'ACME B.V.' });

        expect(adyenStub(wrapper).exists()).toBe(true);
        expect(adyenStub(wrapper).attributes('variant')).toBe('AUTHORIZE');
        expect(adyenStub(wrapper).attributes('billing-entity-name')).toBe('ACME B.V.');
    });

    it('passes nothing on when the screen has no name to give', () => {
        expect(adyenStub(mountForm()).attributes('billing-entity-name')).toBeUndefined();
    });

    it('passes on whether a gateway form selected on its own', async () => {
        const wrapper = mountForm();
        const selection = {
            paymentGatewayVariant: 'ADYEN',
            paymentMethodType: 'scheme',
            isAutomatic: true,
        };

        forms(wrapper)[0]!.vm.$emit('select', selection);
        await flushPromises();

        expect(wrapper.emitted('select')).toEqual([[selection]]);
    });

    // A form that is through swaps its fields for a confirmation, which a screen may leave up for
    // the customer to read. Another gateway's form left live under it takes an Enter in its card
    // fields or its own wallet button without the screen ever asking.
    describe('once one gateway is through', () => {
        const twoGateways = [adyen('int_1'), stripe('int_2')];

        // Emitted from the second, so keeping the list's first entry would not pass this.
        it('is the only form left on screen', async () => {
            const wrapper = mountForm({ paymentMethodOptions: twoGateways });
            expect(forms(wrapper)).toHaveLength(2);

            forms(wrapper)[1]!.vm.$emit('payment-success');
            await flushPromises();

            expect(forms(wrapper)).toHaveLength(1);
            expect(wrapper.findComponent({ name: 'PaymentIntegrationFormAdyen' }).exists()).toBe(
                false,
            );
        });

        it('leaves both up while neither is through', async () => {
            const wrapper = mountForm({ paymentMethodOptions: twoGateways });

            forms(wrapper)[0]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
            await flushPromises();

            expect(forms(wrapper)).toHaveLength(2);
        });

        // A payment keeps every acceptor, so the twins of the one that paid are on screen too.
        it('takes the acceptor twins of the form that paid with it', async () => {
            const wrapper = mountForm({
                paymentMethodOptions: [
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_1',
                        integrationId: 'int_1',
                    }),
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_2',
                        integrationId: 'int_1',
                    }),
                ],
            });
            expect(forms(wrapper)).toHaveLength(2);

            forms(wrapper)[0]!.vm.$emit('payment-success');
            await flushPromises();

            expect(forms(wrapper)).toHaveLength(1);
        });

        it('keeps the confirmation on screen when another form answers after it', async () => {
            const wrapper = mountForm({ paymentMethodOptions: twoGateways });

            forms(wrapper)[1]!.vm.$emit('payment-success');
            await flushPromises();
            forms(wrapper)[0]!.vm.$emit('payment-success');
            await flushPromises();

            expect(wrapper.findComponent({ name: 'PaymentIntegrationFormStripe' }).exists()).toBe(
                true,
            );
            expect(wrapper.findComponent({ name: 'PaymentIntegrationFormAdyen' }).exists()).toBe(
                false,
            );
        });

        // The options a screen holds can move on; what is on offer then is what it shows.
        it('shows what can be paid with now when the one that was through is gone', async () => {
            const wrapper = mountForm({ paymentMethodOptions: twoGateways });
            forms(wrapper)[0]!.vm.$emit('payment-success');
            await flushPromises();

            await wrapper.setProps({ paymentMethodOptions: [adyen('int_9')] } as never);
            await flushPromises();

            expect(forms(wrapper)).toHaveLength(1);
        });
    });

    describe('while a redirect return is waiting to be confirmed', () => {
        const twoGateways = [adyen('int_1'), stripe('int_2')];

        /** Puts a return for one acceptor in the address, as a gateway sends the customer back to. */
        const withReturnFor = (paymentAcceptorId: string) => {
            const { href } = window.location;
            window.history.replaceState(
                {},
                '',
                `/?payment_acceptor_id=${paymentAcceptorId}&redirectResult=abc&solvimon_intent=AUTHORIZE`,
            );

            return () => window.history.replaceState({}, '', href);
        };

        // Why the form the return was sent for can always confirm it: both ways of claiming the
        // record turn a form down while a return is waiting, so the record is still free when
        // that form asks for it. A claim site added without the hold-off would strand the return,
        // since a form that is held off can no longer settle what it was holding the others off
        // for.
        it('keeps the record free for the form the return was sent for', async () => {
            const restore = withReturnFor('pa_int_1');

            try {
                const wrapper = mountForm({ paymentMethodOptions: twoGateways });
                await flushPromises();
                const [confirming, other] = forms(wrapper);

                await expect(validate(other!)()).resolves.toBe(false);
                other!.vm.$emit('submitting');
                await flushPromises();

                expect(wrapper.emitted('submitting')).toBeUndefined();

                confirming!.vm.$emit('submitting');
                await flushPromises();

                expect(wrapper.emitted('submitting')).toHaveLength(1);
            } finally {
                restore();
            }
        });

        it('does not let another gateway answer for the return', async () => {
            // The form the return was sent for only takes the record once its gateway is far
            // enough along to say `submitting`. A second gateway failing to start before that
            // would otherwise end a return it knows nothing about.
            const restore = withReturnFor('pa_int_1');

            try {
                const wrapper = mountForm({ paymentMethodOptions: twoGateways });

                forms(wrapper)[1]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
                await flushPromises();

                expect(wrapper.emitted('payment-failed')).toBeUndefined();
            } finally {
                restore();
            }
        });

        it('reports the failure of the form the return was sent for', async () => {
            const restore = withReturnFor('pa_int_1');

            try {
                const wrapper = mountForm({ paymentMethodOptions: twoGateways });

                forms(wrapper)[0]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
                await flushPromises();

                expect(wrapper.emitted('payment-failed')).toHaveLength(1);
            } finally {
                restore();
            }
        });

        it('lets the other gateways speak again once the return has been answered', async () => {
            const restore = withReturnFor('pa_int_1');

            try {
                const wrapper = mountForm({ paymentMethodOptions: twoGateways });

                forms(wrapper)[0]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
                await flushPromises();
                forms(wrapper)[1]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
                await flushPromises();

                expect(wrapper.emitted('payment-failed')).toHaveLength(2);
            } finally {
                restore();
            }
        });

        it('holds nobody off when the return was sent for an acceptor with no form', async () => {
            // An acceptor on a gateway this version renders nothing for answers for nothing, and
            // the other forms would be held off for it for the life of the page.
            const withoutGateway = adyen('int_1');
            withoutGateway.integration = { ...withoutGateway.integration };
            // An integration the API answered with a gateway this version does not know.
            Reflect.deleteProperty(withoutGateway.integration, 'payment_gateway');
            const restore = withReturnFor('pa_int_1');

            try {
                const wrapper = mountForm({
                    paymentMethodOptions: [withoutGateway, stripe('int_2')],
                });

                forms(wrapper)[0]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
                await flushPromises();

                expect(wrapper.emitted('payment-failed')).toHaveLength(1);
            } finally {
                restore();
            }
        });

        it('holds nobody off when the return was sent for an acceptor not on offer', async () => {
            const restore = withReturnFor('pa_somewhere_else');

            try {
                const wrapper = mountForm({ paymentMethodOptions: twoGateways });

                forms(wrapper)[1]!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
                await flushPromises();

                expect(wrapper.emitted('payment-failed')).toHaveLength(1);
            } finally {
                restore();
            }
        });
    });

    describe('with several acceptors on one integration', () => {
        const sharedIntegration = [
            createPaymentMethodOptionEntry({ paymentAcceptorId: 'pa_1', integrationId: 'int_1' }),
            createPaymentMethodOptionEntry({ paymentAcceptorId: 'pa_2', integrationId: 'int_1' }),
            createPaymentMethodOptionEntry({ paymentAcceptorId: 'pa_3', integrationId: 'int_2' }),
        ];
        const acceptorIds = (wrapper: Wrapper) =>
            forms(wrapper).map(
                (form) =>
                    (
                        (form.vm.$attrs['payment-method-option-response-entry'] ??
                            form.vm.$attrs['paymentMethodOptionResponseEntry']) as {
                            payment_acceptor: { id: string };
                        }
                    ).payment_acceptor.id,
            );

        it('stores a method through one form per integration, the first acceptor', () => {
            const wrapper = mountForm({
                variant: 'TOKENIZE',
                paymentMethodOptions: sharedIntegration,
            });

            expect(acceptorIds(wrapper)).toEqual(['pa_1', 'pa_3']);
        });

        it('takes a payment with every acceptor, each being who it may be for', () => {
            const wrapper = mountForm({ paymentMethodOptions: sharedIntegration });

            expect(acceptorIds(wrapper)).toEqual(['pa_1', 'pa_2', 'pa_3']);
        });

        // Two forms the hold-off cannot tell apart share one validator, so neither holds the
        // other off — the double charge, by a different route.
        it('renders one form for an acceptor the options name twice', () => {
            const wrapper = mountForm({
                paymentMethodOptions: [
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_1',
                        integrationId: 'int_1',
                    }),
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_1',
                        integrationId: 'int_1',
                        options: [],
                    }),
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_2',
                        integrationId: 'int_1',
                    }),
                ],
            });

            expect(acceptorIds(wrapper)).toEqual(['pa_1', 'pa_2']);
        });

        const twinOf = (name: string, options?: PaymentMethodOptionResponseEntry['options']) =>
            createPaymentMethodOptionEntry({
                paymentAcceptorId: 'pa_1',
                integrationId: 'int_1',
                ...(options
                    ? { options }
                    : {
                          options: [
                              {
                                  name,
                                  payment_method_variant: 'CARD',
                                  payment_gateway_variant: 'ADYEN',
                                  adyen: { name, type: name.toLowerCase(), brands: [] },
                              },
                          ],
                      }),
            });

        const methodsOf = (wrapper: Wrapper) =>
            forms(wrapper).map((form) =>
                (
                    (form.vm.$attrs['payment-method-option-response-entry'] ??
                        form.vm.$attrs[
                            'paymentMethodOptionResponseEntry'
                        ]) as PaymentMethodOptionResponseEntry
                ).options?.map(({ name }) => name),
            );

        // Keeping one entry and dropping the other would take a way to pay off the screen.
        it('offers everything either entry named', () => {
            const wrapper = mountForm({
                paymentMethodOptions: [twinOf('Card'), twinOf('iDEAL')],
            });

            expect(methodsOf(wrapper)).toEqual([['Card', 'iDEAL']]);
        });

        it('names a method the two entries share only once', () => {
            const wrapper = mountForm({
                paymentMethodOptions: [twinOf('Card'), twinOf('Card')],
            });

            expect(methodsOf(wrapper)).toEqual([['Card']]);
        });

        // `options` is optional on the wire and LIVE has been seen to omit it entirely.
        it('keeps what the other named when one entry names nothing', () => {
            const empty = twinOf('', []);

            expect(methodsOf(mountForm({ paymentMethodOptions: [empty, twinOf('Card')] }))).toEqual(
                [['Card']],
            );
            expect(methodsOf(mountForm({ paymentMethodOptions: [twinOf('Card'), empty] }))).toEqual(
                [['Card']],
            );
        });
    });

    it('opens the gateway form on its first method unless told not to', () => {
        expect(adyenStub(mountForm()).attributes('selected')).toBe('true');
        expect(adyenStub(mountForm({ openFirstPaymentMethod: false })).attributes('selected')).toBe(
            'false',
        );
    });

    it('asks for a payment method when the gateway form has none open', async () => {
        const wrapper = mountForm();
        await flushPromises();
        expect(wrapper.find('form-message-stub').exists()).toBe(false);

        wrapper
            .findComponent({ name: 'PaymentIntegrationFormAdyen' })
            .vm.$emit('invalid', 'NO_PAYMENT_METHOD');
        await flushPromises();

        expect(wrapper.find('form-message-stub').exists()).toBe(true);
        expect(wrapper.emitted('invalid')).toEqual([['NO_PAYMENT_METHOD']]);
    });

    it('tells the screen when the gateway form sends a payment of its own accord', async () => {
        const wrapper = mountForm();
        await flushPromises();

        wrapper.findComponent({ name: 'PaymentIntegrationFormAdyen' }).vm.$emit('submitting');

        expect(wrapper.emitted('submitting')).toHaveLength(1);
    });

    it('tells the screen when the gateway form waits on the customer', async () => {
        const wrapper = mountForm();
        await flushPromises();

        wrapper.findComponent({ name: 'PaymentIntegrationFormAdyen' }).vm.$emit('action-required');

        expect(wrapper.emitted('action-required')).toHaveLength(1);
    });

    it('leaves marking what is missing to the gateway form otherwise', async () => {
        const wrapper = mountForm();
        await flushPromises();

        wrapper.findComponent({ name: 'PaymentIntegrationFormAdyen' }).vm.$emit('invalid');
        await flushPromises();

        expect(wrapper.find('form-message-stub').exists()).toBe(false);
        expect(wrapper.emitted('invalid')).toHaveLength(1);
    });

    describe('with a payment on its way through one of several forms', () => {
        const twoForms = () =>
            mountForm({
                validateOnSubmit: () => Promise.resolve(true),
                paymentMethodOptions: [
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_1',
                        integrationId: 'int_1',
                    }),
                    createPaymentMethodOptionEntry({
                        paymentAcceptorId: 'pa_2',
                        integrationId: 'int_2',
                    }),
                ],
            });

        // A second form's own submit (Enter, its PayPal button) would otherwise pay a second time.
        it('turns down a submit from any other form until that payment is over', async () => {
            const wrapper = twoForms();
            await flushPromises();
            const [first, second] = forms(wrapper);

            first!.vm.$emit('submitting');

            await expect(validate(second!)()).resolves.toBe(false);
            await expect(validate(first!)()).resolves.toBe(true);

            first!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });

            await expect(validate(second!)()).resolves.toBe(true);
        });

        it('keeps the screen waiting on the payment, saying nothing of the turned-down submit', async () => {
            const wrapper = twoForms();
            await flushPromises();
            const [first, second] = forms(wrapper);

            first!.vm.$emit('submitting');
            second!.vm.$emit('invalid');

            expect(wrapper.emitted('invalid')).toBeUndefined();

            first!.vm.$emit('invalid');

            expect(wrapper.emitted('invalid')).toHaveLength(1);
        });
    });
});

describe('PaymentIntegrationForm with one payment in flight across its gateway forms', () => {
    const mountWithOptions = (
        paymentMethodOptions: unknown[],
        validateOnSubmit = vi.fn(async () => true),
    ) => mountForm({ paymentMethodOptions, validateOnSubmit });

    async function mounted(options: unknown[]) {
        const wrapper = mountWithOptions(options);
        await flushPromises();
        // The gateway forms are async components; let their imports settle before the test ends.
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { wrapper, all: forms(wrapper) };
    }

    describe('the record of the form in flight is let go on every outcome', () => {
        it.each([
            [
                'a closed wallet sheet',
                (f: ReturnType<typeof forms>[number]) => f.vm.$emit('invalid'),
            ],
            [
                'an unconfirmed outcome',
                (f: ReturnType<typeof forms>[number]) =>
                    f.vm.$emit('payment-failed', {
                        code: 'PAYMENT_OUTCOME_UNCONFIRMED',
                        message: 'x',
                    }),
            ],
            [
                'a refusal',
                (f: ReturnType<typeof forms>[number]) =>
                    f.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' }),
            ],
        ])('after %s', async (_, end) => {
            const { all } = await mounted([adyen('a'), adyen('b'), adyen('c')]);
            const [a, b, c] = all;

            b!.vm.$emit('submitting');
            await expect(validate(a!)()).resolves.toBe(false);
            await expect(validate(c!)()).resolves.toBe(false);
            end(b!);

            await expect(validate(a!)()).resolves.toBe(true);
            await expect(validate(c!)()).resolves.toBe(true);
        });

        // A success takes the other forms off screen, so the record is read back from the forms
        // the screen offers next rather than from the ones that are gone.
        it('after a success', async () => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b'), adyen('c')]);

            all[1]!.vm.$emit('submitting');
            all[1]!.vm.$emit('payment-success');
            await flushPromises();
            expect(forms(wrapper)).toHaveLength(1);

            await wrapper.setProps({ paymentMethodOptions: [adyen('a'), adyen('c')] });
            await flushPromises();
            const [a, c] = forms(wrapper);

            await expect(validate(a!)()).resolves.toBe(true);
            await expect(validate(c!)()).resolves.toBe(true);
        });

        it('is not set by a validation that threw, which never reaches submitting', async () => {
            const validateOnSubmit = vi.fn().mockRejectedValueOnce(new Error('threw'));
            const wrapper = mountWithOptions([adyen('a'), adyen('b')], validateOnSubmit);
            await flushPromises();
            const [a, b] = forms(wrapper);

            await expect(validate(a!)()).rejects.toThrow('threw');
            a!.vm.$emit('invalid');
            validateOnSubmit.mockResolvedValue(true);

            await expect(validate(b!)()).resolves.toBe(true);
        });

        // A country switch, or anything that changes the options, can take the paying form out of
        // the list mid-payment. Nothing it does after that reaches this record.
        it('lets go when the form in flight leaves the list', async () => {
            const wrapper = mountWithOptions([adyen('a'), adyen('b')]);
            await flushPromises();
            const [a] = forms(wrapper);
            a!.vm.$emit('submitting');

            await wrapper.setProps({ paymentMethodOptions: [adyen('b')] });
            await flushPromises();
            const [b] = forms(wrapper);

            await expect(validate(b!)()).resolves.toBe(true);
        });
    });

    // A billing entity can put two acceptors on one integration, and a payment keeps both, so two
    // of the forms on screen belong to the same integration. The hold-off has to tell them apart.
    describe('between two forms of one integration', () => {
        const twins = [
            createPaymentMethodOptionEntry({ paymentAcceptorId: 'pa_1', integrationId: 'int_1' }),
            createPaymentMethodOptionEntry({ paymentAcceptorId: 'pa_2', integrationId: 'int_1' }),
        ];

        it('turns the twin down while the other has a payment on its way', async () => {
            const { all } = await mounted(twins);
            const [first, second] = all;

            first!.vm.$emit('submitting');

            await expect(validate(second!)()).resolves.toBe(false);
            await expect(validate(first!)()).resolves.toBe(true);
        });

        // The other direction: an outcome on the twin must not let go of a record it never took.
        it('leaves the payment in flight alone when the twin fails', async () => {
            const { all } = await mounted(twins);
            const [first, second] = all;

            first!.vm.$emit('submitting');
            second!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });

            await expect(validate(second!)()).resolves.toBe(false);
            await expect(validate(first!)()).resolves.toBe(true);
        });

        it('lets the twin pay once the first payment is over', async () => {
            const { all } = await mounted(twins);
            const [first, second] = all;

            first!.vm.$emit('submitting');
            first!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });

            await expect(validate(second!)()).resolves.toBe(true);
        });

        it('answers for the one that is paying, not for its twin', async () => {
            const { wrapper, all } = await mounted(twins);
            const [first, second] = all;

            first!.vm.$emit('submitting');

            second!.vm.$emit('invalid');
            expect(wrapper.emitted('invalid')).toBeUndefined();

            first!.vm.$emit('invalid');
            expect(wrapper.emitted('invalid')).toHaveLength(1);
        });
    });

    describe('in either order and with three acceptors', () => {
        it.each([
            [0, 1],
            [1, 0],
            [2, 0],
            [0, 2],
        ])('form %i in flight turns down form %i, and only that one', async (paying, other) => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b'), adyen('c')]);

            all[paying]!.vm.$emit('submitting');
            await expect(validate(all[other]!)()).resolves.toBe(false);
            await expect(validate(all[paying]!)()).resolves.toBe(true);

            all[other]!.vm.$emit('invalid');
            expect(wrapper.emitted('invalid')).toBeUndefined();
            all[paying]!.vm.$emit('invalid');
            expect(wrapper.emitted('invalid')).toHaveLength(1);
        });
    });

    describe('the in-flight form still speaks for itself', () => {
        it('passes on its own invalid, NO_PAYMENT_METHOD included', async () => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b')]);

            all[0]!.vm.$emit('submitting');
            all[0]!.vm.$emit('invalid', 'NO_PAYMENT_METHOD');
            await flushPromises();

            expect(wrapper.emitted('invalid')).toEqual([['NO_PAYMENT_METHOD']]);
            expect(wrapper.find('form-message-stub').exists()).toBe(true);
        });

        it('passes on its outcome, and only one submitting per payment', async () => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b')]);

            all[0]!.vm.$emit('submitting');
            all[0]!.vm.$emit('action-required');
            all[0]!.vm.$emit('payment-success');

            expect(wrapper.emitted('submitting')).toHaveLength(1);
            expect(wrapper.emitted('action-required')).toHaveLength(1);
            expect(wrapper.emitted('payment-success')).toHaveLength(1);
        });

        it('passes a single form straight through to the screen', async () => {
            const validateOnSubmit = vi.fn(async () => false);
            const wrapper = mountWithOptions([adyen('a')], validateOnSubmit);
            await flushPromises();
            const [a] = forms(wrapper);

            await expect(validate(a!)()).resolves.toBe(false);
            a!.vm.$emit('submitting');
            await expect(validate(a!)()).resolves.toBe(false);
            expect(validateOnSubmit).toHaveBeenCalledTimes(2);
        });
    });

    // A Stripe form pays only through the screen's button, which the screen holds itself. An Adyen
    // form beside it could still pay from Enter in its card fields, which the keyboard reaches
    // while the screen holds the forms.
    it('turns down an Adyen form while a Stripe payment is on its way', async () => {
        const { all } = await mounted([stripe('s'), adyen('a')]);
        const [s, a] = all;
        expect(s!.vm.$options.name ?? s!.vm.$.type.name).toMatch(/Stripe/);

        // What the screen does when its button is pressed with the Stripe form selected.
        await validate(s!)();

        await expect(validate(a!)()).resolves.toBe(false);
    });

    // A form that never submitted still reaches the failure path, from a redirect result it could
    // not read or a payment-details call that would not go through.
    describe('an outcome from a form that is not the one paying', () => {
        it('does not reach the screen while the other payment is on its way', async () => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b')]);
            const [a, b] = all;

            a!.vm.$emit('submitting');
            b!.vm.$emit('payment-failed', { code: 'PAYMENT_OUTCOME_UNCONFIRMED', message: 'x' });

            expect(wrapper.emitted('payment-failed')).toBeUndefined();
        });

        it('does not mark it as the form that went through', async () => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b')]);
            const [a, b] = all;

            a!.vm.$emit('submitting');
            b!.vm.$emit('payment-success');
            await flushPromises();

            expect(wrapper.emitted('payment-success')).toBeUndefined();
            expect(forms(wrapper)).toHaveLength(2);
        });

        it('leaves the payment in flight to report for itself', async () => {
            const { wrapper, all } = await mounted([adyen('a'), adyen('b')]);
            const [a, b] = all;

            a!.vm.$emit('submitting');
            b!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });
            a!.vm.$emit('payment-success');
            await flushPromises();

            expect(wrapper.emitted('payment-failed')).toBeUndefined();
            expect(wrapper.emitted('payment-success')).toHaveLength(1);
        });
    });

    // A payment can start from an express wallet sheet the screen mounts beside these forms, which
    // this component neither renders nor hears from.
    describe('while a payment the screen knows of is on its way elsewhere', () => {
        it('turns down a submit from every form it renders', async () => {
            const wrapper = mountWithOptions([adyen('a'), adyen('b')]);
            await wrapper.setProps({ paymentInFlightElsewhere: true });
            await flushPromises();
            const [a, b] = forms(wrapper);

            await expect(validate(a!)()).resolves.toBe(false);
            await expect(validate(b!)()).resolves.toBe(false);
        });

        it('says nothing of the turned-down submit, which the screen would read as the outcome', async () => {
            const wrapper = mountWithOptions([adyen('a')]);
            await wrapper.setProps({ paymentInFlightElsewhere: true });
            await flushPromises();
            const [a] = forms(wrapper);

            a!.vm.$emit('invalid');
            a!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });

            expect(wrapper.emitted('invalid')).toBeUndefined();
            expect(wrapper.emitted('payment-failed')).toBeUndefined();
        });

        it('lets the forms pay again once it is over', async () => {
            const wrapper = mountWithOptions([adyen('a')]);
            await wrapper.setProps({ paymentInFlightElsewhere: true });
            await flushPromises();
            const [a] = forms(wrapper);

            await wrapper.setProps({ paymentInFlightElsewhere: false });

            await expect(validate(a!)()).resolves.toBe(true);
        });

        // A wallet sheet can be opened while a card payment is already going. The card payment is
        // the one the screen is waiting on, and the money moved: losing its outcome leaves the
        // screen unpaid over a charge that went through.
        it('still passes on the outcome of the form that was already paying', async () => {
            const wrapper = mountWithOptions([adyen('a'), adyen('b')]);
            await flushPromises();
            const [a] = forms(wrapper);

            a!.vm.$emit('submitting');
            await wrapper.setProps({ paymentInFlightElsewhere: true });
            a!.vm.$emit('payment-success');
            await flushPromises();

            expect(wrapper.emitted('payment-success')).toHaveLength(1);
            expect(forms(wrapper)).toHaveLength(1);
        });

        it('still passes on a failure from the form that was already paying', async () => {
            const wrapper = mountWithOptions([adyen('a'), adyen('b')]);
            await flushPromises();
            const [a] = forms(wrapper);

            a!.vm.$emit('submitting');
            await wrapper.setProps({ paymentInFlightElsewhere: true });
            a!.vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });

            expect(wrapper.emitted('payment-failed')).toHaveLength(1);
        });

        it('sends nothing to the gateway when the screen submits anyway', async () => {
            const wrapper = mountWithOptions([adyen('a')]);
            await wrapper.setProps({ paymentInFlightElsewhere: true });
            await flushPromises();

            wrapper.vm.submit();

            expect(wrapper.emitted('invalid')).toBeUndefined();
        });
    });

    // A redirect return is confirmed without going through a validation, so it is the one way into
    // the record that nothing has held off first.
    it('leaves the record with the form that is paying when another says it is submitting', async () => {
        const { wrapper, all } = await mounted([adyen('a'), adyen('b')]);
        const [a, b] = all;

        a!.vm.$emit('submitting');
        b!.vm.$emit('submitting');

        await expect(validate(b!)()).resolves.toBe(false);
        a!.vm.$emit('payment-success');
        await flushPromises();

        expect(wrapper.emitted('payment-success')).toHaveLength(1);
    });

    // Its validator is dropped when it goes, and the record it would take could then never be
    // settled by anything left on screen.
    it('turns down a form that left the list while its validation was waiting', async () => {
        let release: ((isValid: boolean) => void) | undefined;
        const validateOnSubmit = vi.fn(
            () => new Promise<boolean>((resolve) => (release = resolve)),
        );
        const wrapper = mountWithOptions([adyen('a'), adyen('b')], validateOnSubmit);
        await flushPromises();
        const [a] = forms(wrapper);
        const pending = validate(a!)();

        await wrapper.setProps({ paymentMethodOptions: [adyen('b')] });
        await flushPromises();
        release!(true);

        await expect(pending).resolves.toBe(false);
        const [b] = forms(wrapper);
        release = undefined;
        validateOnSubmit.mockResolvedValue(true);
        await expect(validate(b!)()).resolves.toBe(true);
    });

    // Whether a form claims the record at validation time is a property of the gateway it renders
    // now: Adyen says `submitting` itself, Stripe only once it has a token.
    it('takes the claim rule a form asks for this render, not the one it asked for first', async () => {
        const wrapper = mountWithOptions([adyen('a'), adyen('b')]);
        await flushPromises();

        // The same ids describing a Stripe gateway, which asks to claim at validation time.
        await wrapper.setProps({ paymentMethodOptions: [stripe('a'), adyen('b')] });
        await flushPromises();
        const [a, b] = forms(wrapper);

        await validate(a!)();

        await expect(validate(b!)()).resolves.toBe(false);
    });
});
