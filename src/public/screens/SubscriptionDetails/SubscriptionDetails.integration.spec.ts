import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import type { Plugin } from 'vue';
import type {
    CustomerWalletBalanceItem,
    PaymentMethod,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import SubscriptionDetails from './SubscriptionDetails.vue';
import { createPortalScopePlugin } from '@/test-utils/portalScopePlugin';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

const { mockDispatchAction, mockCanRequestAction } = vi.hoisted(() => ({
    mockDispatchAction: vi.fn(),
    mockCanRequestAction: vi.fn<(action: string) => boolean>(() => true),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        // ErrorNotification resolves its own IntlProvider internally, which is not mounted here.
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            setup(props) {
                return () => h('div', { class: 'sv-error-notification-stub' }, props.title);
            },
        }),
        // PricingPlanSchedules resolves its own IntlProvider too.
        PricingPlanSchedules: defineComponent({
            name: 'PricingPlanSchedulesStub',
            props: { schedules: { type: Array, required: true } },
            setup(props) {
                return () =>
                    h(
                        'div',
                        { class: 'sv-pricing-plan-schedules-stub' },
                        String(props.schedules.length),
                    );
            },
        }),
        WalletBalances: defineComponent({
            name: 'WalletBalancesStub',
            props: {
                customerWalletBalances: { type: Array, required: true },
                title: String,
                showTopUpButton: Boolean,
            },
            setup(props) {
                return () =>
                    h(
                        'div',
                        { class: 'sv-wallet-balances-stub' },
                        String(props.customerWalletBalances.length),
                    );
            },
        }),
    });
});

vi.mock('@/components/providers', () => ({
    useActionDispatchProvider: () => ({
        dispatchAction: mockDispatchAction,
        canRequestAction: mockCanRequestAction,
    }),
}));

// The real modal builds its own request services, which need providers this mount does not have.
vi.mock('@/components/wallets/TopUpModal/TopUpModal.vue', () => ({
    default: defineComponent({
        name: 'TopUpModalStub',
        props: { showModal: Boolean, selectedBalanceItem: Object },
        emits: ['close', 'confirm', 'payment-success'],
        setup(props) {
            return () =>
                h('div', {
                    class: 'sv-top-up-modal-stub',
                    'data-open': String(props.showModal),
                });
        },
    }),
}));

// Builds its own auto top-up and payment method services, which need providers this mount lacks.
vi.mock('@/components/wallets/AutoTopUpModal/AutoTopUpModal.vue', () => ({
    default: defineComponent({
        name: 'AutoTopUpModalStub',
        props: { showModal: Boolean, walletBalanceItem: Object, topUpItem: Object },
        emits: ['close', 'saved', 'payment-success'],
        setup(props) {
            return () =>
                h('div', {
                    class: 'sv-auto-top-up-modal-stub',
                    'data-open': String(props.showModal),
                });
        },
    }),
}));

// Builds an auto top-up service of its own, which needs providers this mount does not have.
vi.mock('@/components/wallets/AutoTopUpCancellationModal/AutoTopUpCancellationModal.vue', () => ({
    default: defineComponent({
        name: 'AutoTopUpCancellationModalStub',
        props: { showModal: Boolean, config: Object },
        emits: ['close', 'confirmed'],
        setup(props) {
            return () =>
                h('div', {
                    class: 'sv-auto-top-up-cancellation-modal-stub',
                    'data-open': String(props.showModal),
                });
        },
    }),
}));

// Builds a subscriptions service of its own, which needs providers this mount does not have.
vi.mock(
    '@/components/subscriptions/SubscriptionCancellationModal/SubscriptionCancellationModal.vue',
    () => ({
        default: defineComponent({
            name: 'SubscriptionCancellationModalStub',
            props: { showModal: Boolean, variant: String, subscription: Object },
            emits: ['close', 'confirmed'],
            setup(props) {
                return () =>
                    h('div', {
                        class: 'sv-subscription-cancellation-modal-stub',
                        'data-open': String(props.showModal),
                        'data-variant': props.variant ?? '',
                    });
            },
        }),
    }),
);

vi.mock('@/components/subscriptions/ChargeOnDemandModal/ChargeOnDemandModal.vue', () => ({
    __esModule: true,
    default: defineComponent({
        name: 'ChargeOnDemandModalStub',
        props: {
            showModal: Boolean,
            scheduleId: String,
            items: Array,
            showViewInvoiceButton: Boolean,
        },
        emits: [
            'close',
            'invoice-created',
            'view-invoice',
            'payment-method-stored',
            'payment-failed',
        ],
        setup(props) {
            return () =>
                h('div', {
                    class: 'sv-charge-on-demand-modal-stub',
                    'data-open': String(props.showModal),
                });
        },
    }),
}));

// Loaded with `import()`, which only unwraps `default` from a module that says it is one.
vi.mock('@/public/components/CustomerPaymentAcceptors/CustomerPaymentAcceptors.vue', () => ({
    __esModule: true,
    default: defineComponent({
        name: 'CustomerPaymentAcceptorsStub',
        props: { subscription: Object, isLoading: Boolean },
        setup: () => () => h('div', { class: 'payment-acceptors-stub' }),
    }),
}));

vi.mock('@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.vue', () => ({
    default: defineComponent({
        name: 'CustomerPaymentMethodsStub',
        props: {
            paymentMethods: { type: Array, default: () => [] },
            isLoading: Boolean,
            hasError: Boolean,
            configuration: { type: Object, default: undefined },
        },
        setup(props) {
            return () =>
                h(
                    'div',
                    {
                        class: 'sv-customer-payment-methods-stub',
                        'data-has-error': String(props.hasError),
                    },
                    (props.paymentMethods as { card?: { last_four_digits?: string } }[])
                        .map(({ card }) => card?.last_four_digits)
                        .join(','),
                );
        },
    }),
}));

const mockWalletBalance = {
    wallet_id: 'w_1',
    wallet_balance: {
        open_balance: { currency: 'EUR', quantity: '100' },
    },
    charge_on_demand_pricing_items: [
        { pricing_item_id: 'prii_mine', pricing_plan_schedule_id: 'ppsc_1' },
    ],
} as unknown as CustomerWalletBalanceItem;

const sharedWalletBalance = {
    wallet_id: 'w_1',
    wallet_balance: {
        open_balance: { currency: 'EUR', quantity: '100' },
    },
    charge_on_demand_pricing_items: [
        { pricing_item_id: 'prii_mine', pricing_plan_schedule_id: 'ppsc_1', pricing_item: {} },
        { pricing_item_id: 'prii_other', pricing_plan_schedule_id: 'ppsc_other', pricing_item: {} },
    ],
} as unknown as CustomerWalletBalanceItem;

/** Undoable until it takes effect, which this one does long after the test runs. */
const CANCELLATION = { type: 'CANCEL', start_at: '2099-01-01T00:00:00Z' };

const mockSubscription = {
    id: 'ppsu_1',
    name: 'Pro plan',
    status: 'ACTIVE',
    type: 'BILLING',
    pricing_plan_schedule_infos: [
        {
            id: 'ppsc_1',
            pricing_plan_schedule: { id: 'ppsc_1', type: 'DEFAULT' },
            pricing_plan_version: { pricing_plan: { name: 'Pro plan' } },
        },
    ],
} as unknown as PricingPlanSubscriptionExpanded;

const createCard = (id: string, lastFour: string) =>
    ({
        id,
        type: 'CARD',
        status: 'ACTIVE',
        card: {
            brand: 'MASTERCARD',
            last_four_digits: lastFour,
            expiry_date: { expiry_month: 3, expiry_year: 2030 },
        },
    }) as unknown as PaymentMethod;

const subscriptionCard = createCard('pmet_subscription', '4242');
const otherPaymentMethod = createCard('pmet_other', '1111');

const subscriptionWithPaymentMethod = {
    ...mockSubscription,
    payment_method_id: 'pmet_subscription',
} as unknown as PricingPlanSubscriptionExpanded;

const mountComponent = (
    props: Record<string, unknown> = {},
    host?: HTMLElement,
    plugins: Plugin[] = [],
) =>
    mount(SubscriptionDetails, {
        props: { isLoading: false, subscription: mockSubscription, ...props },
        global: {
            plugins,
            provide: host
                ? {
                      [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                          hostRef: ref(host),
                          customElementName: 'solvimon-subscription-details',
                      },
                  }
                : {},
        },
    });

describe('SubscriptionDetails', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCanRequestAction.mockReturnValue(true);
    });

    it('renders a skeleton while loading', () => {
        const wrapper = mountComponent({ isLoading: true, subscription: undefined });

        expect(wrapper.find('.sv-skeleton').exists()).toBe(true);
        expect(wrapper.find('.sv-subscription-details__summary').exists()).toBe(false);
    });

    it('renders an error over the empty state when loading failed', () => {
        const wrapper = mountComponent({
            subscription: undefined,
            error: new Error('nope'),
        });

        expect(wrapper.find('.sv-subscription-details__error').exists()).toBe(true);
        expect(wrapper.find('.sv-subscription-details__empty-state').exists()).toBe(false);
    });

    it('renders the empty state when the subscription does not exist', () => {
        const wrapper = mountComponent({ subscription: undefined });

        expect(wrapper.find('.sv-subscription-details__empty-state').exists()).toBe(true);
        expect(wrapper.text()).toContain('Subscription not found');
    });

    it('renders the schedules as the main content', async () => {
        const wrapper = mountComponent();

        // The schedules are loaded on demand, so they are still an unresolved import here.
        // Waiting on the import itself keeps the assertion off a race the suite's size decides.
        await flushPromises();
        await vi.dynamicImportSettled();
        await flushPromises();

        expect(wrapper.find('.sv-subscription-details__schedules').exists()).toBe(true);
    });

    describe('title', () => {
        it('is the subscription name', () => {
            const wrapper = mountComponent();

            expect(wrapper.find('.sv-subscription-details__title').text()).toBe('Pro plan');
        });

        it('falls back to the pricing plan name when the subscription has none', () => {
            const wrapper = mountComponent({
                subscription: { ...mockSubscription, name: undefined },
            });

            expect(wrapper.find('.sv-subscription-details__title').text()).toBe('Pro plan');
        });

        it('falls back to the generic screen title while there is no subscription', () => {
            const wrapper = mountComponent({ isLoading: true, subscription: undefined });

            expect(wrapper.find('.sv-subscription-details__title').text()).toBe(
                'Subscription details',
            );
        });
    });

    describe('cancel subscription button', () => {
        it('is rendered when the subscription is cancellable', () => {
            const wrapper = mountComponent();

            expect(wrapper.find('.sv-subscription-details__cancel').text()).toBe(
                'Cancel subscription',
            );
        });

        it('is not rendered when the subscription is already cancelled', () => {
            const wrapper = mountComponent({
                subscription: { ...mockSubscription, inactive_periods: [CANCELLATION] },
            });

            expect(wrapper.find('.sv-subscription-details__cancel').exists()).toBe(false);
        });

        it('opens the cancellation modal when clicked, rather than handing it to the host', async () => {
            const wrapper = mountComponent();

            await wrapper.find('.sv-subscription-details__cancel').trigger('click');

            const modal = wrapper.find('.sv-subscription-cancellation-modal-stub');
            expect(modal.attributes('data-open')).toBe('true');
            expect(modal.attributes('data-variant')).toBe('CANCEL');
            expect(mockDispatchAction).not.toHaveBeenCalled();
        });

        it('keeps the modal closed until a button is used', () => {
            const wrapper = mountComponent();

            expect(
                wrapper.find('.sv-subscription-cancellation-modal-stub').attributes('data-open'),
            ).toBe('false');
        });

        it('asks the host to refetch once the cancellation is confirmed', async () => {
            const wrapper = mountComponent();

            await wrapper.find('.sv-subscription-details__cancel').trigger('click');
            wrapper
                .findComponent({ name: 'SubscriptionCancellationModalStub' })
                .vm.$emit('confirmed');

            expect(wrapper.emitted('subscription-changed')).toHaveLength(1);
        });

        it('confirms the cancellation on screen', async () => {
            const wrapper = mountComponent();

            await wrapper.find('.sv-subscription-details__cancel').trigger('click');
            wrapper
                .findComponent({ name: 'SubscriptionCancellationModalStub' })
                .vm.$emit('confirmed');
            await wrapper.vm.$nextTick();

            expect(wrapper.find('.sv-subscription-details__cancellation-success').exists()).toBe(
                true,
            );
        });

        it('closes the modal when it is dismissed', async () => {
            const wrapper = mountComponent();

            await wrapper.find('.sv-subscription-details__cancel').trigger('click');
            wrapper.findComponent({ name: 'SubscriptionCancellationModalStub' }).vm.$emit('close');
            await wrapper.vm.$nextTick();

            expect(
                wrapper.find('.sv-subscription-cancellation-modal-stub').attributes('data-open'),
            ).toBe('false');
            expect(wrapper.emitted('subscription-changed')).toBeUndefined();
        });
    });

    describe('on-demand items', () => {
        const onDemandItems = [
            {
                pricingItemId: 'prii_onboarding',
                pricingItemConfigId: 'pric_onboarding',
                name: 'Onboarding package',
                priceType: 'FIXED',
                price: { quantity: '250', currency: 'EUR' },
                defaultUnits: 1,
            },
        ];

        it('offers the on-demand items when there is something to order', () => {
            const wrapper = mountComponent({ onDemandItems, onDemandScheduleId: 'ppsc_1' });

            expect(wrapper.find('.sv-subscription-details__on-demand-items').exists()).toBe(true);
        });

        it('opens the order form from the block', async () => {
            const wrapper = mountComponent({ onDemandItems, onDemandScheduleId: 'ppsc_1' });

            expect(wrapper.find('.sv-charge-on-demand-modal-stub').exists()).toBe(false);

            await wrapper.find('.sv-on-demand-items-card__order').trigger('click');
            await flushPromises();

            expect(wrapper.find('.sv-charge-on-demand-modal-stub').attributes('data-open')).toBe(
                'true',
            );
        });

        it('tells the host about the invoice a placed order created', async () => {
            const host = document.createElement('div');
            const invoicesCreated = vi.fn();
            host.addEventListener('solvimon-invoice-created', invoicesCreated);
            const wrapper = mountComponent({ onDemandItems, onDemandScheduleId: 'ppsc_1' }, host);
            await wrapper.find('.sv-on-demand-items-card__order').trigger('click');
            await flushPromises();
            const invoice = { id: 'inv_1', payment_status: 'UNPAID' };

            wrapper
                .findComponent({ name: 'ChargeOnDemandModalStub' })
                .vm.$emit('invoice-created', invoice);

            expect(invoicesCreated).toHaveBeenCalledOnce();
            expect(invoicesCreated.mock.calls[0][0]).toMatchObject({
                detail: { invoiceId: 'inv_1', paymentStatus: 'UNPAID' },
                bubbles: true,
                composed: true,
            });
        });

        it('lets the order offer its invoice only when the host can open it and the scope grants it', async () => {
            const findModal = async (props: Record<string, unknown>) => {
                const wrapper = mountComponent({
                    onDemandItems,
                    onDemandScheduleId: 'ppsc_1',
                    ...props,
                });
                await wrapper.find('.sv-on-demand-items-card__order').trigger('click');
                await flushPromises();
                return wrapper.findComponent({ name: 'ChargeOnDemandModalStub' });
            };

            expect((await findModal({})).props('showViewInvoiceButton')).toBe(false);
            expect(
                (await findModal({ showViewInvoiceButton: true })).props('showViewInvoiceButton'),
            ).toBe(true);

            mockCanRequestAction.mockImplementation((action) => action !== 'view-invoice');
            expect(
                (await findModal({ showViewInvoiceButton: true })).props('showViewInvoiceButton'),
            ).toBe(false);
        });

        it('asks the host to open the invoice of a placed order', async () => {
            const wrapper = mountComponent({ onDemandItems, onDemandScheduleId: 'ppsc_1' });
            await wrapper.find('.sv-on-demand-items-card__order').trigger('click');
            await flushPromises();

            wrapper
                .findComponent({ name: 'ChargeOnDemandModalStub' })
                .vm.$emit('view-invoice', 'inv_1');

            expect(mockDispatchAction).toHaveBeenCalledWith({
                action: 'view-invoice',
                data: { invoiceId: 'inv_1' },
            });
        });

        it('lists the items without a way to order them when the scope does not grant it', () => {
            const wrapper = mountComponent(
                { onDemandItems, onDemandScheduleId: 'ppsc_1' },
                undefined,
                [createPortalScopePlugin({ pricing_plan_subscription: { view: {} } })],
            );

            expect(wrapper.find('.sv-on-demand-items-card__item').exists()).toBe(true);
            expect(wrapper.find('.sv-on-demand-items-card__order').exists()).toBe(false);
        });

        it.each([
            { methods: 'with', payment_method: { view_list: {} }, offered: true },
            { methods: 'without', payment_method: {}, offered: false },
        ])('$methods the stored methods to charge, offers an order: $offered', (testCase) => {
            const wrapper = mountComponent(
                { onDemandItems, onDemandScheduleId: 'ppsc_1' },
                undefined,
                [
                    createPortalScopePlugin({
                        invoice: { charge_on_demand: {} },
                        payment_method: testCase.payment_method,
                    }),
                ],
            );

            expect(wrapper.find('.sv-on-demand-items-card__order').exists()).toBe(testCase.offered);
        });

        it('hides the block when there is nothing to order', () => {
            const wrapper = mountComponent({ onDemandItems: [] });

            expect(wrapper.find('.sv-subscription-details__on-demand-items').exists()).toBe(false);
        });
    });

    describe('upgrades', () => {
        const createScheduleInfo = ({
            id,
            startAt,
            pricingId,
            pricingName,
        }: {
            id: string;
            startAt: string;
            pricingId: string;
            pricingName: string;
        }) => ({
            id,
            start_at: startAt,
            pricing_plan_schedule: {
                id,
                type: 'DEFAULT',
                start_at: startAt,
                enabled_pricings: [{ pricing_id: pricingId }],
            },
            pricing_plan_version: {
                pricing_plan: { name: 'Pro plan' },
                pricing_categories: [
                    {
                        pricing_groups: [
                            {
                                id: 'pgr_1',
                                name: 'Credit packs',
                                pricings: [{ id: pricingId, name: pricingName }],
                            },
                        ],
                    },
                ],
            },
        });

        const withUpgrade = {
            ...mockSubscription,
            pricing_plan_schedule_infos: [
                createScheduleInfo({
                    id: 'ppsc_1',
                    startAt: '2020-01-01T00:00:00.000Z',
                    pricingId: 'pri_1',
                    pricingName: '1.000 credits',
                }),
            ],
        } as unknown as PricingPlanSubscriptionExpanded;

        it('lists what the running schedule has, not one that has yet to start', () => {
            const wrapper = mountComponent({
                subscription: {
                    ...withUpgrade,
                    pricing_plan_schedule_infos: [
                        ...withUpgrade.pricing_plan_schedule_infos,
                        createScheduleInfo({
                            id: 'ppsc_future',
                            startAt: '2999-01-01T00:00:00.000Z',
                            pricingId: 'pri_5',
                            pricingName: '5.000 credits',
                        }),
                    ],
                } as unknown as PricingPlanSubscriptionExpanded,
            });

            expect(wrapper.find('.sv-enabled-pricings-list__item-name').text()).toBe(
                '1.000 credits',
            );
        });

        it('lists the pricings enabled on the current schedule', () => {
            const wrapper = mountComponent({ subscription: withUpgrade });

            expect(wrapper.find('.sv-enabled-pricings-list__item-name').text()).toBe(
                '1.000 credits',
            );
        });

        it('renders no upgrades block when the schedule has none enabled', () => {
            const wrapper = mountComponent();

            expect(wrapper.find('.sv-enabled-pricings-list').exists()).toBe(false);
        });

        it('hands an upgrade off to the host, naming the pricing it starts from', async () => {
            const wrapper = mountComponent({ subscription: withUpgrade });

            await wrapper.find('.sv-enabled-pricings-list__item-upgrade').trigger('click');

            expect(mockDispatchAction).toHaveBeenCalledWith({
                action: 'manage-subscription',
                data: { subscriptionId: 'ppsu_1', currentPricingId: 'pri_1' },
            });
        });

        it('lists the pricings without an upgrade when the scope does not grant managing', () => {
            mockCanRequestAction.mockImplementation((action) => action !== 'manage-subscription');

            const wrapper = mountComponent({ subscription: withUpgrade });

            expect(wrapper.find('.sv-enabled-pricings-list__item-name').exists()).toBe(true);
            expect(wrapper.find('.sv-enabled-pricings-list__item-upgrade').exists()).toBe(false);
        });
    });

    describe('payment method', () => {
        it('shows the method the subscription is billed with', () => {
            const wrapper = mountComponent({
                subscription: subscriptionWithPaymentMethod,
                paymentMethods: [otherPaymentMethod, subscriptionCard],
            });

            const block = wrapper.find('.sv-subscription-details__payment-method');

            expect(block.exists()).toBe(true);
            expect(block.text()).toContain('4242');
        });

        it("leaves out the customer's other methods", () => {
            const wrapper = mountComponent({
                subscription: subscriptionWithPaymentMethod,
                paymentMethods: [otherPaymentMethod, subscriptionCard],
            });

            expect(wrapper.find('.sv-subscription-details__payment-method').text()).not.toContain(
                '1111',
            );
        });

        it('leaves the block out when the subscription has no method of its own', () => {
            const wrapper = mountComponent({ paymentMethods: [otherPaymentMethod] });

            expect(wrapper.find('.sv-subscription-details__payment-method').exists()).toBe(false);
        });

        it('leaves the block out when the id names a method the customer no longer has', () => {
            const wrapper = mountComponent({
                subscription: subscriptionWithPaymentMethod,
                paymentMethods: [otherPaymentMethod],
            });

            expect(wrapper.find('.sv-subscription-details__payment-method').exists()).toBe(false);
        });

        it('says the method could not be read when the stored ones failed to load', () => {
            const wrapper = mountComponent({
                subscription: subscriptionWithPaymentMethod,
                paymentMethods: [],
                hasPaymentMethodsError: true,
            });
            const block = wrapper.find('.sv-subscription-details__payment-method');

            expect(block.exists()).toBe(true);
            expect(block.attributes('data-has-error')).toBe('true');
        });

        // A subscription that names no method is missing nothing, failed read or not.
        it('leaves the block out when the subscription names no method', () => {
            const wrapper = mountComponent({ paymentMethods: [], hasPaymentMethodsError: true });

            expect(wrapper.find('.sv-subscription-details__payment-method').exists()).toBe(false);
        });
    });

    describe('payment acceptors', () => {
        const selfBilling = {
            ...mockSubscription,
            variant: 'SELF_BILLING',
        } as unknown as PricingPlanSubscriptionExpanded;

        it('shows the bank accounts a self-billing subscription is paid into', async () => {
            const wrapper = mountComponent({ subscription: selfBilling });
            await flushPromises();

            const block = wrapper.findComponent({ name: 'CustomerPaymentAcceptorsStub' });
            expect(block.exists()).toBe(true);
            expect(block.props('subscription')).toEqual(selfBilling);
        });

        it('leaves them out when the scope does not grant listing them', async () => {
            const wrapper = mountComponent({ subscription: selfBilling }, undefined, [
                createPortalScopePlugin({ pricing_plan_subscription: { view: {} } }),
            ]);
            await flushPromises();

            expect(wrapper.findComponent({ name: 'CustomerPaymentAcceptorsStub' }).exists()).toBe(
                false,
            );
        });

        it('leaves them out of any other subscription', async () => {
            const wrapper = mountComponent();
            await flushPromises();

            expect(wrapper.findComponent({ name: 'CustomerPaymentAcceptorsStub' }).exists()).toBe(
                false,
            );
        });
    });

    describe('wallets', () => {
        it('renders the wallet balances in the aside', () => {
            const wrapper = mountComponent({ walletBalances: [mockWalletBalance] });

            expect(wrapper.find('.sv-subscription-details__wallet-balances').exists()).toBe(true);
            expect(wrapper.find('.sv-wallet-balances-stub').text()).toBe('1');
        });

        it('reports the wallet balances failing to load', () => {
            const wrapper = mountComponent({
                walletBalances: [mockWalletBalance],
                hasWalletBalancesError: true,
            });

            expect(wrapper.find('.sv-wallet-balances-stub').exists()).toBe(false);
            expect(wrapper.find('.sv-wallet-balances.sv-error').exists()).toBe(true);
        });

        it('keeps the top-up modal closed until a wallet is picked', () => {
            const wrapper = mountComponent({ walletBalances: [mockWalletBalance] });

            expect(wrapper.find('.sv-top-up-modal-stub').attributes('data-open')).toBe('false');
        });

        it('opens the top-up modal for the wallet that asked for it', async () => {
            const wrapper = mountComponent({ walletBalances: [mockWalletBalance] });

            wrapper
                .findComponent({ name: 'WalletBalancesStub' })
                .vm.$emit('top-up', mockWalletBalance.charge_on_demand_pricing_items?.[0]);
            await wrapper.vm.$nextTick();

            const modal = wrapper.findComponent({ name: 'TopUpModalStub' });

            expect(modal.attributes('data-open')).toBe('true');
            expect(modal.props('selectedBalanceItem')).toMatchObject({
                wallet_id: mockWalletBalance.wallet_id,
            });
        });

        it('scopes the top-up to the subscription on screen', () => {
            const wrapper = mountComponent({ walletBalances: [sharedWalletBalance] });

            const handed = wrapper
                .findComponent({ name: 'CustomerWalletBalances' })
                .props('subscriptions') as { id: string }[];

            expect(handed.map(({ id }) => id)).toEqual(['ppsu_1']);
        });

        it('scopes the top-up to nothing while the subscription is still loading', () => {
            const wrapper = mountComponent({
                walletBalances: [sharedWalletBalance],
                subscription: undefined,
            });

            expect(
                wrapper.findComponent({ name: 'CustomerWalletBalances' }).props('subscriptions'),
            ).toEqual([]);
        });

        it('reports a charged top-up so the balance can be reloaded', () => {
            const wrapper = mountComponent({ walletBalances: [mockWalletBalance] });

            wrapper.findComponent({ name: 'TopUpModalStub' }).vm.$emit('confirm');

            expect(wrapper.emitted('top-up-charged')).toHaveLength(1);
        });

        it.each([['auto-top-up-saved'], ['auto-top-up-cancelled']])(
            'passes %s on so the balance can be reloaded',
            (event) => {
                const wrapper = mountComponent({ walletBalances: [mockWalletBalance] });

                wrapper.findComponent({ name: 'CustomerWalletBalances' }).vm.$emit(event);

                expect(wrapper.emitted(event)).toHaveLength(1);
            },
        );

        it('reports a stored payment method so the list can be reloaded', () => {
            const wrapper = mountComponent({ walletBalances: [mockWalletBalance] });

            wrapper.findComponent({ name: 'TopUpModalStub' }).vm.$emit('payment-success');

            expect(wrapper.emitted('payment-method-stored')).toHaveLength(1);
        });
    });

    describe('renew subscription button', () => {
        it('is rendered when the subscription is cancelled', () => {
            const wrapper = mountComponent({
                subscription: { ...mockSubscription, inactive_periods: [CANCELLATION] },
            });

            expect(wrapper.find('.sv-subscription-details__renew').text()).toBe(
                'Renew subscription',
            );
        });

        it('is not rendered when the subscription is still active', () => {
            const wrapper = mountComponent();

            expect(wrapper.find('.sv-subscription-details__renew').exists()).toBe(false);
        });

        it('is not rendered for a plan change, which leaves the subscription cancellable', () => {
            const wrapper = mountComponent({
                subscription: {
                    ...mockSubscription,
                    inactive_periods: [{ type: 'UPGRADE', start_at: '2099-01-01T00:00:00Z' }],
                },
            });

            expect(wrapper.find('.sv-subscription-details__renew').exists()).toBe(false);
            expect(wrapper.find('.sv-subscription-details__cancel').exists()).toBe(true);
        });

        it('opens the renewal modal when clicked, rather than handing it to the host', async () => {
            const wrapper = mountComponent({
                subscription: { ...mockSubscription, inactive_periods: [CANCELLATION] },
            });

            await wrapper.find('.sv-subscription-details__renew').trigger('click');

            const modal = wrapper.find('.sv-subscription-cancellation-modal-stub');
            expect(modal.attributes('data-open')).toBe('true');
            expect(modal.attributes('data-variant')).toBe('RENEW');
            expect(mockDispatchAction).not.toHaveBeenCalled();
        });

        it('asks the host to refetch once the renewal is confirmed', async () => {
            const wrapper = mountComponent({
                subscription: { ...mockSubscription, inactive_periods: [CANCELLATION] },
            });

            await wrapper.find('.sv-subscription-details__renew').trigger('click');
            wrapper
                .findComponent({ name: 'SubscriptionCancellationModalStub' })
                .vm.$emit('confirmed');

            expect(wrapper.emitted('subscription-changed')).toHaveLength(1);
        });
    });
});
