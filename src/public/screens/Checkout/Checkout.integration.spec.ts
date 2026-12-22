import { flushPromises, mount } from '@vue/test-utils';
import { type Component, computed, defineComponent, h, ref, shallowRef } from 'vue';
import type { Invoice, PortalUrl, PricingPlanSubscriptionExpanded } from '@solvimon/solvimon-types';
import LegacyCheckout from './LegacyCheckout.vue';
import Checkout from './Checkout.vue';
import type {
    ChargedSchedule,
    CheckoutPlanCustomization,
    CheckoutSource,
} from './Checkout.source.types';
import type { CheckoutProps } from './Checkout.types';
import { useCheckoutView } from './useCheckout.view';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const {
    isPaid,
    subscription,
    invoicePreview,
    recurringAmount,
    hasOneOffCharges,
    hasPaymentMethodOptionsError,
    isInvoicePreviewPending,
    isInvoicePreviewStale,
    isInvoicePreviewFailed,
    hasSubscriptionLoadFailed,
    loadInvoicePreview,
    settleInvoicePreview,
    settleTaxIDCheck,
    taxIdCheckStatus,
    isTaxIDCheckPending,
    isVatNumberInvalid,
    checkoutFormValue,
    amountValue,
    SEATS_VALUES,
} = vi.hoisted(() => ({
    /** The amount the screen was last handed, to change it from a spec. */
    amountValue: {
        current: undefined as { value: { currency: string; quantity: string } } | undefined,
    },
    isPaid: { value: false },
    isInvoicePreviewPending: { value: false },
    isInvoicePreviewStale: { value: false },
    isInvoicePreviewFailed: { value: false },
    hasSubscriptionLoadFailed: { value: false },
    loadInvoicePreview: vi.fn(() => Promise.resolve()),
    settleInvoicePreview: vi.fn(() => Promise.resolve('SETTLED')),
    settleTaxIDCheck: vi.fn(() => Promise.resolve(undefined as string | undefined)),
    /** What the VAT check of every form says, to set from a spec. */
    taxIdCheckStatus: { value: undefined as string | undefined },
    isTaxIDCheckPending: { value: false },
    /** Whether the form's own rule rejects the VAT number, to set from a spec. */
    isVatNumberInvalid: { value: false },
    /** The form the screen was last handed, to change it from a spec. */
    checkoutFormValue: { current: undefined as { value: Record<string, unknown> } | undefined },
    hasPaymentMethodOptionsError: { value: false },
    subscription: { value: undefined as unknown },
    invoicePreview: { value: undefined as unknown },
    recurringAmount: { value: undefined as unknown },
    hasOneOffCharges: { value: false },
    /** Seats to set are the plainest reason for the editor to be on screen at all. */
    SEATS_VALUES: [{ pricingItemConfigId: 'pic_1', value: 1 }],
}));

const { safeUrlRedirect } = vi.hoisted(() => ({ safeUrlRedirect: vi.fn() }));

vi.mock('@/utils/url', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    safeUrlRedirect,
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    // `useTimePeriod` reaches for the intl provider, which a bare mount does not set up.
    return createSolvimonUiMock({
        useTimePeriod: () => ({ formatTimePeriod: () => 'a month' }),
    });
});

/**
 * The screen leans on its view composable for everything it renders, so it is the one thing that has
 * to be steered: the fields below are what the template reads to decide what to show.
 */
/** What a platform requiring a valid tax id holds a payment back for. */
const holdsBack = (status?: string) => !!status && status !== 'VALID';

vi.mock('./useCheckout.view', async () => {
    const { ref: r, computed: c } = await import('vue');

    return {
        useCheckoutView: () => ({
            paymentMethodOptions: c(() => paymentMethodOptions.value),
            hasPaymentMethodOptionsError: c(() => hasPaymentMethodOptionsError.value),
            subscription: c(() => subscription.value),
            orderMeterValues: r({ seatsValues: SEATS_VALUES }),
            isPaymentMethodsPending: r(false),
            isInvoicePreviewPending: c(() => isInvoicePreviewPending.value),
            isInvoicePreviewStale: c(() => isInvoicePreviewStale.value),
            isInvoicePreviewFailed: c(() => isInvoicePreviewFailed.value),
            hasSubscriptionLoadFailed: c(() => hasSubscriptionLoadFailed.value),
            settleInvoicePreview,
            checkoutForm: {
                form: (checkoutFormValue.current = r<Record<string, unknown>>({
                    country: 'NL',
                    enabledPricingIds: [],
                    seatsValues: SEATS_VALUES,
                })),
                validation: c(() => ({
                    $validate: vi.fn(),
                    $invalid: false,
                    companyVatNumber: { $invalid: isVatNumberInvalid.value },
                })),
                taxIdCheck: {
                    settleTaxIDCheck,
                    taxIdCheckStatus: c(() => taxIdCheckStatus.value),
                    // As a platform that requires a valid tax id: anything but VALID holds back.
                    isBlockingOutcome: holdsBack,
                    blockingTaxIdStatus: c(() =>
                        holdsBack(taxIdCheckStatus.value) ? taxIdCheckStatus.value : undefined,
                    ),
                    isTaxIDCheckPending: c(() => isTaxIDCheckPending.value),
                },
                getIsFieldRequired: () => false,
                shippingAddressFormat: r(undefined),
                updateInitialState,
            },
            invoicePreview: c(() => invoicePreview.value),
            invoicePreviewByBillingPeriod: r({}),
            trialInvoicePreview: r(undefined),
            trialPeriod: r(undefined),
            authorizationContext: r(undefined),
            pricingCurrency: r('EUR'),
            isPaid: c({
                get: () => isPaid.value,
                set: (value: boolean) => (isPaid.value = value),
            }),
            amount: (amountValue.current = r({ currency: 'EUR', quantity: '10.00' })),
            recurringAmount: c(() => recurringAmount.value),
            hasOneOffCharges: c(() => hasOneOffCharges.value),
            loadInvoicePreview,
            updateInvoicePreviewOnBillingInformationChange: vi.fn(),
            saveFormStateForRedirect,
            clearSavedFormState,
        }),
    };
});

vi.mock('@/composables/usePromotionCode', () => ({
    usePromotionCode: () => ({
        promotionCode: ref(undefined),
        promotionCodeErrorMessage: ref(undefined),
        applyPromotionCode: vi.fn(),
        removePromotionCode: vi.fn(),
        isPending: computed(() => false),
    }),
}));

vi.mock('@/composables/useAutoApplyPromotionCode', () => ({
    useAutoApplyPromotionCode: () => ({ autoAppliedCode: ref(undefined) }),
}));

vi.mock('@/composables/useViewport', () => ({
    useViewport: () => ({ isMobileViewport: computed(() => false) }),
}));

vi.mock('@/components/providers', () => ({
    useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));

const {
    mockExperimentalFeatures,
    updateInitialState,
    saveFormStateForRedirect,
    clearSavedFormState,
} = vi.hoisted(() => ({
    saveFormStateForRedirect: vi.fn(),
    clearSavedFormState: vi.fn(),
    mockExperimentalFeatures: { value: { 'express-checkout': false } },
    updateInitialState: vi.fn(),
}));

vi.mock(
    '@/components/providers/ExperimentalFeatureProvider/composables/useExperimentalFeature',
    () => ({ useExperimentalFeature: () => mockExperimentalFeatures }),
);

const PORTAL = {
    object_type: 'PORTAL_URL',
    id: 'purl_checkout',
    type: 'INIT_PRICING_PLAN_SUBSCRIPTION',
    status: 'PUBLISHED',
    token: 'test-portal-token',
    init_pricing_plan_subscription: {
        pricing_plan_subscription_id: 'sub_1',
        success_url: undefined,
        note: undefined as string | undefined,
    },
} as unknown as PortalUrl;

const portalNote = (
    PORTAL as unknown as { init_pricing_plan_subscription: { note?: string; success_url?: string } }
).init_pricing_plan_subscription;

vi.mock('@/components/providers/PortalProvider/composables/usePortal', () => ({
    usePortal: () => ref(PORTAL),
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

const paymentMethodOptions = ref<unknown[]>([]);

const CUSTOMISABLE_SUBSCRIPTION = {
    id: 'sub_1',
    billing_period: 'MONTHLY',
    pricing_plan_schedule_infos: [],
    billing_entity: { legal_name: 'ACME B.V.' },
} as unknown;

/**
 * Every child is stubbed but the layout, which owns the slots the rest is rendered into — a stub
 * renders no slots, so stubbing it would mount the screen empty and let the assertions below pass for
 * the wrong reason. `shallow` cannot express that: the layout has no script block, so it carries no
 * name for `stubs` to exempt it by. It is a template and nothing else, so rendering it costs nothing.
 */
const STUBBED_CHILDREN = [
    'Button',
    'CheckoutForm',
    'CheckoutNotAvailable',
    'CheckoutTitle',
    'EmptyStatePlaceholder',
    'ErrorNotification',
    'ExpressPaymentMethods',
    'OrderSummary',
    'PaymentIntegrationForm',
    'PlanCustomizationEditor',
    'PromotionCodeSection',
    'SecurePaymentsKPI',
    'Skeleton',
    'SubscriptionPaymentCompletedCard',
    'Typography',
];

const mountCheckout = async (
    stubOverrides: Record<string, boolean> = {},
    host?: HTMLElement,
    props: CheckoutProps = {},
) => {
    const wrapper = mount(LegacyCheckout, {
        props,
        global: {
            stubs: {
                ...Object.fromEntries(STUBBED_CHILDREN.map((name) => [name, true])),
                ...stubOverrides,
            },
            provide: host
                ? {
                      [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                          hostRef: ref(host),
                          customElementName: 'solvimon-checkout',
                      },
                  }
                : {},
        },
    });
    await flushPromises();
    // The screen's children are async components, and their dynamic imports outlive
    // `flushPromises`: left pending, they resolve after the environment is torn down.
    await vi.dynamicImportSettled();

    return wrapper;
};

const editor = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
    wrapper.findComponent({ name: 'PlanCustomizationEditor' });

const completed = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
    wrapper.findComponent({ name: 'SubscriptionPaymentCompletedCard' });

// ─── Specs ────────────────────────────────────────────────────────────────────

describe('Checkout', () => {
    beforeEach(() => {
        isPaid.value = false;
        isInvoicePreviewPending.value = false;
        isInvoicePreviewStale.value = false;
        isInvoicePreviewFailed.value = false;
        hasSubscriptionLoadFailed.value = false;
        loadInvoicePreview.mockClear();
        settleInvoicePreview.mockReset();
        settleInvoicePreview.mockResolvedValue('SETTLED');
        settleTaxIDCheck.mockReset();
        settleTaxIDCheck.mockResolvedValue(undefined);
        taxIdCheckStatus.value = undefined;
        isTaxIDCheckPending.value = false;
        isVatNumberInvalid.value = false;
        hasPaymentMethodOptionsError.value = false;
        paymentMethodOptions.value = [];
        portalNote.note = undefined;
        portalNote.success_url = undefined;
        safeUrlRedirect.mockClear();
        subscription.value = CUSTOMISABLE_SUBSCRIPTION;
        // A preview without a period leaves the express agreement no start date to state.
        invoicePreview.value = {
            id: 'inv_preview',
            periods: [{ start_at: '2026-10-09T00:00:00.000Z' }],
            tax_summary: { total_amount: { currency: 'EUR', quantity: '10.00' } },
        };
        recurringAmount.value = { currency: 'EUR', quantity: '10.00' };
        hasOneOffCharges.value = false;
    });

    describe('what the invoice charges once, and what it charges again', () => {
        beforeEach(() => {
            invoicePreview.value = {
                id: 'inv_preview',
                periods: [{ start_at: '2026-10-09T00:00:00.000Z' }],
                invoice_amount_including_tax: { currency: 'EUR', quantity: '10.00' },
                tax_summary: { total_amount: { currency: 'EUR', quantity: '10.00' } },
            };
        });

        const title = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
            wrapper.findComponent({ name: 'CheckoutTitle' });

        const expressBillingInformation = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
            wrapper
                .findComponent({ name: 'ExpressPaymentMethods' })
                .props('billingInformation') as {
                regular?: { amount: { quantity: string } };
                managementURL: string;
            };

        it("points Apple Pay at the page the element is on, not at Solvimon's own site", async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };
            recurringAmount.value = { currency: 'EUR', quantity: '8.00' };

            const wrapper = await mountCheckout();

            expect(expressBillingInformation(wrapper).managementURL).toBe(window.location.origin);
        });

        it('points Apple Pay at the management page the host names', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };
            recurringAmount.value = { currency: 'EUR', quantity: '8.00' };

            const wrapper = await mountCheckout({}, undefined, {
                configuration: { managementUrl: 'https://acme.test/account/billing' },
            });

            expect(expressBillingInformation(wrapper).managementURL).toBe(
                'https://acme.test/account/billing',
            );
        });

        it('hands the title a recurring amount of its own once the invoice holds a one-off charge', async () => {
            hasOneOffCharges.value = true;
            recurringAmount.value = { currency: 'EUR', quantity: '8.00' };

            const wrapper = await mountCheckout({ Skeleton: false });

            expect(title(wrapper).props('recurringAmount')).toEqual({
                currency: 'EUR',
                quantity: '8.00',
            });
            expect(title(wrapper).props('dueTodayAmount')).toEqual({
                currency: 'EUR',
                quantity: '10.00',
            });
        });

        it('leaves the title a single amount when nothing is charged only once', async () => {
            const wrapper = await mountCheckout({ Skeleton: false });

            expect(title(wrapper).props('recurringAmount')).toBeUndefined();
        });

        it('mandates the recurring amount in an express sheet, not the amount due today', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };
            hasOneOffCharges.value = true;
            recurringAmount.value = { currency: 'EUR', quantity: '8.00' };

            const wrapper = await mountCheckout();

            expect(expressBillingInformation(wrapper).regular?.amount).toEqual({
                currency: 'EUR',
                quantity: '8.00',
            });
        });

        it('mandates nothing recurring in an express sheet when the order does not renew', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };
            hasOneOffCharges.value = true;
            recurringAmount.value = { currency: 'EUR', quantity: '0.00' };

            const wrapper = await mountCheckout();

            expect(expressBillingInformation(wrapper).regular).toBeUndefined();
        });
    });

    it('offers the plan customization while there is still something to pay for', async () => {
        const wrapper = await mountCheckout();

        expect(editor(wrapper).exists()).toBe(true);
        expect(completed(wrapper).exists()).toBe(false);
    });

    // A customer who has paid cannot change what they bought, so offering the choice is misleading.
    it('drops the plan customization once the payment has gone through', async () => {
        isPaid.value = true;

        const wrapper = await mountCheckout();

        expect(editor(wrapper).exists()).toBe(false);
        expect(completed(wrapper).exists()).toBe(true);
    });

    // The SEPA mandate names the party collecting the money, and only this screen knows it.
    // Asserted on the rendered attribute rather than props(): the form is stubbed, and a stub
    // declares no props of its own, so props() reads undefined for everything.
    it('hands the billing entity name to the payment form', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];

        // Skeleton is stubbed for every other case, and a stub renders no slots — the payment form
        // lives inside one, so it has to be real here or nothing below it mounts.
        const wrapper = await mountCheckout({ Skeleton: false });

        expect(
            wrapper.find('payment-integration-form-stub').attributes('billing-entity-name'),
        ).toBe('ACME B.V.');
    });

    it("names the invoice's billing entity in the payment form over the subscription's", async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        invoicePreview.value = {
            ...(invoicePreview.value as object),
            billing_entity: { legal_name: 'Seller by country B.V.' },
        };

        const wrapper = await mountCheckout({ Skeleton: false });

        expect(
            wrapper.find('payment-integration-form-stub').attributes('billing-entity-name'),
        ).toBe('Seller by country B.V.');
    });

    // The payment may still go through; a second press of the button could charge twice.
    it('keeps the pay button off once a payment outcome is unconfirmed', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        const wrapper = await mountCheckout({ Skeleton: false });
        const submit = () => wrapper.find('.sv-checkout__submit');

        expect(submit().attributes('disabled')).toBe('false');

        wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('payment-failed', {
            code: 'PAYMENT_OUTCOME_UNCONFIRMED',
            message: 'Payment could not be confirmed',
        });
        await wrapper.vm.$nextTick();

        expect(submit().attributes('disabled')).toBe('true');
        expect(wrapper.find('.sv-checkout__payment-error').exists()).toBe(false);
    });

    // A failed reload keeps the options it had, but the form they fed is gone; nothing would
    // answer a submit, and the button would spin for good.
    it('keeps the pay button off while the payment methods failed to load', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        hasPaymentMethodOptionsError.value = true;
        const wrapper = await mountCheckout({ Skeleton: false });
        const submit = () => wrapper.find('.sv-checkout__submit');

        expect(wrapper.findComponent({ name: 'PaymentIntegrationForm' }).exists()).toBe(false);
        expect(submit().attributes('disabled')).toBe('true');

        const submitButton = wrapper
            .findAllComponents({ name: 'Button' })
            .find((button) => button.classes('sv-checkout__submit'));
        await submitButton?.vm.$emit('click');
        await flushPromises();

        expect(submit().attributes('loading')).toBe('false');
    });

    // Enter in a card field pays without the button; the screen must still hold the button and
    // keep the form for the redirect it may lead to.
    it('waits on a payment the form started on its own', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        const wrapper = await mountCheckout({ Skeleton: false });
        const submit = () => wrapper.find('.sv-checkout__submit');

        wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('submitting');
        await wrapper.vm.$nextTick();

        expect(submit().attributes('loading')).toBe('true');
        expect(submit().attributes('disabled')).toBe('true');
        expect(saveFormStateForRedirect).toHaveBeenCalledTimes(1);
    });

    // Adyen draws a 3DS challenge inside the form; held, the customer could not click it.
    it('leaves the form within reach while the gateway waits on the customer', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        const wrapper = await mountCheckout({ Skeleton: false });
        const form = wrapper.findComponent({ name: 'PaymentIntegrationForm' });
        const isHeld = () =>
            wrapper.find('.sv-checkout__payment-form .pointer-events-none').exists();

        form.vm.$emit('submitting');
        await wrapper.vm.$nextTick();
        expect(isHeld()).toBe(true);

        form.vm.$emit('action-required');
        await wrapper.vm.$nextTick();

        expect(isHeld()).toBe(false);
        expect(wrapper.find('.sv-checkout__payment-form [inert]').exists()).toBe(false);
        expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
    });

    // Dimming leaves the fields tabbable: the customer could switch method or retype a card and
    // press Enter while the payment they already started is on its way.
    it('holds the form out of the keyboard’s reach while a payment is on its way', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        const wrapper = await mountCheckout({ Skeleton: false });

        wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('submitting');
        await wrapper.vm.$nextTick();

        expect(wrapper.find('.sv-checkout__payment-form [inert]').exists()).toBe(true);
    });

    // The amount authorized is the preview's; paying while it reloads would charge the old one.
    it('keeps the pay button off while the invoice preview reloads', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        isInvoicePreviewPending.value = true;
        const wrapper = await mountCheckout({ Skeleton: false });

        expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
    });

    // The preview is asked for 200ms after a change; paying in between would charge the old price.
    it('keeps the pay button off while a change waits to be priced', async () => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        isInvoicePreviewStale.value = true;
        const wrapper = await mountCheckout({ Skeleton: false });

        expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
    });

    describe('the order summary while the order is priced', () => {
        const isUpdating = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
            wrapper.findComponent({ name: 'OrderSummary' }).props('isUpdating');

        it('shows the summary as updating while a change waits to be priced', async () => {
            isInvoicePreviewStale.value = true;
            expect(isUpdating(await mountCheckout({ Skeleton: false }))).toBe(true);
        });

        it('shows the summary as updating while the invoice preview reloads', async () => {
            isInvoicePreviewPending.value = true;
            expect(isUpdating(await mountCheckout({ Skeleton: false }))).toBe(true);
        });

        it('shows the summary as current once the preview is in', async () => {
            expect(isUpdating(await mountCheckout({ Skeleton: false }))).toBe(false);
        });
    });

    // Enter in a card field and an express sheet pay without the button, so the check that holds
    // a payment for the price sits where every one of them asks first.
    describe('before any payment is sent', () => {
        /** The VAT outcomes shown by the pay button, in the order the forms come. */
        const taxIdNotices = (wrapper: ReturnType<typeof mount>) =>
            wrapper
                .findAllComponents({ name: 'TaxIDCheckNotice' })
                .map((notice) => notice.props('status'));

        const validateOnSubmit = async () => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            const wrapper = await mountCheckout({ Skeleton: false });
            const form = wrapper.findComponent({ name: 'PaymentIntegrationForm' });
            const validate = form.vm.$attrs['validate-on-submit'] as () => Promise<boolean>;
            return { wrapper, validate };
        };

        it('holds the payment back on a VAT number the check rejects, and says so by the button', async () => {
            settleTaxIDCheck.mockResolvedValue('NOT_VALID');
            taxIdCheckStatus.value = 'NOT_VALID';
            const { wrapper, validate } = await validateOnSubmit();

            await expect(validate()).resolves.toBe(false);
            expect(settleInvoicePreview).not.toHaveBeenCalled();

            await wrapper.vm.$nextTick();
            expect(taxIdNotices(wrapper)).toEqual(['NOT_VALID']);
        });

        it('tells by the button that the VAT number could not be checked', async () => {
            taxIdCheckStatus.value = 'UNKNOWN';
            const { wrapper } = await validateOnSubmit();

            await wrapper.vm.$nextTick();
            expect(taxIdNotices(wrapper)).toEqual(['UNKNOWN']);
        });

        it('works the pay button while the VAT number is with the check', async () => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            isTaxIDCheckPending.value = true;
            const wrapper = await mountCheckout({ Skeleton: false });
            const submit = wrapper.find('.sv-checkout__submit');

            expect(submit.attributes('loading')).toBe('true');
            expect(submit.attributes('disabled')).toBe('true');
        });

        it('leaves the pay button alone while no VAT number is with the check', async () => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            const wrapper = await mountCheckout({ Skeleton: false });
            const submit = wrapper.find('.sv-checkout__submit');

            expect(submit.attributes('loading')).toBe('false');
            expect(submit.attributes('disabled')).toBe('false');
        });

        // The field says what is wrong with it; the check has nothing to add about a number that
        // is not one, and VIES answers such a number with no answer at all.
        it('sends no check for a VAT number the form itself rejects', async () => {
            isVatNumberInvalid.value = true;
            const { validate } = await validateOnSubmit();

            await validate();

            expect(settleTaxIDCheck).not.toHaveBeenCalled();
        });

        it('says nothing by the button while no VAT number is held back', async () => {
            const { wrapper } = await validateOnSubmit();

            expect(taxIdNotices(wrapper)).toEqual([]);
        });

        it('holds the payment back when the VAT number could not be checked', async () => {
            settleTaxIDCheck.mockResolvedValue('UNKNOWN');
            const { validate } = await validateOnSubmit();

            await expect(validate()).resolves.toBe(false);
        });

        // The platforms that do not check tax ids answer with no outcome at all.
        it('pays on without an outcome from the VAT check', async () => {
            settleTaxIDCheck.mockResolvedValue(undefined);
            const { validate } = await validateOnSubmit();

            await expect(validate()).resolves.toBe(true);
        });

        it('waits for the price of the form as it is', async () => {
            const { validate } = await validateOnSubmit();

            await expect(validate()).resolves.toBe(true);
            expect(settleInvoicePreview).toHaveBeenCalledTimes(1);
        });

        it('holds the payment back, and says so, when the price cannot be brought up to date', async () => {
            settleInvoicePreview.mockResolvedValue('FAILED');
            const { wrapper, validate } = await validateOnSubmit();

            await expect(validate()).resolves.toBe(false);
            await wrapper.vm.$nextTick();
            expect(wrapper.find('.sv-checkout__payment-error').exists()).toBe(true);
        });

        // Nothing failed: the customer changed the order, and needs to see its new price first.
        it('says the price changed when the customer changed the order while it waited', async () => {
            settleInvoicePreview.mockResolvedValue('CHANGED');
            const { wrapper, validate } = await validateOnSubmit();

            await expect(validate()).resolves.toBe(false);
            await wrapper.vm.$nextTick();
            expect(wrapper.find('.sv-checkout__payment-error').attributes('title')).toMatch(
                /price changed/i,
            );
        });

        // A card gateway reads the amount and the order only once it hands its token back.
        it('sends the amount and the order of the moment the price settled', async () => {
            const { wrapper, validate } = await validateOnSubmit();
            const form = () => wrapper.findComponent({ name: 'PaymentIntegrationForm' });

            await validate();
            amountValue.current!.value = { currency: 'EUR', quantity: '50.00' };
            await wrapper.vm.$nextTick();

            expect(form().vm.$attrs.amount).toEqual({ currency: 'EUR', quantity: '10.00' });

            form().vm.$emit('payment-failed', { message: 'Declined' });
            await wrapper.vm.$nextTick();

            expect(form().vm.$attrs.amount).toEqual({ currency: 'EUR', quantity: '50.00' });
        });

        it('locks the order while the payment is out, and frees it once it fails', async () => {
            const { wrapper, validate } = await validateOnSubmit();
            const locked = () =>
                ['CheckoutForm', 'PlanCustomizationEditor', 'PromotionCodeSection'].map(
                    (name) => wrapper.findComponent({ name }).attributes('inert') !== undefined,
                );

            expect(locked()).toEqual([false, false, false]);

            await validate();
            await wrapper.vm.$nextTick();
            expect(locked()).toEqual([true, true, true]);

            wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('invalid');
            await wrapper.vm.$nextTick();
            expect(locked()).toEqual([false, false, false]);
        });
    });

    // The form is kept for a redirect; a payment that ends on this page leaves no personal data.
    it.each([
        ['fails', 'payment-failed', [{ message: 'Declined' }]],
        ['is not submitted', 'invalid', []],
        ['succeeds', 'payment-success', []],
    ])('clears the form kept for a redirect when a payment %s', async (_, event, args) => {
        paymentMethodOptions.value = [{ integration: { payment_gateway: { variant: 'ADYEN' } } }];
        const wrapper = await mountCheckout({ Skeleton: false });
        clearSavedFormState.mockClear();

        wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit(event, ...args);
        await wrapper.vm.$nextTick();

        expect(clearSavedFormState).toHaveBeenCalledTimes(1);
    });

    describe('when it cannot load', () => {
        const summaryRetry = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
            wrapper
                .findAllComponents({ name: 'Button' })
                .find((button) => button.classes('sv-checkout__order-summary-retry'));

        it('says the checkout is not available when the subscription cannot be loaded', async () => {
            subscription.value = undefined;
            invoicePreview.value = undefined;
            hasSubscriptionLoadFailed.value = true;

            const wrapper = await mountCheckout();

            expect(wrapper.findComponent({ name: 'CheckoutNotAvailable' }).exists()).toBe(true);
            expect(wrapper.find('.sv-skeleton').exists()).toBe(false);
        });

        it('offers to price the order again when its first price fails, and asks again', async () => {
            invoicePreview.value = undefined;
            isInvoicePreviewFailed.value = true;

            const wrapper = await mountCheckout({ EmptyStatePlaceholder: false });
            const retry = summaryRetry(wrapper);
            expect(retry).toBeDefined();

            retry?.vm.$emit('click');

            expect(loadInvoicePreview).toHaveBeenCalledTimes(1);
        });

        it('shows the price, not the retry, once a preview is there', async () => {
            isInvoicePreviewFailed.value = true;

            const wrapper = await mountCheckout({ EmptyStatePlaceholder: false });

            expect(summaryRetry(wrapper)).toBeUndefined();
        });
    });

    describe('solvimon-payment-succeeded', () => {
        const payInHost = async (listener: (event: Event) => void) => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            const host = document.createElement('div');
            host.addEventListener('solvimon-payment-succeeded', listener);
            const wrapper = await mountCheckout({ Skeleton: false }, host);
            wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('payment-success');
            await wrapper.vm.$nextTick();

            return wrapper;
        };

        it('is sent once with the subscription, bubbling, and can be cancelled', async () => {
            const listener = vi.fn();
            await payInHost(listener);

            expect(listener).toHaveBeenCalledOnce();
            expect(listener.mock.calls[0][0]).toMatchObject({
                detail: { componentName: 'solvimon-checkout', subscriptionId: 'sub_1' },
                bubbles: true,
                composed: true,
                cancelable: true,
            });
        });

        it('is followed by the redirect to the success URL', async () => {
            portalNote.success_url = 'https://example.com/thanks';
            await payInHost(() => {});

            expect(safeUrlRedirect).toHaveBeenCalledWith('https://example.com/thanks');
        });

        it('keeps the customer on the page when a listener cancels it', async () => {
            portalNote.success_url = 'https://example.com/thanks';
            const wrapper = await payInHost((event) => event.preventDefault());

            expect(safeUrlRedirect).not.toHaveBeenCalled();
            expect(
                wrapper
                    .findComponent({ name: 'PaymentIntegrationForm' })
                    .attributes('redirects-on-success'),
            ).toBe('false');
        });
    });

    // A code restored with the form from a redirect is priced and sent, so it has to be on screen
    // where the customer can see and remove it.
    it('shows a promotion code the form was given', async () => {
        const wrapper = await mountCheckout();

        checkoutFormValue.current!.value.promotionCode = 'SPRING';
        await wrapper.vm.$nextTick();

        expect(
            wrapper.findComponent({ name: 'PromotionCodeSection' }).attributes('promotioncode'),
        ).toBe('SPRING');
    });

    describe('terms and conditions', () => {
        it('shows the merchant note in the aside, below the secure payments line', async () => {
            portalNote.note = 'By subscribing you agree to the [terms](https://example.com).';

            const wrapper = await mountCheckout();

            // Asserted by position, not just presence: `.sv-checkout__terms` exists wherever it sits.
            expect(wrapper.find('.sv-layout__aside .sv-checkout__terms').exists()).toBe(true);
        });

        it('shows nothing when the checkout page carries no note', async () => {
            const wrapper = await mountCheckout();

            expect(wrapper.find('.sv-checkout__terms').exists()).toBe(false);
        });

        it('shows nothing for a note of only whitespace', async () => {
            portalNote.note = '   \n  ';

            const wrapper = await mountCheckout();

            expect(wrapper.find('.sv-checkout__terms').exists()).toBe(false);
        });

        // The note is only ever an agreement to pay, so it has no place once payment is done.
        it('drops the note once the payment has gone through', async () => {
            portalNote.note = 'By subscribing you agree.';
            isPaid.value = true;

            const wrapper = await mountCheckout();

            expect(wrapper.find('.sv-checkout__terms').exists()).toBe(false);
        });
    });

    describe('express payment methods', () => {
        beforeEach(() => {
            mockExperimentalFeatures.value = { 'express-checkout': false };
        });

        // The Apple Pay button could charge a customer with nothing happening on screen, so it is
        // only offered where the merchant has opted into express checkout.
        it('offers none while express checkout is off', async () => {
            const wrapper = await mountCheckout();

            expect(wrapper.findComponent({ name: 'ExpressPaymentMethods' }).exists()).toBe(false);
        });

        it('offers them once the merchant opts in', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };

            const wrapper = await mountCheckout();

            expect(wrapper.findComponent({ name: 'ExpressPaymentMethods' }).exists()).toBe(true);
        });

        // An address speaks `postal_code` and `line1`; the form has `postalCode` and
        // `addressLine1`. Spreading one into the other dropped both on the floor.
        it('writes what an express sheet collected into the checkout form', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };

            const wrapper = await mountCheckout();

            wrapper
                .findComponent({ name: 'ExpressPaymentMethods' })
                .vm.$emit('update-billing-information', {
                    line1: 'Main street 1',
                    line2: 'Second floor',
                    postal_code: '1000AA',
                    city: 'Amsterdam',
                    state: 'NH',
                    country: 'NL',
                    email: 'customer@example.com',
                });

            expect(updateInitialState).toHaveBeenCalledWith({
                addressLine1: 'Main street 1',
                addressLine2: 'Second floor',
                postalCode: '1000AA',
                city: 'Amsterdam',
                state: 'NH',
                country: 'NL',
                email: 'customer@example.com',
            });
        });

        // The sheet is mounted beside the payment forms, not inside them, so only this screen can
        // tell them to hold off; they take an Enter in their card fields without being asked.
        describe('while a wallet payment is on its way', () => {
            const heldOff = (wrapper: ReturnType<typeof mount>) =>
                wrapper
                    .findComponent({ name: 'PaymentIntegrationForm' })
                    .attributes('payment-in-flight-elsewhere');

            const paying = async () => {
                mockExperimentalFeatures.value = { 'express-checkout': true };
                paymentMethodOptions.value = [
                    { integration: { payment_gateway: { variant: 'ADYEN' } } },
                ];
                const wrapper = await mountCheckout({ Skeleton: false });
                wrapper.findComponent({ name: 'ExpressPaymentMethods' }).vm.$emit('submitting');
                await wrapper.vm.$nextTick();
                return wrapper;
            };

            it('tells the payment forms to hold off, and works the pay button', async () => {
                const wrapper = await paying();

                expect(heldOff(wrapper)).toBe('true');
                expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
            });

            it('lets them pay again once the wallet payment is over', async () => {
                const wrapper = await paying();

                wrapper
                    .findComponent({ name: 'ExpressPaymentMethods' })
                    .vm.$emit('payment-failed', new Error('Apple Pay payment was not authorized'));
                await wrapper.vm.$nextTick();

                expect(heldOff(wrapper)).toBe('false');
            });

            // Checked after the price settles as well as before it: the awaits in between are
            // long enough for a redirect return to claim the payment.
            it('turns the sheet down when a payment starts while the price settles', async () => {
                mockExperimentalFeatures.value = { 'express-checkout': true };
                paymentMethodOptions.value = [
                    { integration: { payment_gateway: { variant: 'ADYEN' } } },
                ];
                const wrapper = await mountCheckout({ Skeleton: false });
                const express = wrapper.findComponent({ name: 'ExpressPaymentMethods' });
                vi.mocked(settleInvoicePreview).mockImplementationOnce(async () => {
                    wrapper
                        .findComponent({ name: 'PaymentIntegrationForm' })
                        .vm.$emit('submitting');
                    return 'SETTLED';
                });

                const validate = express.props('validateOnSubmit') as () => Promise<boolean>;

                await expect(validate()).resolves.toBe(false);
            });

            // The sheet pays where it stands and reports a 3DS step it cannot take as a failure,
            // so there is no return to restore the customer's details for.
            it('saves none of the customer’s details for a redirect', async () => {
                vi.mocked(saveFormStateForRedirect).mockClear();

                await paying();

                expect(saveFormStateForRedirect).not.toHaveBeenCalled();
            });
        });

        // The sheet is not inside the held payment form, so a card payment on its way does not
        // stop the customer opening it.
        describe('while a card payment is on its way', () => {
            const cardPaying = async () => {
                mockExperimentalFeatures.value = { 'express-checkout': true };
                paymentMethodOptions.value = [
                    { integration: { payment_gateway: { variant: 'ADYEN' } } },
                ];
                const wrapper = await mountCheckout({ Skeleton: false });
                wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('submitting');
                await wrapper.vm.$nextTick();
                return wrapper;
            };

            it('turns the wallet sheet down rather than taking a second payment', async () => {
                const wrapper = await cardPaying();
                const validate = wrapper
                    .findComponent({ name: 'ExpressPaymentMethods' })
                    .props('validateOnSubmit') as () => Promise<boolean>;

                await expect(validate()).resolves.toBe(false);
                expect(settleInvoicePreview).not.toHaveBeenCalled();
            });

            // Turning the sheet down must not read as the card payment's outcome.
            it('keeps waiting on the card payment when the sheet reports its refusal', async () => {
                const wrapper = await cardPaying();

                wrapper
                    .findComponent({ name: 'ExpressPaymentMethods' })
                    .vm.$emit('payment-failed', new Error('The checkout form is incomplete'));
                await wrapper.vm.$nextTick();

                expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
                expect(wrapper.find('.sv-checkout__payment-error').exists()).toBe(false);
            });
        });

        it('says so when an express payment does not go through', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };

            const wrapper = await mountCheckout();

            wrapper
                .findComponent({ name: 'ExpressPaymentMethods' })
                .vm.$emit('payment-failed', new Error('Apple Pay payment was not authorized'));
            await wrapper.vm.$nextTick();

            expect(wrapper.find('.sv-checkout__payment-error').exists()).toBe(true);
        });

        // The sheet closes with nothing on screen, and "try again" is the double charge.
        it('says not to pay again when an express payment is unconfirmed', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };

            const wrapper = await mountCheckout();

            wrapper.findComponent({ name: 'ExpressPaymentMethods' }).vm.$emit(
                'payment-failed',
                Object.assign(new Error('Apple Pay payment could not be confirmed'), {
                    code: 'PAYMENT_OUTCOME_UNCONFIRMED',
                }),
            );
            await wrapper.vm.$nextTick();

            expect(wrapper.find('.sv-checkout__payment-error').attributes('title')).toContain(
                'do not pay again',
            );
        });
    });

    describe('after an unconfirmed payment', () => {
        afterEach(() => {
            mockExperimentalFeatures.value = { 'express-checkout': false };
        });

        const reportUnconfirmed = (wrapper: Awaited<ReturnType<typeof mountCheckout>>) =>
            wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('payment-failed', {
                code: 'PAYMENT_OUTCOME_UNCONFIRMED',
                message: 'Payment could not be confirmed',
            });

        // The card form is out of reach, but an express sheet is a second way to pay.
        it('offers no express payment method while the first payment may still go through', async () => {
            mockExperimentalFeatures.value = { 'express-checkout': true };
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            const wrapper = await mountCheckout({ Skeleton: false });
            expect(wrapper.findComponent({ name: 'ExpressPaymentMethods' }).exists()).toBe(true);

            reportUnconfirmed(wrapper);
            await flushPromises();

            expect(wrapper.findComponent({ name: 'ExpressPaymentMethods' }).exists()).toBe(false);
        });

        it('keeps the pay button off after a later failure is reported', async () => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            const wrapper = await mountCheckout({ Skeleton: false });

            reportUnconfirmed(wrapper);
            await flushPromises();
            wrapper.findComponent({ name: 'PaymentIntegrationForm' }).vm.$emit('payment-failed', {
                code: 'AUTHORIZATION_FAILED',
                message: 'Payment failed',
            });
            await flushPromises();

            expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
        });
    });

    describe('a flow that cannot take a payment yet', () => {
        afterEach(() => {
            mockExperimentalFeatures.value['express-checkout'] = false;
        });

        const mountWithoutPayment = async (
            overrides: Partial<CheckoutSource> = {},
            {
                renderStubDefaultSlot = false,
                stubs = {},
            }: { renderStubDefaultSlot?: boolean; stubs?: Record<string, Component> } = {},
        ) => {
            const view = useCheckoutView({} as never);
            const source: CheckoutSource = {
                ...view,
                isShippingAddressRequired: false,
                promotionCode: {
                    code: ref(null),
                    isPending: ref(false),
                    errorMessage: ref(null),
                    apply: vi.fn(),
                    remove: vi.fn(),
                },
                canPay: ref(true),
                successUrl: ref(undefined),
                note: ref(undefined),
                ...overrides,
            };
            const wrapper = mount(Checkout, {
                props: { source },
                global: {
                    renderStubDefaultSlot,
                    stubs: {
                        ...Object.fromEntries(STUBBED_CHILDREN.map((name) => [name, true])),
                        Skeleton: false,
                        ...stubs,
                    },
                },
            });
            await flushPromises();
            await vi.dynamicImportSettled();
            return wrapper;
        };

        /** The editor is loaded on demand, and a plain stub of it would not know its props. */
        const PlanCustomizationEditorStub = defineComponent({
            name: 'PlanCustomizationEditor',
            props: {
                title: String,
                subscription: Object,
                seatsValues: Array,
                initialSeatsValues: Array,
                maxSeatsValues: Array,
                editableConfigIds: Array,
                hidePricingChoices: Boolean,
            },
            setup:
                (_props, { slots }) =>
                () =>
                    h('div', slots.default?.()),
        });

        const planCustomization = (
            key: string,
            overrides: Partial<CheckoutPlanCustomization> = {},
        ): CheckoutPlanCustomization => ({
            key,
            subscription: { id: `sub_${key}`, billing_period: 'MONTHLY' } as never,
            seatsValues: ref([{ pricing_item_config_id: `pic_${key}`, number: '3' }]),
            unitsValues: ref([]),
            minimums: {
                seatsValues: [{ pricing_item_config_id: `pic_${key}`, number: '2' }],
                unitsValues: [],
            },
            maximums: {
                seatsValues: [{ pricing_item_config_id: `pic_${key}`, number: '9' }],
                unitsValues: [],
            },
            editableConfigIds: [`pic_${key}`],
            ...overrides,
        });

        const promotionCodeOf = (code: string | null, errorMessage: string | null = null) => ({
            isAllowed: ref(true),
            code: ref(code),
            isPending: ref(false),
            errorMessage: ref(errorMessage),
            apply: vi.fn(),
            remove: vi.fn(),
        });

        it('says payment is not available, offers no way to pay and keeps Pay off', async () => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            mockExperimentalFeatures.value['express-checkout'] = true;
            const wrapper = await mountWithoutPayment();

            expect(wrapper.find('.sv-checkout__payment-unavailable').exists()).toBe(true);
            expect(wrapper.find('.sv-checkout__payment-methods-empty').exists()).toBe(false);
            expect(wrapper.findComponent({ name: 'PaymentIntegrationForm' }).exists()).toBe(false);
            expect(wrapper.findComponent({ name: 'ExpressPaymentMethods' }).exists()).toBe(false);
            expect(wrapper.find('.sv-checkout__submit').attributes('disabled')).toBe('true');
        });

        it('shows a form per customer the flow lists, in its order, in place of its own form', async () => {
            const view = useCheckoutView({} as never);
            const display = { email: 'READ_ONLY' as const };
            const wrapper = await mountWithoutPayment({
                customerForms: shallowRef([
                    { key: '0', form: view.checkoutForm, title: 'Acme', isTypeLocked: true },
                    { key: '1', form: view.checkoutForm, title: 'Jane Doe', display },
                ]),
            });
            const forms = wrapper.findAllComponents({ name: 'CheckoutForm' });

            expect(forms.map((form) => form.props('title'))).toStrictEqual(['Acme', 'Jane Doe']);
            expect(forms[0].props('isTypeLocked')).toBe(true);
            expect(forms[1].props('display')).toStrictEqual(display);
        });

        it('shows a section per subscription the flow lists, bounded and without pricing choices', async () => {
            const wrapper = await mountWithoutPayment(
                {
                    planCustomizations: shallowRef([
                        planCustomization('0', { title: 'Platform' }),
                        planCustomization('1', { title: 'Hardware' }),
                    ]),
                },
                { stubs: { PlanCustomizationEditor: PlanCustomizationEditorStub } },
            );
            const editors = wrapper.findAllComponents({ name: 'PlanCustomizationEditor' });

            expect(editors.map((section) => section.props('title'))).toStrictEqual([
                'Platform',
                'Hardware',
            ]);
            expect(editors[1].props()).toMatchObject({
                subscription: { id: 'sub_1' },
                seatsValues: [{ pricing_item_config_id: 'pic_1', number: '3' }],
                initialSeatsValues: [{ pricing_item_config_id: 'pic_1', number: '2' }],
                maxSeatsValues: [{ pricing_item_config_id: 'pic_1', number: '9' }],
                editableConfigIds: ['pic_1'],
                hidePricingChoices: true,
            });
            expect(
                wrapper.findComponent({ name: 'OrderSummary' }).props('subscriptions'),
            ).toStrictEqual([
                { id: 'sub_0', billing_period: 'MONTHLY' },
                { id: 'sub_1', billing_period: 'MONTHLY' },
            ]);
        });

        it('lists the usage of every schedule the flow charges, and an add-on only once enabled', async () => {
            const usagePricing = (id: string, extra: Record<string, unknown> = {}) => ({
                id,
                ...extra,
                items: [
                    {
                        id: `${id}_item`,
                        product_items: [{ name: id, model_type: 'USAGE_BASED' }],
                        configs: [
                            {
                                id: `${id}_config`,
                                details: {
                                    pricing_type: 'FLAT',
                                    bands: [{ amount: { quantity: '0.05', currency: 'EUR' } }],
                                },
                            },
                        ],
                    },
                ],
            });
            const scheduleOf = (id: string, pricings: unknown[]) =>
                ({
                    id,
                    pricing_plan_version: {
                        pricing_categories: [
                            { product_category: { id: 'cat', name: 'Usage' }, pricings },
                        ],
                    },
                    pricing_plan_schedule: { id },
                }) as never;
            const withAddon = scheduleOf('pps_addon', [
                usagePricing('Add-on usage', { product_type: 'ADDON' }),
            ]);
            const summary = async (chargedSchedules: ChargedSchedule[]) =>
                (await mountWithoutPayment({ chargedSchedules: shallowRef(chargedSchedules) }))
                    .findComponent({ name: 'OrderSummary' })
                    .props() as { isUsageBased: boolean; usagePriceGroups: unknown[] };

            expect(
                await summary([{ scheduleInfo: withAddon, enabledPricingIds: [] }]),
            ).toMatchObject({ isUsageBased: false, usagePriceGroups: [] });

            const listed = await summary([
                { scheduleInfo: withAddon, enabledPricingIds: [] },
                {
                    scheduleInfo: scheduleOf('pps_usage', [usagePricing('Transactions')]),
                    enabledPricingIds: [],
                },
            ]);
            expect(listed.isUsageBased).toBe(true);
            expect(listed.usagePriceGroups).toHaveLength(1);
        });

        it('leaves out the section of a subscription with nothing to change', async () => {
            const wrapper = await mountWithoutPayment({
                planCustomizations: shallowRef([planCustomization('0', { seatsValues: ref([]) })]),
            });

            expect(wrapper.findComponent({ name: 'PlanCustomizationEditor' }).exists()).toBe(false);
        });

        it('shows the promotion code of each subscription, and its error, in its own section', async () => {
            const wrapper = await mountWithoutPayment(
                {
                    promotionCode: { ...promotionCodeOf(null), isAllowed: ref(false) },
                    planCustomizations: shallowRef([
                        planCustomization('0', { promotionCode: promotionCodeOf('SPRING') }),
                        planCustomization('1', {
                            promotionCode: promotionCodeOf(
                                null,
                                'This promotion code is not valid.',
                            ),
                        }),
                    ]),
                },
                {
                    renderStubDefaultSlot: true,
                    stubs: { PlanCustomizationEditor: PlanCustomizationEditorStub },
                },
            );
            const sections = wrapper.findAllComponents({ name: 'PlanCustomizationEditor' });

            expect(
                sections.map((section) =>
                    section.findComponent({ name: 'PromotionCodeSection' }).props('promotionCode'),
                ),
            ).toStrictEqual(['SPRING', null]);
            expect(sections[0].findComponent({ name: 'ErrorNotification' }).exists()).toBe(false);
            expect(sections[1].findComponent({ name: 'ErrorNotification' }).props('title')).toBe(
                'This promotion code is not valid.',
            );
            expect(wrapper.find('.sv-checkout__promotion-code').exists()).toBe(true);
            expect(wrapper.findAllComponents({ name: 'PromotionCodeSection' })).toHaveLength(2);
        });

        it('links back to where the customer came from without paying', async () => {
            const wrapper = await mountWithoutPayment(
                { cancelUrl: ref('https://shop.test/cancel') },
                { renderStubDefaultSlot: true },
            );

            expect(wrapper.find('.sv-checkout__cancel a').attributes('href')).toBe(
                'https://shop.test/cancel',
            );
        });

        it('names the seller of the invoice in the way back', async () => {
            const wrapper = await mountWithoutPayment(
                {
                    cancelUrl: ref('https://shop.test/cancel'),
                    invoicePreview: ref({
                        billing_entity: { legal_name: 'Solvimon' },
                    } as unknown as Invoice),
                    subscription: ref({
                        billing_entity: { legal_name: 'Template seller' },
                    } as unknown as PricingPlanSubscriptionExpanded),
                },
                { renderStubDefaultSlot: true },
            );

            expect(wrapper.find('.sv-checkout__cancel a').text()).toBe(
                'Cancel and return to Solvimon',
            );
        });

        it('names the subscription seller in the way back until the invoice is priced', async () => {
            const wrapper = await mountWithoutPayment(
                {
                    cancelUrl: ref('https://shop.test/cancel'),
                    invoicePreview: ref(undefined),
                    subscription: ref({
                        billing_entity: { legal_name: 'ACME B.V.' },
                    } as unknown as PricingPlanSubscriptionExpanded),
                },
                { renderStubDefaultSlot: true },
            );

            expect(wrapper.find('.sv-checkout__cancel a').text()).toBe(
                'Cancel and return to ACME B.V.',
            );
        });

        it('offers a plain way back when no seller is known', async () => {
            const wrapper = await mountWithoutPayment(
                {
                    cancelUrl: ref('https://shop.test/cancel'),
                    invoicePreview: ref(undefined),
                    subscription: ref(undefined),
                },
                { renderStubDefaultSlot: true },
            );

            expect(wrapper.find('.sv-checkout__cancel a').text()).toBe('Cancel and return');
        });

        it('offers no way back when the flow has no cancel URL', async () => {
            const wrapper = await mountWithoutPayment({}, { renderStubDefaultSlot: true });

            expect(wrapper.find('.sv-checkout__cancel').exists()).toBe(false);
        });

        it('shows no customer form when the flow lists none', async () => {
            const wrapper = await mountWithoutPayment({ customerForms: ref([]) });

            expect(wrapper.findComponent({ name: 'CheckoutForm' }).exists()).toBe(false);
        });
    });

    describe('a flow that finishes the order itself once it is paid', () => {
        const awaitCompletion = vi.fn();
        const recoverPaymentFailure = vi.fn();

        beforeEach(() => {
            awaitCompletion.mockReset();
            recoverPaymentFailure.mockReset();
        });

        afterEach(() => {
            mockExperimentalFeatures.value['express-checkout'] = false;
        });

        const mountFlow = async (
            payment: Partial<NonNullable<CheckoutSource['payment']>> = {},
            canPay = true,
        ) => {
            paymentMethodOptions.value = [
                { integration: { payment_gateway: { variant: 'ADYEN' } } },
            ];
            const view = useCheckoutView({} as never);
            const source: CheckoutSource = {
                ...view,
                isShippingAddressRequired: false,
                promotionCode: {
                    code: ref(null),
                    isPending: ref(false),
                    errorMessage: ref(null),
                    apply: vi.fn(),
                    remove: vi.fn(),
                },
                payment: {
                    paymentMethodOptions: view.paymentMethodOptions,
                    isPaymentMethodsPending: ref(false),
                    hasPaymentMethodOptionsError: ref(false),
                    retryPaymentMethodOptions: vi.fn(),
                    authorizationContext: ref(undefined),
                    awaitCompletion,
                    recoverPaymentFailure,
                    ...payment,
                },
                canPay: ref(canPay),
                successUrl: ref('https://shop.test/done'),
                note: ref(undefined),
                saveFormStateForRedirect: undefined,
                clearSavedFormState: undefined,
            };
            const wrapper = mount(Checkout, {
                props: { source },
                global: {
                    stubs: {
                        ...Object.fromEntries(STUBBED_CHILDREN.map((name) => [name, true])),
                        Skeleton: false,
                    },
                },
            });
            await flushPromises();
            await vi.dynamicImportSettled();
            const form = () => wrapper.findComponent({ name: 'PaymentIntegrationForm' });
            const submit = () => wrapper.find('.sv-checkout__submit');
            return { wrapper, form, submit };
        };

        // Enter in a card field pays without the button, which the flow keeps off.
        it('holds a payment back that the flow cannot take yet', async () => {
            const { form } = await mountFlow({}, false);
            const validate = form().vm.$attrs['validate-on-submit'] as () => Promise<boolean>;

            await expect(validate()).resolves.toBe(false);
        });

        it('offers its payment methods in the country the flow knows when the form has none', async () => {
            const { wrapper, form } = await mountFlow({ countryCode: ref('BE') });
            checkoutFormValue.current!.value.country = undefined;
            await wrapper.vm.$nextTick();

            expect(form().exists()).toBe(true);
            expect(form().attributes('country-code')).toBe('BE');
            expect(wrapper.find('.sv-checkout__payment-methods-empty').exists()).toBe(false);
        });

        it("offers its payment methods in the flow's country over the form's", async () => {
            const { form } = await mountFlow({ countryCode: ref('DE') });

            expect(checkoutFormValue.current!.value.country).toBe('NL');
            expect(form().attributes('country-code')).toBe('DE');
        });

        it('asks for the billing country when neither the form nor the flow knows it', async () => {
            const { wrapper, form } = await mountFlow();
            checkoutFormValue.current!.value.country = undefined;
            await wrapper.vm.$nextTick();

            expect(form().exists()).toBe(false);
            expect(wrapper.find('.sv-checkout__payment-methods-empty').exists()).toBe(true);
        });

        it('offers its payment methods, and no express payment when it gives no sheet pricing', async () => {
            mockExperimentalFeatures.value['express-checkout'] = true;
            const { wrapper, form, submit } = await mountFlow();

            expect(form().exists()).toBe(true);
            expect(wrapper.find('.sv-checkout__payment-unavailable').exists()).toBe(false);
            expect(wrapper.findComponent({ name: 'ExpressPaymentMethods' }).exists()).toBe(false);
            expect(submit().attributes('disabled')).toBe('false');
        });

        it('waits on the flow after the payment, rather than marking it paid and redirecting', async () => {
            const { wrapper, form, submit } = await mountFlow();

            form().vm.$emit('payment-success');
            await wrapper.vm.$nextTick();

            expect(awaitCompletion).toHaveBeenCalledTimes(1);
            expect(isPaid.value).toBe(false);
            expect(
                wrapper.findComponent({ name: 'SubscriptionPaymentCompletedCard' }).exists(),
            ).toBe(false);
            expect(submit().attributes('loading')).toBe('true');
        });

        // The gateway has swapped its fields for a confirmation by the time the flow is waiting,
        // and it waits for up to a minute. Inert over the form would take that confirmation out of
        // the accessibility tree for all of it, so the hold stops at the keyboard here.
        it('leaves the confirmation within reach while it waits, holding the form as before', async () => {
            const { wrapper, form } = await mountFlow();

            form().vm.$emit('payment-success');
            await wrapper.vm.$nextTick();

            expect(form().element.closest('[inert]')).toBe(null);
            expect(wrapper.find('.sv-checkout__payment-form .pointer-events-none').exists()).toBe(
                true,
            );
        });

        // A session waits on its own completion after a payment, so the branch that does the
        // waiting is the one that has to let the wallet's hold go with it.
        it('lets the wallet’s hold go once its payment is through', async () => {
            mockExperimentalFeatures.value['express-checkout'] = true;
            const { wrapper, form } = await mountFlow({
                updateInvoicePreviewOnBillingInformationChange: vi.fn(),
            });

            wrapper.findComponent({ name: 'ExpressPaymentMethods' }).vm.$emit('submitting');
            await wrapper.vm.$nextTick();
            wrapper.findComponent({ name: 'ExpressPaymentMethods' }).vm.$emit('payment-success');
            await wrapper.vm.$nextTick();

            expect(awaitCompletion).toHaveBeenCalledTimes(1);
            expect(form().attributes('payment-in-flight-elsewhere')).toBe('false');
        });

        it('hands the failure to the flow before it shows it', async () => {
            const { wrapper, form, submit } = await mountFlow();
            const error = { code: 'AUTHORIZATION_FAILED', message: 'Payment failed', error: 400 };

            form().vm.$emit('submitting');
            form().vm.$emit('payment-failed', error);
            await wrapper.vm.$nextTick();

            expect(recoverPaymentFailure).toHaveBeenCalledWith(error);
            expect(submit().attributes('loading')).toBe('false');
        });

        it('says the price changed when the flow priced the order again', async () => {
            recoverPaymentFailure.mockReturnValue('PRICE_CHANGED');
            const { wrapper, form, submit } = await mountFlow();

            form().vm.$emit('submitting');
            form().vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED', message: 'x' });
            await wrapper.vm.$nextTick();

            expect(wrapper.find('.sv-checkout__payment-error').attributes('title')).toMatch(
                /price changed/i,
            );
            expect(submit().attributes('loading')).toBe('false');
        });

        it('shows the failure as any other when the flow cannot recover it', async () => {
            const { wrapper, form } = await mountFlow();

            form().vm.$emit('submitting');
            form().vm.$emit('payment-failed', { code: 'AUTHORIZATION_FAILED' });
            await wrapper.vm.$nextTick();

            expect(wrapper.find('.sv-checkout__payment-error').attributes('title')).toMatch(
                /did not go through/i,
            );
        });
    });
});

describe('Checkout — solvimon-ready', () => {
    const PREVIEW = {
        id: 'inv_preview',
        periods: [{ start_at: '2026-10-09T00:00:00.000Z' }],
        tax_summary: { total_amount: { currency: 'EUR', quantity: '10.00' } },
    };

    const mountInHost = async () => {
        const host = document.createElement('div');
        const readies = vi.fn();
        host.addEventListener('solvimon-ready', readies);
        mount(LegacyCheckout, {
            global: {
                stubs: Object.fromEntries(STUBBED_CHILDREN.map((name) => [name, true])),
                provide: {
                    [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                        hostRef: ref(host),
                        customElementName: 'solvimon-checkout',
                    },
                },
            },
        });
        await flushPromises();
        await vi.dynamicImportSettled();

        return readies;
    };

    beforeEach(() => {
        isPaid.value = false;
        subscription.value = undefined;
        invoicePreview.value = undefined;
    });

    // The view's values are plain objects in this spec, so each case sets them before mounting.
    it('is not sent while the first price is still loading', async () => {
        subscription.value = CUSTOMISABLE_SUBSCRIPTION;

        expect(await mountInHost()).not.toHaveBeenCalled();
    });

    it('is sent once the subscription and the first price have loaded, bubbling', async () => {
        subscription.value = CUSTOMISABLE_SUBSCRIPTION;
        invoicePreview.value = PREVIEW;

        const readies = await mountInHost();

        expect(readies).toHaveBeenCalledOnce();
        expect(readies.mock.calls[0][0]).toMatchObject({ bubbles: true, composed: true });
    });
});
