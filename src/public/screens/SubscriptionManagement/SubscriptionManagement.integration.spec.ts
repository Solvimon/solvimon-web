import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, onMounted, ref, type Ref } from 'vue';
import type { PaymentMethod, PricingPlanSubscriptionExpanded } from '@solvimon/solvimon-types';
import SubscriptionManagement from './SubscriptionManagement.vue';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';
import { ApiError } from '@/services/apiError';
import type { SubscriptionPlanOption } from '@/composables/useSubscriptionPlanGroup';

const {
    mockUseSubscription,
    mockUseLoadInitialData,
    mockUsePaymentMethods,
    mockUseUpgradePreview,
    mockLoadPreview,
    mockUsePlanChangePreview,
    mockLoadPlanChangePreview,
    mockResetPlanChangePreview,
    mockGet,
    mockFetchCustomer,
    mockFetchAll,
    mockDispatchAction,
    mockCreatePricingPlanSchedule,
    mockChangeSubscriptionPlan,
    mockSetSubscriptionPaymentMethod,
    mockUsePlanGroup,
    mockLoadPlanGroup,
    mockLoggerError,
    redirectReturn,
} = vi.hoisted(() => ({
    mockUseSubscription: vi.fn(),
    mockUseLoadInitialData: vi.fn(),
    mockUsePaymentMethods: vi.fn(),
    mockUseUpgradePreview: vi.fn(),
    mockLoadPreview: vi.fn(),
    mockUsePlanChangePreview: vi.fn(),
    mockLoadPlanChangePreview: vi.fn(),
    mockResetPlanChangePreview: vi.fn(),
    mockGet: vi.fn(),
    mockFetchCustomer: vi.fn(() => Promise.resolve(undefined)),
    mockFetchAll: vi.fn(),
    mockDispatchAction: vi.fn(),
    mockCreatePricingPlanSchedule: vi.fn(),
    mockChangeSubscriptionPlan: vi.fn(),
    mockSetSubscriptionPaymentMethod: vi.fn(),
    mockUsePlanGroup: vi.fn(),
    mockLoadPlanGroup: vi.fn(),
    mockLoggerError: vi.fn(),
    redirectReturn: { value: false },
}));

vi.mock('@/services/subscriptions', () => ({
    createSubscriptionsService: () => ({
        changeSubscriptionPlan: mockChangeSubscriptionPlan,
        setSubscriptionPaymentMethod: mockSetSubscriptionPaymentMethod,
    }),
}));

const deniedOperations = vi.hoisted(() => new Set<string>());

vi.mock('@/composables/usePortalScopes', async () => {
    const { isGranted } = await import('@/scopes');
    const operations = [
        'pricing_plan_subscription.view_pricing_plan_group',
        'pricing_plan_subscription.change_plan',
        'pricing_plan_subscription.cancel',
        'invoice.preview_change_plan',
        'invoice.preview',
        'pricing_plan_schedule.create',
    ];
    const policy = () => {
        const granted: Record<string, Record<string, object>> = {};
        for (const operation of operations.filter((entry) => !deniedOperations.has(entry))) {
            const [resource, action] = operation.split('.');
            granted[resource] = { ...granted[resource], [action]: {} };
        }
        return granted;
    };
    return {
        usePortalScopes: () => ({
            isGranted: (check: Parameters<typeof isGranted>[1]) => isGranted(policy(), check),
        }),
    };
});

vi.mock('@/composables/useSubscriptionPlanGroup', () => ({
    useSubscriptionPlanGroup: mockUsePlanGroup,
}));

vi.mock('@/services/pricingPlanSchedules', () => ({
    createPricingPlanSchedulesService: () => ({
        createPricingPlanSchedule: mockCreatePricingPlanSchedule,
    }),
}));

vi.mock('@/composables/usePaymentMethodOptions', () => ({
    usePaymentMethodOptions: () => ({ paymentMethodOptions: ref([]), get: vi.fn() }),
}));

vi.mock('@/composables/useSubscriptionUpgradePreview', () => ({
    useSubscriptionUpgradePreview: mockUseUpgradePreview,
}));

vi.mock('@/composables/useCustomer', async () => {
    const { ref } = await import('vue');

    return {
        useCustomer: () => ({
            customer: ref({ id: 'cus_123', timezone: 'Europe/Amsterdam' }),
            get: { execute: mockFetchCustomer },
        }),
    };
});

vi.mock('@/utils/paymentRedirect', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/utils/paymentRedirect')>()),
    // Both screens store a method; a return sent for a payment belongs to another element.
    hasPaymentRedirectReturn: (intent: string) => redirectReturn.value && intent === 'TOKENIZE',
}));

// Stores the method through the payment gateway; its own spec covers that.
vi.mock('@/components/payments/AddPaymentMethodModal/AddPaymentMethodModal.vue', () => ({
    __esModule: true,
    default: defineComponent({
        name: 'AddPaymentMethodModal',
        props: { showModal: Boolean, customer: Object, subscription: Object, subTitle: String },
        emits: ['stored', 'payment-failed', 'close'],
        setup: () => () => h('div', { class: 'sv-add-payment-method-modal-stub' }),
    }),
}));

// Confirms and carries out the cancellation itself; its own spec covers that. Loaded with
// `import()`, which only unwraps `default` from a module that says it is one.
vi.mock(
    '@/components/subscriptions/SubscriptionCancellationModal/SubscriptionCancellationModal.vue',
    () => ({
        __esModule: true,
        default: defineComponent({
            name: 'SubscriptionCancellationModal',
            props: {
                showModal: Boolean,
                variant: String,
                subscription: Object,
                customer: Object,
                paymentMethod: Object,
            },
            emits: ['confirmed', 'close'],
            setup: () => () => h('div', { class: 'sv-subscription-cancellation-modal-stub' }),
        }),
    }),
);

vi.mock('@/composables/useSubscriptionPlanChangePreview', () => ({
    useSubscriptionPlanChangePreview: mockUsePlanChangePreview,
}));

vi.mock('@/components/providers', async () => {
    const { createProviderMock } = await import('@/test-utils/providerMock');
    const { createTestPortalObject: createPortal } =
        await import('@/test-utils/portalObjectFixture');
    const { ref } = await import('vue');

    return {
        ...createProviderMock(),
        usePortal: () => ref(createPortal()),
        useLogger: () => ({ error: mockLoggerError, warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
        useActionDispatchProvider: () => ({ dispatchAction: mockDispatchAction }),
    };
});

vi.mock('@/composables/usePaymentMethods', () => ({
    usePaymentMethods: mockUsePaymentMethods,
}));

// The real form reaches into solvimon-ui internals that resolve their own providers; its own spec
// covers what it renders, so here it only has to stand in for the wiring.
vi.mock('@/components/subscriptions/SubscriptionManagement/SubscriptionManagementForm.vue', () => ({
    default: defineComponent({
        name: 'SubscriptionManagementForm',
        props: {
            pricingGroup: { type: Object, default: undefined },
            planOptions: { type: Array, default: () => [] },
            paymentMethods: { type: Array, default: () => [] },
            hasExpiredPaymentMethod: Boolean,
            billingPeriod: { type: Object, required: true },
            enabledPricingIds: { type: Array, required: true },
            paymentMethodId: String,
            pricingPlanId: String,
            disabled: Boolean,
            canAddPaymentMethod: { type: Boolean, default: true },
        },
        emits: [
            'submit',
            'update:enabledPricingIds',
            'update:paymentMethodId',
            'update:pricingPlanId',
            'add-payment-method',
        ],
        // The real form opens on a payment method of its own accord when the screen has not
        // picked one, which the screen leans on.
        setup: (props, { emit }) => {
            onMounted(() => {
                const [first] = props.paymentMethods as { id: string }[];

                if (first && !props.paymentMethodId) {
                    emit('update:paymentMethodId', first.id);
                }
            });

            // A real form, so the screen's submit button reaches it through its `form` attribute.
            return () =>
                h('form', {
                    class: 'sv-subscription-management-form-stub',
                    onSubmit: (event: Event) => {
                        event.preventDefault();
                        emit('submit');
                    },
                });
        },
    }),
}));

// Renders the previewed invoice through solvimon-ui internals that resolve their own providers; its
// own spec covers that.
vi.mock(
    '@/components/subscriptions/SubscriptionManagement/SubscriptionManagementSummary.vue',
    () => ({
        default: defineComponent({
            name: 'SubscriptionManagementSummary',
            props: {
                invoice: Object,
                isPending: Boolean,
                hasError: Boolean,
                planName: String,
                avatar: String,
            },
            setup:
                (_, { slots }) =>
                () =>
                    h(
                        'div',
                        { class: 'sv-subscription-management-summary-stub' },
                        slots.default?.(),
                    ),
        }),
    }),
);

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        // Resolves its own IntlProvider internally, which is not mounted here.
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            setup: (props) => () => h('div', { class: 'sv-error-notification-stub' }, props.title),
        }),
    });
});

vi.mock('@/composables/useSubscription', () => ({
    useSubscription: mockUseSubscription,
}));

vi.mock('@/composables/useLoadInitialData', () => ({
    useLoadInitialData: mockUseLoadInitialData,
}));

const NOW = new Date('2026-08-06T12:00:00.000Z');

const mockSubscription = {
    id: 'ppsu_1',
    customer_id: 'cus_123',
    payment_method_id: 'pm_saved',
    pricing_plan_schedule_infos: [
        {
            id: 'ppsc_active',
            pricing_plan_version_id: 'ppve_1',
            start_at: '2026-01-01T00:00:00.000Z',
            pricing_plan_schedule: {
                type: 'DEFAULT',
                billing_period: { type: 'MONTH', value: 1 },
                enabled_pricings: [{ pricing_id: 'pri_1000' }],
            },
            pricing_plan_version: {
                pricing_categories: [
                    {
                        pricing_groups: [
                            {
                                id: 'pgr_credits',
                                name: 'Credit packs',
                                pricings: [{ id: 'pri_1000' }, { id: 'pri_5000' }],
                            },
                        ],
                    },
                ],
            },
        },
    ],
} as unknown as PricingPlanSubscriptionExpanded;

/** Everything it has enabled sits straight on a category, so no group can be derived from it. */
const subscriptionWithoutGroups = {
    ...mockSubscription,
    pricing_plan_schedule_infos: [
        {
            ...mockSubscription.pricing_plan_schedule_infos[0],
            pricing_plan_version: { pricing_categories: [{ pricings: [{ id: 'pri_1000' }] }] },
        },
    ],
} as unknown as PricingPlanSubscriptionExpanded;

/** The screen only commits a change once something pays for it, so most cases start with one. */
const savedPaymentMethod = {
    id: 'pm_saved',
    status: 'ACTIVE',
    type: 'CARD',
    customer_id: 'cus_123',
} as unknown as PaymentMethod;

const planOptions: SubscriptionPlanOption[] = [
    { pricingPlanId: 'ppla_starter', name: 'Starter', isCurrent: true },
    {
        pricingPlanId: 'ppla_pro',
        name: 'Pro',
        isCurrent: false,
        direction: 'UPGRADE',
        changeType: 'IMMEDIATE_PRO_RATA',
    },
];

const mountComponent = ({
    currentPricingId,
    subscription = mockSubscription,
    paymentMethods = [savedPaymentMethod],
    paymentMethodsError = null,
    isLoading = false,
    extraEnabledPricingIds = [] as string[],
    subscriptionError = null,
    preview = {},
    planChangePreview = {},
    planGroupOptions = [] as SubscriptionPlanOption[],
    planGroup = {},
}: {
    currentPricingId?: string;
    paymentMethods?: PaymentMethod[];
    paymentMethodsError?: Error | null;
    isLoading?: boolean;
    extraEnabledPricingIds?: string[];
    subscriptionError?: Error | null;
    preview?: { invoice?: Ref<unknown>; isPending?: Ref<boolean>; error?: Ref<unknown> };
    /** What the move to another plan is priced at. */
    planChangePreview?: {
        invoice?: Ref<unknown>;
        isPending?: Ref<boolean>;
        error?: Ref<unknown>;
    };
    /** The plans the subscription may move to. Empty for a plan that belongs to no group. */
    planGroupOptions?: SubscriptionPlanOption[];
    planGroup?: {
        isPending?: Ref<boolean>;
        error?: Ref<unknown>;
        /** The plans, for a test that needs them to answer after the screen has mounted. */
        options?: Ref<SubscriptionPlanOption[]>;
        currentPricingPlanId?: Ref<string | undefined>;
    };
    /** `null` stands for "not loaded yet" — `undefined` would fall back to the default. */
    subscription?: PricingPlanSubscriptionExpanded | null;
} = {}) => {
    const withExtras =
        subscription && extraEnabledPricingIds.length
            ? ({
                  ...subscription,
                  pricing_plan_schedule_infos: subscription.pricing_plan_schedule_infos.map(
                      (info) => ({
                          ...info,
                          pricing_plan_schedule: {
                              ...info.pricing_plan_schedule,
                              enabled_pricings: [
                                  ...extraEnabledPricingIds.map((pricingId) => ({
                                      pricing_id: pricingId,
                                  })),
                                  ...(info.pricing_plan_schedule.enabled_pricings ?? []),
                              ],
                          },
                      }),
                  ),
              } as unknown as PricingPlanSubscriptionExpanded)
            : subscription;

    mockUseSubscription.mockReturnValue({
        subscription: ref(withExtras ?? undefined),
        get: mockGet,
        error: ref(subscriptionError),
    });
    mockUsePaymentMethods.mockReturnValue({
        items: ref(paymentMethods),
        error: ref(paymentMethodsError),
        fetchAll: mockFetchAll,
    });
    mockUseUpgradePreview.mockReturnValue({
        invoice: preview.invoice ?? ref({ id: 'invo_preview' }),
        isPending: preview.isPending ?? ref(false),
        error: preview.error ?? ref(undefined),
        load: mockLoadPreview,
    });
    mockUsePlanChangePreview.mockReturnValue({
        invoice: planChangePreview.invoice ?? ref({ id: 'invo_plan_change' }),
        isPending: planChangePreview.isPending ?? ref(false),
        error: planChangePreview.error ?? ref(undefined),
        load: mockLoadPlanChangePreview,
        reset: mockResetPlanChangePreview,
    });
    mockUsePlanGroup.mockReturnValue({
        options: planGroup.options ?? ref(planGroupOptions),
        currentPricingPlanId:
            planGroup.currentPricingPlanId ??
            ref(planGroupOptions.find(({ isCurrent }) => isCurrent)?.pricingPlanId),
        isPending: planGroup.isPending ?? ref(false),
        error: planGroup.error ?? ref(undefined),
        load: mockLoadPlanGroup,
    });
    mockUseLoadInitialData.mockReturnValue({ isLoading: ref(isLoading) });

    return mount(SubscriptionManagement, {
        props: { configuration: { subscriptionId: 'ppsu_1', currentPricingId } },
        // Attached, so the submit button finds the form it names by id.
        attachTo: document.body,
    });
};

enableAutoUnmount(afterEach);

describe('SubscriptionManagement', () => {
    beforeEach(() => {
        deniedOperations.clear();
    });

    describe("the portal_url's scope", () => {
        it('does not ask for the plan group when it may not change the plan', () => {
            deniedOperations.add('pricing_plan_subscription.change_plan');

            mountComponent();

            expect(mockLoadPlanGroup).not.toHaveBeenCalled();
        });

        it('offers no pricings to choose when it may not start a schedule', () => {
            deniedOperations.add('pricing_plan_schedule.create');

            const wrapper = mountComponent();

            expect(wrapper.findComponent({ name: 'SubscriptionManagementForm' }).exists()).toBe(
                false,
            );
        });

        it('offers the pricings with both', () => {
            const wrapper = mountComponent();

            expect(wrapper.findComponent({ name: 'SubscriptionManagementForm' }).exists()).toBe(
                true,
            );
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
        redirectReturn.value = false;
        sessionStorage.clear();
        mockFetchCustomer.mockResolvedValue(undefined);
        mockCreatePricingPlanSchedule.mockResolvedValue({ id: 'ppsc_new' });
        mockChangeSubscriptionPlan.mockResolvedValue({ id: 'ppsc_plan_change' });
        mockGet.mockResolvedValue(undefined);
        mockSetSubscriptionPaymentMethod.mockResolvedValue({ id: 'ppsu_1' });
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('fetches the subscription named in the configuration', () => {
        mountComponent();

        expect(mockUseSubscription).toHaveBeenCalledWith({ subscriptionId: 'ppsu_1' });
    });

    it('fetches the payment methods of the portal customer', () => {
        mountComponent();

        expect(mockUsePaymentMethods).toHaveBeenCalledWith({
            customerId: createTestPortalObject().customer_id,
        });
    });

    describe('title', () => {
        // The screen manages the subscription as a whole, plans and pricings alike.
        it('is the same whichever group the enabled pricing was chosen from', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });

            expect(wrapper.find('.sv-subscription-management__title').text()).toBe(
                'Manage subscription',
            );
        });

        it('is there while the subscription is still loading', () => {
            const wrapper = mountComponent({ subscription: null });

            expect(wrapper.find('.sv-subscription-management__title').text()).toBe(
                'Manage subscription',
            );
        });
    });

    describe('form', () => {
        it('renders the form for the group being changed', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });

            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(true);
        });

        it('renders the group of what the schedule has enabled when the host names no pricing', () => {
            const wrapper = mountComponent();

            expect(
                wrapper.findComponent({ name: 'SubscriptionManagementForm' }).props('pricingGroup'),
            ).toEqual(expect.objectContaining({ id: 'pgr_credits' }));
        });

        it('renders no form when there is no group to change', () => {
            const wrapper = mountComponent({ subscription: subscriptionWithoutGroups });

            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(false);
        });

        it('starts the form on the pricings the schedule already has enabled', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });

            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementForm' })
                    .props('enabledPricingIds'),
            ).toEqual(['pri_1000']);
        });

        it('shows a skeleton while the initial data loads', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000', isLoading: true });

            expect(wrapper.find('.sv-skeleton').exists()).toBe(true);
            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(false);
        });
    });

    describe('summary', () => {
        it('renders the order summary in the aside', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });

            expect(wrapper.find('.sv-subscription-management__summary').exists()).toBe(true);
        });

        it('previews what the pricings enabled on the schedule would be invoiced for', () => {
            mountComponent({ currentPricingId: 'pri_1000' });

            expect(mockLoadPreview).toHaveBeenCalledWith(
                expect.objectContaining({ enabledPricingIds: ['pri_1000'] }),
            );
        });

        it('previews on the schedule being billed now, not on one that has ended', () => {
            const [active] = mockSubscription.pricing_plan_schedule_infos;

            mountComponent({
                subscription: {
                    ...mockSubscription,
                    pricing_plan_schedule_infos: [
                        {
                            ...active,
                            id: 'ppsc_ended',
                            start_at: '2025-01-01T00:00:00.000Z',
                            end_at: '2026-01-01T00:00:00.000Z',
                        },
                        active,
                    ],
                } as unknown as PricingPlanSubscriptionExpanded,
            });

            expect(mockLoadPreview).toHaveBeenCalledWith(
                expect.objectContaining({
                    scheduleInfo: expect.objectContaining({ id: 'ppsc_active' }),
                }),
            );
        });

        it('does not preview while there is nothing enabled to price', () => {
            mountComponent({ subscription: null });

            expect(mockLoadPreview).not.toHaveBeenCalled();
        });
    });

    describe('preselection', () => {
        it('opens on the pricing the host named, not the one the schedule has', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });

            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementForm' })
                    .props('enabledPricingIds'),
            ).toEqual(['pri_5000']);
        });

        it('keeps the pricings enabled for the groups it is not managing', () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                extraEnabledPricingIds: ['pri_other_group'],
            });

            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementForm' })
                    .props('enabledPricingIds'),
            ).toEqual(['pri_other_group', 'pri_5000']);
        });

        it('falls back to the schedule when the named pricing is not in the group', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });

            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementForm' })
                    .props('enabledPricingIds'),
            ).toEqual(['pri_1000']);
        });
    });

    describe('payment method', () => {
        const otherPaymentMethod = { ...savedPaymentMethod, id: 'pm_other' } as PaymentMethod;

        const findForm = (wrapper: ReturnType<typeof mountComponent>) =>
            wrapper.findComponent({ name: 'SubscriptionManagementForm' });

        const pickPaymentMethod = async (
            wrapper: ReturnType<typeof mountComponent>,
            paymentMethodId: string,
        ) => {
            findForm(wrapper).vm.$emit('update:paymentMethodId', paymentMethodId);
            await flushPromises();
        };

        const update = async (wrapper: ReturnType<typeof mountComponent>) => {
            await wrapper.find('.sv-subscription-management__update').trigger('click');
            await flushPromises();
        };

        const listError = (wrapper: ReturnType<typeof mountComponent>) =>
            wrapper.find('.sv-subscription-management__payment-methods-error');

        it('says the stored methods could not be read, rather than offering an empty picker', () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [],
                paymentMethodsError: new Error('Boom'),
            });

            expect(listError(wrapper).exists()).toBe(true);
        });

        // A reload that fails leaves the methods already read in place, and those still pay.
        it('says nothing when it still has methods to offer', () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethodsError: new Error('Boom'),
            });

            expect(listError(wrapper).exists()).toBe(false);
        });

        it("offers every stored method the API can charge, not only the subscription's own", () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [otherPaymentMethod, savedPaymentMethod],
            });

            expect(findForm(wrapper).props('paymentMethods')).toEqual([
                otherPaymentMethod,
                savedPaymentMethod,
            ]);
        });

        it.each([
            ['is not active', { status: 'INACTIVE' }],
            ['is still being set up', { status: 'SETUP' }],
            ['is prepaid', { type: 'PREPAID' }],
            ['is of an unknown type', { type: 'UNKNOWN' }],
            ['belongs to another customer', { customer_id: 'cus_other' }],
        ])('leaves out a method that %s, since the API refuses it', async (_, change) => {
            const refused = { ...otherPaymentMethod, ...change } as unknown as PaymentMethod;
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [refused, savedPaymentMethod],
            });
            await flushPromises();

            expect(findForm(wrapper).props('paymentMethods')).toEqual([savedPaymentMethod]);
        });

        it("opens on the subscription's own method, whichever is listed first", async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [otherPaymentMethod, savedPaymentMethod],
            });
            await flushPromises();

            expect(findForm(wrapper).props('paymentMethodId')).toBe('pm_saved');
        });

        it('cannot be committed without a method the API can charge', async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [{ ...savedPaymentMethod, status: 'INACTIVE' } as PaymentMethod],
            });
            await flushPromises();

            expect(
                wrapper.find('.sv-subscription-management__update').attributes('disabled'),
            ).toBeDefined();
        });

        it('offers nothing when the method is a card that has expired, since it would be declined', async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [
                    {
                        ...savedPaymentMethod,
                        card: {
                            brand: 'VISA',
                            last_four_digits: '0019',
                            expiry_date: { expiry_month: 1, expiry_year: 2024 },
                        },
                    } as unknown as PaymentMethod,
                ],
            });
            await flushPromises();

            expect(findForm(wrapper).props('paymentMethods')).toEqual([]);
            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementForm' })
                    .props('hasExpiredPaymentMethod'),
            ).toBe(true);
        });

        it("commits without linking anything while the subscription's own method is picked", async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            await update(wrapper);

            expect(mockSetSubscriptionPaymentMethod).not.toHaveBeenCalled();
            expect(mockCreatePricingPlanSchedule).toHaveBeenCalled();
        });

        // The API charges the change to the subscription's own method and takes no other.
        it('links another picked method to the subscription before committing', async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [otherPaymentMethod, savedPaymentMethod],
            });
            await pickPaymentMethod(wrapper, 'pm_other');

            await update(wrapper);

            expect(mockSetSubscriptionPaymentMethod).toHaveBeenCalledWith({
                id: 'ppsu_1',
                paymentMethodId: 'pm_other',
            });
            expect(mockSetSubscriptionPaymentMethod.mock.invocationCallOrder[0]).toBeLessThan(
                mockCreatePricingPlanSchedule.mock.invocationCallOrder[0],
            );
        });

        it('commits nothing when the method cannot be linked, and says so', async () => {
            mockSetSubscriptionPaymentMethod.mockRejectedValue(new Error('nope'));
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [otherPaymentMethod, savedPaymentMethod],
            });
            await pickPaymentMethod(wrapper, 'pm_other');

            await update(wrapper);

            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
            expect(wrapper.find('.sv-subscription-management__update-error').exists()).toBe(true);
        });

        // The method stays linked, so the subscription on screen must show it pays with it now.
        it('reloads the subscription when the method is linked but the change then fails', async () => {
            mockCreatePricingPlanSchedule.mockRejectedValue(new Error('nope'));
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [otherPaymentMethod, savedPaymentMethod],
            });
            await pickPaymentMethod(wrapper, 'pm_other');
            mockGet.mockClear();

            await update(wrapper);

            expect(wrapper.find('.sv-subscription-management__update-error').exists()).toBe(true);
            expect(mockGet).toHaveBeenCalledTimes(1);
        });

        it('reloads the subscription when the method is linked but the change is refused', async () => {
            mockCreatePricingPlanSchedule.mockRejectedValue(new ApiError({ statusCode: 400 }));
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                paymentMethods: [otherPaymentMethod, savedPaymentMethod],
            });
            await pickPaymentMethod(wrapper, 'pm_other');
            mockGet.mockClear();

            await update(wrapper);

            expect(wrapper.find('.sv-subscription-management__update-error').exists()).toBe(true);
            expect(mockGet).toHaveBeenCalledTimes(1);
        });

        it('offers no way to add a method for a subscription that accepts no gateway', () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                subscription: { ...mockSubscription, payment_acceptor_ids: [] },
            });

            expect(findForm(wrapper).props('canAddPaymentMethod')).toBe(false);
        });

        it('adds a method in a modal, for the customer it is stored for', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            findForm(wrapper).vm.$emit('add-payment-method');
            await flushPromises();

            const modal = wrapper.findComponent({ name: 'AddPaymentMethodModal' });
            expect(modal.props('showModal')).toBe(true);
            expect(modal.props('subscription')).toMatchObject({ id: 'ppsu_1' });
            expect(mockFetchCustomer).toHaveBeenCalledTimes(1);
        });

        it('confirms a gateway redirect by reopening the modal on the way back', async () => {
            redirectReturn.value = true;
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            const modal = wrapper.findComponent({ name: 'AddPaymentMethodModal' });
            expect(modal.props('showModal')).toBe(true);
            expect(modal.props('subscription')).toMatchObject({ id: 'ppsu_1' });
            // Only the modal's form confirms the return, and it needs the customer it stores for.
            expect(mockFetchCustomer).toHaveBeenCalledTimes(1);
        });

        it('closes on a method stored after the confirmation, like any other', async () => {
            redirectReturn.value = true;
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            const modal = () => wrapper.findComponent({ name: 'AddPaymentMethodModal' });
            modal().vm.$emit('stored');
            await flushPromises();
            expect(modal().exists()).toBe(true);

            modal().vm.$emit('stored');
            await flushPromises();

            expect(wrapper.findComponent({ name: 'AddPaymentMethodModal' }).exists()).toBe(false);
        });

        it('closes on a method stored after a refused confirmation, like any other', async () => {
            redirectReturn.value = true;
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            const modal = () => wrapper.findComponent({ name: 'AddPaymentMethodModal' });
            modal().vm.$emit('payment-failed', new Error('Refused'));
            await flushPromises();
            // Still open: the customer can try another method, which is the point of settling.
            expect(modal().exists()).toBe(true);

            modal().vm.$emit('stored');
            await flushPromises();

            expect(modal().exists()).toBe(false);
        });

        it('keeps confirming while the gateway can still answer for the return', async () => {
            // The form keeps a return whose call failed, and its "Try again" asks about that same
            // payment: closing over the confirmation it can still land is the bug this guards.
            redirectReturn.value = true;
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            const modal = () => wrapper.findComponent({ name: 'AddPaymentMethodModal' });
            modal().vm.$emit('payment-failed', { code: 'PAYMENT_DETAILS_CALL_FAILED' });
            await flushPromises();
            modal().vm.$emit('stored');
            await flushPromises();

            expect(modal().exists()).toBe(true);
        });

        it('stays open on the confirmation the customer came back for', async () => {
            redirectReturn.value = true;
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            wrapper.findComponent({ name: 'AddPaymentMethodModal' }).vm.$emit('stored');
            await flushPromises();

            const modal = wrapper.findComponent({ name: 'AddPaymentMethodModal' });
            expect(modal.exists()).toBe(true);
            expect(modal.props('showModal')).toBe(true);
            expect(mockFetchAll).toHaveBeenCalled();
        });

        it('opens nothing before the subscription says whether it takes a method at all', async () => {
            redirectReturn.value = true;
            const wrapper = mountComponent({ currentPricingId: 'pri_5000', subscription: null });
            await flushPromises();

            expect(wrapper.findComponent({ name: 'AddPaymentMethodModal' }).exists()).toBe(false);
        });

        it('opens no modal for a subscription that accepts no gateway', async () => {
            redirectReturn.value = true;
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                subscription: { ...mockSubscription, payment_acceptor_ids: [] },
            });
            await flushPromises();

            expect(wrapper.findComponent({ name: 'AddPaymentMethodModal' }).exists()).toBe(false);
        });

        it('keeps the picked plan and add-ons for the trip to the gateway', async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                planGroupOptions: planOptions,
            });
            await flushPromises();

            findForm(wrapper).vm.$emit('update:pricingPlanId', 'ppla_pro');
            await flushPromises();
            findForm(wrapper).vm.$emit('add-payment-method');
            await flushPromises();

            const saved: unknown = JSON.parse(
                sessionStorage.getItem(
                    'solvimon_subscription_management_redirect_selection:ppsu_1',
                ) ?? 'null',
            );
            expect(saved).toMatchObject({ value: { pricingPlanId: 'ppla_pro' } });
        });

        it('forgets what it kept when the modal is closed rather than left for a gateway', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();
            findForm(wrapper).vm.$emit('add-payment-method');
            await flushPromises();

            wrapper.findComponent({ name: 'AddPaymentMethodModal' }).vm.$emit('close');
            await flushPromises();

            expect(
                sessionStorage.getItem(
                    'solvimon_subscription_management_redirect_selection:ppsu_1',
                ),
            ).toBeNull();
        });

        it('puts the customer back on the plan they had picked before the gateway', async () => {
            redirectReturn.value = true;
            sessionStorage.setItem(
                'solvimon_subscription_management_redirect_selection:ppsu_1',
                JSON.stringify({
                    savedAt: Date.now(),
                    value: { pricingPlanId: 'ppla_pro', enabledPricingIds: [] },
                }),
            );

            const wrapper = mountComponent({
                currentPricingId: 'pri_1000',
                planGroupOptions: planOptions,
            });
            await flushPromises();

            expect(findForm(wrapper).props('pricingPlanId')).toBe('ppla_pro');
        });

        it('leaves a saved plan that is no longer on offer alone', async () => {
            redirectReturn.value = true;
            sessionStorage.setItem(
                'solvimon_subscription_management_redirect_selection:ppsu_1',
                JSON.stringify({
                    savedAt: Date.now(),
                    value: { pricingPlanId: 'ppla_gone', enabledPricingIds: ['pri_5000'] },
                }),
            );

            const wrapper = mountComponent({
                currentPricingId: 'pri_1000',
                planGroupOptions: planOptions,
            });
            await flushPromises();

            expect(findForm(wrapper).props('pricingPlanId')).toBe('ppla_starter');
            // The rest of the same selection is restored, so the plan was turned down on its own.
            expect(findForm(wrapper).props('enabledPricingIds')).toEqual(['pri_5000']);
        });

        it('puts back the add-ons they had chosen, dropping any the plan no longer holds', async () => {
            redirectReturn.value = true;
            sessionStorage.setItem(
                'solvimon_subscription_management_redirect_selection:ppsu_1',
                JSON.stringify({
                    savedAt: Date.now(),
                    value: { enabledPricingIds: ['pri_5000', 'pri_gone'] },
                }),
            );

            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });
            await flushPromises();

            expect(findForm(wrapper).props('enabledPricingIds')).toEqual(['pri_5000']);
        });

        it('restores the plan when the group answers after the screen has mounted', async () => {
            redirectReturn.value = true;
            sessionStorage.setItem(
                'solvimon_subscription_management_redirect_selection:ppsu_1',
                JSON.stringify({
                    savedAt: Date.now(),
                    value: { pricingPlanId: 'ppla_pro', enabledPricingIds: [] },
                }),
            );
            const options = ref<SubscriptionPlanOption[]>([]);

            const wrapper = mountComponent({
                currentPricingId: 'pri_1000',
                planGroup: { options, currentPricingPlanId: ref('ppla_starter') },
            });
            await flushPromises();

            options.value = planOptions;
            await flushPromises();

            expect(findForm(wrapper).props('pricingPlanId')).toBe('ppla_pro');
            // Kept for a retry from the modal that just reopened to confirm the return.
            expect(
                JSON.parse(
                    sessionStorage.getItem(
                        'solvimon_subscription_management_redirect_selection:ppsu_1',
                    ) ?? 'null',
                ),
            ).toMatchObject({ value: { pricingPlanId: 'ppla_pro' } });
        });

        it('leaves the schedule alone when nothing of the choice is left in the plan', async () => {
            redirectReturn.value = true;
            sessionStorage.setItem(
                'solvimon_subscription_management_redirect_selection:ppsu_1',
                JSON.stringify({ savedAt: Date.now(), value: { enabledPricingIds: ['pri_gone'] } }),
            );

            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });
            await flushPromises();

            // Not an empty group with an Update button that cannot be pressed.
            expect(findForm(wrapper).props('enabledPricingIds')).toEqual(['pri_1000']);
        });

        it('forgets the trip when a method is stored without leaving the page', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();
            findForm(wrapper).vm.$emit('add-payment-method');
            await flushPromises();

            wrapper.findComponent({ name: 'AddPaymentMethodModal' }).vm.$emit('stored');
            await flushPromises();

            expect(
                sessionStorage.getItem(
                    'solvimon_subscription_management_redirect_selection:ppsu_1',
                ),
            ).toBeNull();
        });

        it('opens no modal on a visit that is not a redirect return', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            expect(wrapper.findComponent({ name: 'AddPaymentMethodModal' }).exists()).toBe(false);
        });

        it('reloads the methods once one is stored, so the form can select it', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();
            findForm(wrapper).vm.$emit('add-payment-method');
            await flushPromises();
            mockFetchAll.mockClear();

            wrapper.findComponent({ name: 'AddPaymentMethodModal' }).vm.$emit('stored');
            await flushPromises();

            expect(mockFetchAll).toHaveBeenCalled();
            expect(wrapper.findComponent({ name: 'AddPaymentMethodModal' }).exists()).toBe(false);
        });

        it('describes the button by nothing while there is a method', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });

            expect(
                wrapper.find('.sv-subscription-management__update').attributes('aria-describedby'),
            ).toBeUndefined();
        });
    });

    describe('loading', () => {
        it('reports a subscription that cannot be loaded in place of the form', () => {
            const wrapper = mountComponent({
                subscription: null,
                subscriptionError: new Error('nope'),
            });

            expect(wrapper.find('.sv-subscription-management__load-error').exists()).toBe(true);
            expect(wrapper.find('.sv-subscription-management__empty-state').exists()).toBe(false);
        });

        it('holds the screen back until it knows whether the plan can be changed', async () => {
            const isPending = ref(true);
            const wrapper = mountComponent({
                subscription: subscriptionWithoutGroups,
                planGroup: { isPending },
            });

            expect(wrapper.find('.sv-subscription-management__empty-state').exists()).toBe(false);

            isPending.value = false;
            await flushPromises();

            expect(wrapper.find('.sv-subscription-management__empty-state').exists()).toBe(true);
        });

        it('reports a plan group that cannot be loaded when there is nothing else to change', () => {
            const wrapper = mountComponent({
                subscription: subscriptionWithoutGroups,
                planGroup: { error: ref(new Error('boom')) },
            });

            expect(wrapper.find('.sv-subscription-management__load-error').exists()).toBe(true);
        });

        it('still offers the pricings when the plan group cannot be loaded', () => {
            const wrapper = mountComponent({ planGroup: { error: ref(new Error('boom')) } });

            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(true);
        });

        it('says there is nothing to change when no group can be changed', () => {
            const wrapper = mountComponent({ subscription: subscriptionWithoutGroups });

            expect(wrapper.find('.sv-subscription-management__empty-state').exists()).toBe(true);
        });

        it('says there is nothing to change when no schedule is running', () => {
            const wrapper = mountComponent({
                subscription: {
                    ...mockSubscription,
                    pricing_plan_schedule_infos: [
                        {
                            ...mockSubscription.pricing_plan_schedule_infos[0],
                            end_at: '2026-02-01T00:00:00.000Z',
                        },
                    ],
                } as unknown as PricingPlanSubscriptionExpanded,
            });

            expect(wrapper.find('.sv-subscription-management__empty-state').exists()).toBe(true);
            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(false);
        });
    });

    describe('customized pricings', () => {
        /** The enabled pricing has been customized for this subscription, under an id of its own. */
        const customizedSubscription = {
            ...mockSubscription,
            pricing_plan_schedule_infos: [
                {
                    ...mockSubscription.pricing_plan_schedule_infos[0],
                    pricing_plan_schedule: {
                        ...mockSubscription.pricing_plan_schedule_infos[0].pricing_plan_schedule,
                        enabled_pricings: [],
                        override_pricings: [
                            { id: 'pri_1000_custom', original_pricing_id: 'pri_1000' },
                        ],
                    },
                },
            ],
        } as unknown as PricingPlanSubscriptionExpanded;

        // Without the group the screen would have nothing to manage, and say so instead.
        it('finds the group of a customized pricing the host names', () => {
            const wrapper = mountComponent({
                subscription: customizedSubscription,
                currentPricingId: 'pri_1000_custom',
            });

            expect(wrapper.find('.sv-subscription-management__customized-pricing').exists()).toBe(
                true,
            );
            expect(wrapper.find('.sv-subscription-management__empty-state').exists()).toBe(false);
        });

        it('says it cannot be changed here, in place of a form that would drop it', () => {
            const wrapper = mountComponent({ subscription: customizedSubscription });

            expect(wrapper.find('.sv-subscription-management__customized-pricing').exists()).toBe(
                true,
            );
            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(false);
            expect(wrapper.find('.sv-subscription-management__summary').exists()).toBe(false);
        });

        it('neither prices nor commits a change', async () => {
            const wrapper = mountComponent({
                subscription: customizedSubscription,
                currentPricingId: 'pri_5000',
            });
            await flushPromises();

            await wrapper.find('.sv-subscription-management__update').trigger('click');
            await flushPromises();

            expect(mockLoadPreview).not.toHaveBeenCalled();
            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
            expect(
                wrapper.find('.sv-subscription-management__update').attributes('aria-describedby'),
            ).toBe('sv-subscription-management__customized-pricing-message');
        });
    });

    describe('updating the subscription', () => {
        const update = async (wrapper: ReturnType<typeof mountComponent>) => {
            // The form picks a payment method as it mounts, which only enables the button a tick later.
            await flushPromises();
            await wrapper.find('.sv-subscription-management__update').trigger('click');
            await flushPromises();

            return wrapper;
        };

        const isDisabled = (wrapper: ReturnType<typeof mountComponent>) =>
            wrapper.find('.sv-subscription-management__update').attributes('disabled') !==
            undefined;

        it('starts a new schedule with the pricings that are selected', async () => {
            await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(mockCreatePricingPlanSchedule).toHaveBeenCalledWith({
                pricingPlanSubscriptionId: 'ppsu_1',
                enabledPricings: [{ pricing_id: 'pri_5000' }],
            });
        });

        it('commits when the form is submitted, as Enter in it does', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            await wrapper.find('.sv-subscription-management__form').trigger('submit');
            await flushPromises();

            expect(mockCreatePricingPlanSchedule).toHaveBeenCalledTimes(1);
        });

        it('sends the pricings of the groups it is not changing along too', async () => {
            await update(
                mountComponent({
                    currentPricingId: 'pri_5000',
                    extraEnabledPricingIds: ['pri_other_group'],
                }),
            );

            expect(mockCreatePricingPlanSchedule).toHaveBeenCalledWith(
                expect.objectContaining({
                    enabledPricings: [
                        { pricing_id: 'pri_other_group' },
                        { pricing_id: 'pri_5000' },
                    ],
                }),
            );
        });

        it('confirms the change once it is committed, naming what was changed', async () => {
            const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementSuccess' })
                    .props('pricingGroupName'),
            ).toBe('Credit packs');
        });

        it('stops offering the change once it is committed', async () => {
            const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(false);
            expect(wrapper.find('.sv-subscription-management__summary').exists()).toBe(false);
            expect(wrapper.find('.sv-subscription-management__update').exists()).toBe(false);
        });

        it('stays put until the customer is done reading the confirmation', async () => {
            const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(mockDispatchAction).not.toHaveBeenCalled();

            await wrapper.find('.sv-subscription-management__done').trigger('click');

            expect(mockDispatchAction).toHaveBeenCalledWith({
                action: 'view-customer-overview',
            });
        });

        it('reports a failure and stays put', async () => {
            mockCreatePricingPlanSchedule.mockRejectedValue(new Error('nope'));

            const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(wrapper.find('.sv-subscription-management__update-error').exists()).toBe(true);
            expect(mockDispatchAction).not.toHaveBeenCalled();
        });

        it('offers the change again when the API refuses it', async () => {
            mockCreatePricingPlanSchedule.mockRejectedValue(new ApiError({ statusCode: 400 }));

            const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(wrapper.find('.sv-subscription-management__update-error').text()).toContain(
                'Please try again',
            );
            expect(isDisabled(wrapper)).toBe(false);
        });

        it.each([
            ['the request gets no answer', new TypeError('Failed to fetch')],
            ['the API fails', new ApiError({ statusCode: 503 })],
        ])(
            'says the change may still go through, and does not offer it again, when %s',
            async (_, failure) => {
                mockCreatePricingPlanSchedule.mockRejectedValue(failure);

                const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

                expect(wrapper.find('.sv-subscription-management__update-error').text()).toContain(
                    "We couldn't confirm your change",
                );
                expect(isDisabled(wrapper)).toBe(true);
                expect(
                    wrapper.findComponent({ name: 'SubscriptionManagementForm' }).props('disabled'),
                ).toBe(true);
            },
        );

        it('locks the form while the change is being committed', async () => {
            mockCreatePricingPlanSchedule.mockReturnValue(new Promise(() => {}));

            const wrapper = await update(mountComponent({ currentPricingId: 'pri_5000' }));

            expect(
                wrapper.findComponent({ name: 'SubscriptionManagementForm' }).props('disabled'),
            ).toBe(true);
        });

        it('cannot be submitted while the initial data is still loading', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000', isLoading: true });

            expect(isDisabled(wrapper)).toBe(true);
        });

        it('cannot be submitted until something pays for the change', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000', paymentMethods: [] });
            await flushPromises();

            expect(isDisabled(wrapper)).toBe(true);
        });

        it('can be submitted once a change is priced and a payment method is selected', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000' });
            await flushPromises();

            expect(isDisabled(wrapper)).toBe(false);
        });

        it('cannot be submitted while nothing has changed, so no duplicate schedule starts', async () => {
            const wrapper = await update(mountComponent({ currentPricingId: 'pri_1000' }));

            expect(isDisabled(wrapper)).toBe(true);
            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
        });

        it('cannot be submitted while the change is still being priced', async () => {
            const wrapper = await update(
                mountComponent({ currentPricingId: 'pri_5000', preview: { isPending: ref(true) } }),
            );

            expect(isDisabled(wrapper)).toBe(true);
            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
        });

        it('cannot be submitted when the change could not be priced', async () => {
            const wrapper = await update(
                mountComponent({
                    currentPricingId: 'pri_5000',
                    preview: { invoice: ref(undefined), error: ref(new Error('nope')) },
                }),
            );

            expect(isDisabled(wrapper)).toBe(true);
            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
        });

        it('cannot be submitted when there is no group to change', async () => {
            const wrapper = await update(
                mountComponent({ subscription: subscriptionWithoutGroups }),
            );

            expect(isDisabled(wrapper)).toBe(true);
            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
        });

        it('does not commit anything while no payment method is selected', async () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_5000', paymentMethods: [] });

            await update(wrapper);

            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
        });

        it('renders the secure payments KPI below it', () => {
            const wrapper = mountComponent({ currentPricingId: 'pri_1000' });

            expect(wrapper.find('.sv-subscription-management__kpi').exists()).toBe(true);
        });
    });

    describe('changing plan', () => {
        const pickPlan = async (
            wrapper: ReturnType<typeof mountComponent>,
            pricingPlanId: string,
        ) => {
            wrapper
                .findComponent({ name: 'SubscriptionManagementForm' })
                .vm.$emit('update:pricingPlanId', pricingPlanId);
            await flushPromises();

            return wrapper;
        };

        const update = async (wrapper: ReturnType<typeof mountComponent>) => {
            await wrapper.find('.sv-subscription-management__update').trigger('click');
            await flushPromises();

            return wrapper;
        };

        it('asks the subscription for the group its active schedule runs in', () => {
            mountComponent({ planGroupOptions: planOptions });

            expect(mockLoadPlanGroup).toHaveBeenCalledWith({
                subscriptionId: 'ppsu_1',
                scheduleInfo: expect.objectContaining({ id: 'ppsc_active' }),
            });
        });

        it('opens on the plan the subscription runs on today', () => {
            const wrapper = mountComponent({ planGroupOptions: planOptions });

            expect(
                wrapper
                    .findComponent({ name: 'SubscriptionManagementForm' })
                    .props('pricingPlanId'),
            ).toBe('ppla_starter');
        });

        it('renders the form for a plan group even when there is no pricing group to change', () => {
            const wrapper = mountComponent({
                subscription: subscriptionWithoutGroups,
                planGroupOptions: planOptions,
            });

            expect(wrapper.find('.sv-subscription-management__form').exists()).toBe(true);
        });

        it('explains when the move lands and prices it in the order summary', async () => {
            const wrapper = await pickPlan(
                mountComponent({ planGroupOptions: planOptions }),
                'ppla_pro',
            );

            expect(wrapper.find('.sv-subscription-management__plan-change-summary').exists()).toBe(
                true,
            );
            expect(
                wrapper.findComponent({ name: 'SubscriptionManagementSummary' }).props('invoice'),
            ).toEqual({ id: 'invo_plan_change' });
        });

        it('previews the move to the plan picked', async () => {
            await pickPlan(mountComponent({ planGroupOptions: planOptions }), 'ppla_pro');

            expect(mockLoadPlanChangePreview).toHaveBeenCalledWith({
                subscriptionId: 'ppsu_1',
                pricingPlanId: 'ppla_pro',
            });
        });

        it('does not preview a move while the current plan is kept', () => {
            mountComponent({ planGroupOptions: planOptions });

            expect(mockLoadPlanChangePreview).not.toHaveBeenCalled();
        });

        it('drops the customisations of the current plan once another plan is picked', async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_1000',
                planGroupOptions: planOptions,
            });
            const form = wrapper.findComponent({ name: 'SubscriptionManagementForm' });
            expect(form.props('pricingGroup')).toBeDefined();

            await pickPlan(wrapper, 'ppla_pro');

            expect(form.props('pricingGroup')).toBeUndefined();
        });

        const downgradeOption: SubscriptionPlanOption = {
            pricingPlanId: 'ppla_free',
            name: 'Free',
            isCurrent: false,
            direction: 'DOWNGRADE',
            changeType: 'NEXT_BILLING_PERIOD',
        };

        it.each([
            ['a higher plan is picked', planOptions, undefined, 'ppla_pro', 'Upgrade plan'],
            [
                'a lower plan is picked',
                [downgradeOption, ...planOptions],
                undefined,
                'ppla_free',
                'Downgrade plan',
            ],
            [
                'the current plan is kept unchanged',
                planOptions,
                undefined,
                undefined,
                'Your current plan',
            ],
            [
                'a pricing on the current plan changes',
                planOptions,
                'pri_5000',
                undefined,
                'Update subscription',
            ],
            ['there is no other plan to move to', [], undefined, undefined, 'Update subscription'],
        ])(
            'labels the button for when %s',
            async (_, planGroupOptions, currentPricingId, picked, label) => {
                const wrapper = mountComponent({ planGroupOptions, currentPricingId });
                if (picked) await pickPlan(wrapper, picked);

                expect(wrapper.find('.sv-subscription-management__update').text()).toBe(label);
            },
        );

        it('moves the subscription to the plan that was picked', async () => {
            const wrapper = await pickPlan(
                mountComponent({ currentPricingId: 'pri_1000', planGroupOptions: planOptions }),
                'ppla_pro',
            );

            await update(wrapper);

            expect(mockChangeSubscriptionPlan).toHaveBeenCalledWith({
                id: 'ppsu_1',
                pricingPlanId: 'ppla_pro',
            });
            expect(mockCreatePricingPlanSchedule).not.toHaveBeenCalled();
        });

        it('commits a move on its own price, whatever the pricings on this plan cost', async () => {
            const wrapper = await pickPlan(
                mountComponent({
                    currentPricingId: 'pri_1000',
                    planGroupOptions: planOptions,
                    preview: { invoice: ref(undefined), error: ref(new Error('not priced')) },
                }),
                'ppla_pro',
            );

            await update(wrapper);

            expect(mockChangeSubscriptionPlan).toHaveBeenCalledWith({
                id: 'ppsu_1',
                pricingPlanId: 'ppla_pro',
            });
        });

        it('does not commit a move before its price has loaded', async () => {
            const wrapper = await pickPlan(
                mountComponent({
                    planGroupOptions: planOptions,
                    planChangePreview: { invoice: ref(undefined), isPending: ref(true) },
                }),
                'ppla_pro',
            );

            expect(
                wrapper.find('.sv-subscription-management__update').attributes('disabled'),
            ).toBeDefined();
            await update(wrapper);
            expect(mockChangeSubscriptionPlan).not.toHaveBeenCalled();
        });

        it('does not commit a move whose price could not be loaded', async () => {
            const wrapper = await pickPlan(
                mountComponent({
                    planGroupOptions: planOptions,
                    planChangePreview: { invoice: ref(undefined), error: ref(new Error('nope')) },
                }),
                'ppla_pro',
            );

            expect(
                wrapper.findComponent({ name: 'SubscriptionManagementSummary' }).props('hasError'),
            ).toBe(true);
            await update(wrapper);
            expect(mockChangeSubscriptionPlan).not.toHaveBeenCalled();
        });

        it('starts a new schedule instead when the plan is left alone', async () => {
            const wrapper = mountComponent({
                currentPricingId: 'pri_5000',
                planGroupOptions: planOptions,
            });
            await flushPromises();

            await update(wrapper);

            expect(mockCreatePricingPlanSchedule).toHaveBeenCalled();
            expect(mockChangeSubscriptionPlan).not.toHaveBeenCalled();
        });

        it('confirms the move by naming the plan it landed on', async () => {
            const wrapper = await pickPlan(
                mountComponent({ currentPricingId: 'pri_1000', planGroupOptions: planOptions }),
                'ppla_pro',
            );

            await update(wrapper);

            const success = wrapper.findComponent({ name: 'SubscriptionManagementSuccess' });

            expect(success.props('pricingPlanName')).toBe('Pro');
            expect(success.props('pricingGroupName')).toBeUndefined();
        });

        it('reports a failed move and stays put', async () => {
            mockChangeSubscriptionPlan.mockRejectedValue(new Error('nope'));

            const wrapper = await pickPlan(
                mountComponent({ currentPricingId: 'pri_1000', planGroupOptions: planOptions }),
                'ppla_pro',
            );

            await update(wrapper);

            expect(wrapper.find('.sv-subscription-management__update-error').exists()).toBe(true);
            expect(wrapper.find('.sv-subscription-management__success').exists()).toBe(false);
        });

        // Nothing is enabled to pay for, but the move itself is still something to commit.
        it('can be committed for a schedule with no pricings enabled at all', async () => {
            const withoutEnabledPricings = {
                ...mockSubscription,
                pricing_plan_schedule_infos: [
                    {
                        ...mockSubscription.pricing_plan_schedule_infos[0],
                        pricing_plan_schedule: {
                            ...mockSubscription.pricing_plan_schedule_infos[0]
                                .pricing_plan_schedule,
                            enabled_pricings: [],
                        },
                    },
                ],
            } as unknown as PricingPlanSubscriptionExpanded;

            const wrapper = await pickPlan(
                mountComponent({
                    subscription: withoutEnabledPricings,
                    planGroupOptions: planOptions,
                }),
                'ppla_pro',
            );

            await update(wrapper);

            expect(mockChangeSubscriptionPlan).toHaveBeenCalledWith({
                id: 'ppsu_1',
                pricingPlanId: 'ppla_pro',
            });
        });

        it('can be committed for a plan that has no pricings to enable', async () => {
            const wrapper = await pickPlan(
                mountComponent({
                    subscription: subscriptionWithoutGroups,
                    planGroupOptions: planOptions,
                }),
                'ppla_pro',
            );

            await update(wrapper);

            expect(mockChangeSubscriptionPlan).toHaveBeenCalledWith({
                id: 'ppsu_1',
                pricingPlanId: 'ppla_pro',
            });
        });
    });

    describe('cancelling', () => {
        const runningSubscription = {
            ...mockSubscription,
            status: 'ACTIVE',
            type: 'BILLING',
        } as unknown as PricingPlanSubscriptionExpanded;

        const cancelledSubscription = {
            ...runningSubscription,
            inactive_periods: [{ type: 'CANCEL', start_at: '2099-05-01T00:00:00.000Z' }],
        } as unknown as PricingPlanSubscriptionExpanded;

        const findModal = (wrapper: ReturnType<typeof mountComponent>) =>
            wrapper.findComponent({ name: 'SubscriptionCancellationModal' });

        it('offers to cancel a running subscription', () => {
            const wrapper = mountComponent({ subscription: runningSubscription });

            expect(wrapper.find('.sv-subscription-management__cancel').text()).toBe(
                'Cancel subscription',
            );
            expect(wrapper.find('.sv-subscription-management__renew').exists()).toBe(false);
        });

        it('offers to renew a subscription whose cancellation has yet to take effect', () => {
            const wrapper = mountComponent({ subscription: cancelledSubscription });

            expect(wrapper.find('.sv-subscription-management__renew').text()).toBe(
                'Renew subscription',
            );
            expect(wrapper.find('.sv-subscription-management__cancel').exists()).toBe(false);
        });

        it('loads neither the modal nor the customer until the customer asks to cancel', () => {
            const wrapper = mountComponent({ subscription: runningSubscription });

            expect(findModal(wrapper).exists()).toBe(false);
            expect(mockFetchCustomer).not.toHaveBeenCalled();
        });

        it('confirms the cancellation in the modal, dated for the customer', async () => {
            const wrapper = mountComponent({ subscription: runningSubscription });

            await wrapper.find('.sv-subscription-management__cancel').trigger('click');
            await flushPromises();

            const modal = findModal(wrapper);
            expect(modal.props('showModal')).toBe(true);
            expect(modal.props('variant')).toBe('CANCEL');
            expect(modal.props('paymentMethod')).toEqual(savedPaymentMethod);
            expect(mockFetchCustomer).toHaveBeenCalledTimes(1);
            expect(modal.props('customer')).toEqual({
                id: 'cus_123',
                timezone: 'Europe/Amsterdam',
            });
        });

        it('confirms a renewal in the same modal', async () => {
            const wrapper = mountComponent({ subscription: cancelledSubscription });

            await wrapper.find('.sv-subscription-management__renew').trigger('click');
            await flushPromises();

            expect(findModal(wrapper).props('variant')).toBe('RENEW');
        });

        it('reloads the subscription and says so once the cancellation is confirmed', async () => {
            const wrapper = mountComponent({ subscription: runningSubscription });
            await wrapper.find('.sv-subscription-management__cancel').trigger('click');
            await flushPromises();
            mockGet.mockClear();

            findModal(wrapper).vm.$emit('confirmed');
            await flushPromises();

            expect(mockGet).toHaveBeenCalled();
            expect(wrapper.find('.sv-subscription-management__cancellation-success').exists()).toBe(
                true,
            );
        });

        it('keeps the screen and logs it when the reload after a cancellation fails', async () => {
            const wrapper = mountComponent({ subscription: runningSubscription });
            await wrapper.find('.sv-subscription-management__cancel').trigger('click');
            await flushPromises();
            const failure = new Error('offline');
            mockGet.mockRejectedValueOnce(failure);

            findModal(wrapper).vm.$emit('confirmed');
            await flushPromises();

            expect(wrapper.find('.sv-subscription-management__load-error').exists()).toBe(false);
            expect(mockLoggerError).toHaveBeenCalledWith(
                'SUBSCRIPTION_LOAD_FAILED',
                expect.any(String),
                {},
                failure,
            );
        });

        it('closes the modal without changing anything when it is dismissed', async () => {
            const wrapper = mountComponent({ subscription: runningSubscription });
            await wrapper.find('.sv-subscription-management__cancel').trigger('click');
            await flushPromises();

            findModal(wrapper).vm.$emit('close');
            await flushPromises();

            expect(findModal(wrapper).props('showModal')).toBe(false);
            expect(wrapper.find('.sv-subscription-management__cancellation-success').exists()).toBe(
                false,
            );
        });
    });
});
