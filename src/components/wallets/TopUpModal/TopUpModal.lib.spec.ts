import type {
    CustomerWalletBalanceItem,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import {
    getAutoTopUpBounds,
    getAutoTopUpConversionRate,
    getAutoTopUpCreditUnitName,
    getAutoTopUpDenomination,
    getTopUpPricingItems,
    getTopUpSubscriptions,
    isTopUpRefusal,
    withTopUpPricingItemsForSchedules,
} from './TopUpModal.lib';
import { ApiError } from '@/services/apiError';

const WALLET_TYPE_ID = 'wtyp_1';

const flexibleConfig = {
    object_type: 'PRICING_ITEM_CONFIG',
    id: 'pico_1',
    details: {
        pricing_type: 'FLEXIBLE',
        bands: [
            {
                minimum_amount: { quantity: '5.00', currency: 'EUR' },
                maximum_amount: { quantity: '500.00', currency: 'EUR' },
            },
        ],
    },
    on_demand: true,
    wallet_grants: [
        {
            wallet_type_id: WALLET_TYPE_ID,
            credits_grant: { conversion: { credit_type_id: 'ctyp_1', rate: '10' } },
        },
    ],
};

const creditsOf = (quantity: string) => ({
    credits: {
        quantity,
        credit_type_id: 'ctyp_1',
        credit_type: { unit_name: { singular: 'bitcoin', plural: 'bitcoins' } },
    },
});

const createWalletBalanceItem = ({
    configs = [flexibleConfig],
    unitName = { singular: 'bitcoin', plural: 'bitcoins' },
    balance,
    walletTypeId = WALLET_TYPE_ID,
}: {
    configs?: unknown[];
    unitName?: { singular: string; plural: string } | null;
    balance?: unknown;
    walletTypeId?: string | null;
} = {}) =>
    ({
        wallet_id: 'wall_1',
        ...(walletTypeId && { wallet: { wallet_type_id: walletTypeId } }),
        wallet_balance: {
            balance: balance ?? {
                credits: {
                    quantity: '100',
                    credit_type_id: 'ctyp_1',
                    ...(unitName && { credit_type: { unit_name: unitName } }),
                },
            },
        },
        charge_on_demand_pricing_items: [
            {
                pricing_item_id: 'prii_1',
                pricing_plan_schedule_id: 'ppsc_1',
                pricing_item: { object_type: 'PRICING_ITEM', id: 'prii_1', configs },
            },
        ],
    }) as unknown as CustomerWalletBalanceItem;

describe('getTopUpPricingItems flexible pricing', () => {
    const flexiblePricingOf = (walletBalanceItem: CustomerWalletBalanceItem) =>
        getTopUpPricingItems(walletBalanceItem)[0]?.flexiblePricing;

    it('reads the bounds, currency and credits conversion of the flexible item', () => {
        expect(flexiblePricingOf(createWalletBalanceItem())).toEqual({
            config: {
                minimum_amount: { quantity: '5.00', currency: 'EUR' },
                maximum_amount: { quantity: '500.00', currency: 'EUR' },
            },
            currency: 'EUR',
            creditsConfiguration: {
                conversionRate: '10',
                unitNameSingle: 'bitcoin',
                unitNamePlural: 'bitcoins',
            },
            bounds: {
                minimum: creditsOf('50'),
                maximum: creditsOf('5000'),
            },
        });
    });

    it('omits the credits configuration when the item grants no credits', () => {
        const configs = [{ ...flexibleConfig, wallet_grants: undefined }];

        expect(flexiblePricingOf(createWalletBalanceItem({ configs }))).toEqual({
            config: {
                minimum_amount: { quantity: '5.00', currency: 'EUR' },
                maximum_amount: { quantity: '500.00', currency: 'EUR' },
            },
            currency: 'EUR',
            bounds: {
                minimum: { amount: { quantity: '5.00', currency: 'EUR' } },
                maximum: { amount: { quantity: '500.00', currency: 'EUR' } },
            },
        });
    });

    it('omits the credits configuration for a money based wallet', () => {
        const balance = { amount: { quantity: '100.00', currency: 'EUR' } };

        expect(
            flexiblePricingOf(createWalletBalanceItem({ balance }))?.creditsConfiguration,
        ).toBeUndefined();
    });

    it('uses the credits grant when the balance carries no wallet type', () => {
        expect(
            flexiblePricingOf(createWalletBalanceItem({ walletTypeId: null }))
                ?.creditsConfiguration,
        ).toEqual({
            conversionRate: '10',
            unitNameSingle: 'bitcoin',
            unitNamePlural: 'bitcoins',
        });
    });

    it('ignores a grant for another wallet type', () => {
        const configs = [
            {
                ...flexibleConfig,
                wallet_grants: [
                    {
                        wallet_type_id: 'wtyp_other',
                        credits_grant: { conversion: { credit_type_id: 'ctyp_2', rate: '3' } },
                    },
                ],
            },
        ];

        expect(
            flexiblePricingOf(createWalletBalanceItem({ configs }))?.creditsConfiguration,
        ).toBeUndefined();
    });

    it('keeps the conversion rate when the credit type has no unit name', () => {
        expect(
            flexiblePricingOf(createWalletBalanceItem({ unitName: null }))?.creditsConfiguration,
        ).toEqual({ conversionRate: '10' });
    });

    it('ignores pricing items that are not flexible or not on demand', () => {
        const notFlexible = { ...flexibleConfig, details: { pricing_type: 'FIXED', bands: [] } };
        const notOnDemand = { ...flexibleConfig, on_demand: false };

        expect(
            flexiblePricingOf(createWalletBalanceItem({ configs: [notFlexible] })),
        ).toBeUndefined();
        expect(
            flexiblePricingOf(createWalletBalanceItem({ configs: [notOnDemand] })),
        ).toBeUndefined();
    });
});

describe('getTopUpPricingItems', () => {
    const createBalanceItem = (entries: unknown[]) =>
        ({
            wallet_id: 'wall_1',
            wallet_balance: {},
            charge_on_demand_pricing_items: entries,
        }) as unknown as CustomerWalletBalanceItem;

    const createEntry = ({
        pricingItemId = 'prii_1',
        scheduleId,
        configs = [flexibleConfig],
    }: {
        pricingItemId?: string | null;
        scheduleId?: string;
        configs?: unknown[] | null;
    } = {}) => ({
        ...(pricingItemId && { pricing_item_id: pricingItemId }),
        ...(scheduleId && { pricing_plan_schedule_id: scheduleId }),
        pricing_item: {
            object_type: 'PRICING_ITEM',
            ...(pricingItemId && { id: pricingItemId }),
            ...(configs && { configs }),
        },
    });

    it('reads the configs nested under pricing_item', () => {
        const result = getTopUpPricingItems(
            createBalanceItem([
                createEntry({ configs: [flexibleConfig, { id: 'pico_2', on_demand: true }] }),
            ]),
        );

        expect(result.map(({ config }) => config.id)).toEqual(['pico_1', 'pico_2']);
    });

    it('carries the item id and the schedule the top-up is charged on', () => {
        const [result] = getTopUpPricingItems(
            createBalanceItem([createEntry({ scheduleId: 'ppsc_1' })]),
        );

        expect(result.pricingItemId).toBe('prii_1');
        expect(result.pricingPlanScheduleId).toBe('ppsc_1');
    });

    it('leaves the schedule out when the entry does not name one', () => {
        const [result] = getTopUpPricingItems(createBalanceItem([createEntry()]));

        expect(result.pricingPlanScheduleId).toBeUndefined();
    });

    it('falls back to the nested item id when the entry omits it', () => {
        const [result] = getTopUpPricingItems(
            createBalanceItem([
                {
                    pricing_item: { id: 'prii_nested', configs: [flexibleConfig] },
                },
            ]),
        );

        expect(result.pricingItemId).toBe('prii_nested');
    });

    it('keeps configs that do not carry the on_demand flag', () => {
        const result = getTopUpPricingItems(
            createBalanceItem([
                createEntry({ configs: [{ id: 'pico_a' }, { id: 'pico_b', on_demand: false }] }),
            ]),
        );

        expect(result.map(({ config }) => config.id)).toEqual(['pico_a', 'pico_b']);
    });

    it('skips entries with no configs, no item, or no id', () => {
        const result = getTopUpPricingItems(
            createBalanceItem([
                createEntry({ pricingItemId: 'prii_no_configs', configs: null }),
                { pricing_item_id: 'prii_no_item' },
                createEntry({ pricingItemId: null }),
                createEntry({ pricingItemId: 'prii_ok' }),
            ]),
        );

        expect(result.map(({ pricingItemId }) => pricingItemId)).toEqual(['prii_ok']);
    });

    it('returns nothing without a wallet balance item', () => {
        expect(getTopUpPricingItems()).toEqual([]);
    });

    describe('an item priced per currency or billing period', () => {
        const usdConfig = { id: 'pico_usd', on_demand: true };
        const eurConfig = { id: 'pico_eur', on_demand: true };
        const entry = {
            pricing_item_id: 'prii_1',
            pricing_plan_schedule_id: 'ppsc_1',
            pricing_item: {
                id: 'prii_1',
                pricing_currency_configs: [
                    { currency: 'USD', configs: [usdConfig] },
                    {
                        currency: 'EUR',
                        billing_period_configs: [
                            { billing_period: { type: 'MONTH', value: 1 }, configs: [eurConfig] },
                        ],
                    },
                ],
            },
        };
        const createWallet = (balance: unknown) =>
            ({
                wallet_id: 'wall_1',
                wallet_balance: { balance },
                charge_on_demand_pricing_items: [entry],
            }) as unknown as CustomerWalletBalanceItem;

        it("offers only the configs in the wallet's currency", () => {
            const result = getTopUpPricingItems(
                createWallet({ amount: { quantity: '10', currency: 'EUR' } }),
            );

            expect(result.map(({ config }) => config.id)).toEqual(['pico_eur']);
        });

        const creditsWallet = createWallet({
            credits: { quantity: '10', credit_type_id: 'ctyp_1' },
        });

        it('offers a credits wallet the billing currency of the subscription it is charged on', () => {
            const subscription = {
                id: 'ppsu_1',
                billing_currency: 'EUR',
                pricing_plan_schedule_infos: [{ id: 'ppsc_1' }],
            } as unknown as PricingPlanSubscriptionExpanded;

            const result = getTopUpPricingItems(creditsWallet, [subscription]);

            expect(result.map(({ config }) => config.id)).toEqual(['pico_eur']);
        });

        it('offers every currency to a credits wallet when no subscription carries the schedule', () => {
            const result = getTopUpPricingItems(creditsWallet);

            expect(result.map(({ config }) => config.id)).toEqual(['pico_usd', 'pico_eur']);
        });

        it('reads configs kept per billing period on the item itself', () => {
            const result = getTopUpPricingItems(
                createBalanceItem([
                    {
                        pricing_item_id: 'prii_2',
                        pricing_item: {
                            billing_period_configs: [
                                {
                                    billing_period: { type: 'MONTH', value: 1 },
                                    configs: [flexibleConfig],
                                },
                            ],
                        },
                    },
                ]),
            );

            expect(result.map(({ config }) => config.id)).toEqual(['pico_1']);
        });
    });
});

describe('getTopUpPricingItems pricing kinds', () => {
    const createBalanceItem = (configs: unknown[]) =>
        ({
            wallet_id: 'wall_1',
            wallet_balance: {},
            charge_on_demand_pricing_items: [
                {
                    pricing_item_id: 'prii_1',
                    pricing_plan_schedule_id: 'ppsc_1',
                    pricing_item: { id: 'prii_1', configs },
                },
            ],
        }) as unknown as CustomerWalletBalanceItem;

    const fixedConfig = {
        id: 'pico_fixed',
        on_demand: true,
        details: {
            pricing_type: 'FIXED',
            bands: [{ fixed_amount: { quantity: '10.00', currency: 'EUR' } }],
        },
    };

    it('resolves the amount a fixed top-up costs', () => {
        const [result] = getTopUpPricingItems(createBalanceItem([fixedConfig]));

        expect(result.fixedPricing).toEqual({
            amount: { quantity: '10.00', currency: 'EUR' },
            value: { amount: { quantity: '10.00', currency: 'EUR' } },
        });
        expect(result.flexiblePricing).toBeUndefined();
    });

    it('resolves the bounds a flexible top-up allows', () => {
        const [result] = getTopUpPricingItems(createBalanceItem([flexibleConfig]));

        expect(result.flexiblePricing?.config).toEqual({
            minimum_amount: { quantity: '5.00', currency: 'EUR' },
            maximum_amount: { quantity: '500.00', currency: 'EUR' },
        });
        expect(result.fixedPricing).toBeUndefined();
    });

    it('marks a fixed pricing with no amount as not chargeable', () => {
        const [result] = getTopUpPricingItems(
            createBalanceItem([
                {
                    id: 'pico_fixed',
                    on_demand: true,
                    details: { pricing_type: 'FIXED', bands: [] },
                },
            ]),
        );

        expect(result.fixedPricing).toBeUndefined();
        expect(result.flexiblePricing).toBeUndefined();
    });

    it('leaves both kinds unset for a pricing type it does not handle', () => {
        const [result] = getTopUpPricingItems(
            createBalanceItem([
                { id: 'pico_tiered', on_demand: true, details: { pricing_type: 'TIERED' } },
            ]),
        );

        expect(result.fixedPricing).toBeUndefined();
        expect(result.flexiblePricing).toBeUndefined();
    });

    it('keeps both kinds distinguishable when a wallet offers each', () => {
        const results = getTopUpPricingItems(createBalanceItem([flexibleConfig, fixedConfig]));

        expect(results.map(({ flexiblePricing }) => !!flexiblePricing)).toEqual([true, false]);
        expect(results.map(({ fixedPricing }) => !!fixedPricing)).toEqual([false, true]);
    });
});

describe('withTopUpPricingItemsForSchedules', () => {
    const balanceWith = (scheduleIds: (string | undefined)[]) =>
        ({
            wallet: { wallet_type_id: 'wtyp_1' },
            wallet_balance: { balance: {} },
            charge_on_demand_pricing_items: scheduleIds.map((id, index) => ({
                pricing_item_id: `prii_${index}`,
                ...(id && { pricing_plan_schedule_id: id }),
                pricing_item: { id: `prii_${index}`, configs: [] },
            })),
        }) as unknown as CustomerWalletBalanceItem;

    const scheduleIdsOf = (item?: CustomerWalletBalanceItem) =>
        (
            (item?.charge_on_demand_pricing_items ?? []) as unknown as {
                pricing_plan_schedule_id?: string;
            }[]
        ).map(({ pricing_plan_schedule_id }) => pricing_plan_schedule_id);

    it('keeps only the top-ups billed on the given schedules', () => {
        const filtered = withTopUpPricingItemsForSchedules(
            balanceWith(['ppsc_1', 'ppsc_other', 'ppsc_2']),
            ['ppsc_1', 'ppsc_2'],
        );

        expect(scheduleIdsOf(filtered)).toEqual(['ppsc_1', 'ppsc_2']);
    });

    it('drops entries that name no schedule, since none can be charged', () => {
        const filtered = withTopUpPricingItemsForSchedules(balanceWith([undefined, 'ppsc_1']), [
            'ppsc_1',
        ]);

        expect(scheduleIdsOf(filtered)).toEqual(['ppsc_1']);
    });

    it('comes back empty when none of the top-ups belong to the subscription', () => {
        const filtered = withTopUpPricingItemsForSchedules(balanceWith(['ppsc_other']), ['ppsc_1']);

        expect(scheduleIdsOf(filtered)).toEqual([]);
    });

    it('leaves the balance alone when no schedules are named', () => {
        const balance = balanceWith(['ppsc_1', 'ppsc_other']);

        expect(withTopUpPricingItemsForSchedules(balance, [])).toBe(balance);
    });

    it('has nothing to narrow without a balance', () => {
        expect(withTopUpPricingItemsForSchedules(undefined, ['ppsc_1'])).toBeUndefined();
    });

    it('leaves the rest of the balance untouched', () => {
        const filtered = withTopUpPricingItemsForSchedules(balanceWith(['ppsc_1']), ['ppsc_1']);

        expect(filtered?.wallet?.wallet_type_id).toBe('wtyp_1');
    });
});

describe('getTopUpSubscriptions', () => {
    const balanceOn = (scheduleIds: string[]) =>
        ({
            wallet_id: 'wall_1',
            wallet_balance: {},
            charge_on_demand_pricing_items: scheduleIds.map((id) => ({
                pricing_item_id: 'prii_shared',
                pricing_plan_schedule_id: id,
                pricing_item: { id: 'prii_shared', configs: [] },
            })),
        }) as unknown as CustomerWalletBalanceItem;

    const subscription = (id: string, name: string, scheduleIds: string[]) =>
        ({
            id,
            name,
            pricing_plan_schedule_infos: scheduleIds.map((scheduleId) => ({ id: scheduleId })),
        }) as unknown as PricingPlanSubscriptionExpanded;

    it('links each schedule to the subscription that carries it', () => {
        expect(
            getTopUpSubscriptions(balanceOn(['ppsc_a', 'ppsc_b']), [
                subscription('ppsu_1', 'Pro plan', ['ppsc_a']),
                subscription('ppsu_2', 'Credits add-on', ['ppsc_b']),
            ]),
        ).toEqual([
            { id: 'ppsu_1', name: 'Pro plan', scheduleIds: ['ppsc_a'], enabledPricingIds: [] },
            {
                id: 'ppsu_2',
                name: 'Credits add-on',
                scheduleIds: ['ppsc_b'],
                enabledPricingIds: [],
            },
        ]);
    });

    it('leaves out subscriptions this wallet is not topped up through', () => {
        expect(
            getTopUpSubscriptions(balanceOn(['ppsc_a']), [
                subscription('ppsu_1', 'Pro plan', ['ppsc_a']),
                subscription('ppsu_2', 'Unrelated', ['ppsc_z']),
            ]).map(({ id }) => id),
        ).toEqual(['ppsu_1']);
    });

    it('gathers every schedule of a subscription the wallet names', () => {
        expect(
            getTopUpSubscriptions(balanceOn(['ppsc_a', 'ppsc_b']), [
                subscription('ppsu_1', 'Pro plan', ['ppsc_a', 'ppsc_b', 'ppsc_unused']),
            ]),
        ).toEqual([
            {
                id: 'ppsu_1',
                name: 'Pro plan',
                scheduleIds: ['ppsc_a', 'ppsc_b'],
                enabledPricingIds: [],
            },
        ]);
    });

    it('gathers the pricings running on the schedules the wallet names', () => {
        const withPricings = {
            id: 'ppsu_1',
            name: 'Pro plan',
            pricing_plan_schedule_infos: [
                {
                    id: 'ppsc_a',
                    pricing_plan_schedule: { enabled_pricings: [{ pricing_id: 'pric_1' }] },
                },
                {
                    id: 'ppsc_elsewhere',
                    pricing_plan_schedule: { enabled_pricings: [{ pricing_id: 'pric_other' }] },
                },
            ],
        } as unknown as PricingPlanSubscriptionExpanded;

        expect(
            getTopUpSubscriptions(balanceOn(['ppsc_a']), [withPricings])[0].enabledPricingIds,
        ).toEqual(['pric_1']);
    });

    it('follows the order the subscriptions were given, so the first is the first listed', () => {
        const ids = getTopUpSubscriptions(balanceOn(['ppsc_a', 'ppsc_b']), [
            subscription('ppsu_2', 'Second', ['ppsc_b']),
            subscription('ppsu_1', 'First', ['ppsc_a']),
        ]).map(({ id }) => id);

        expect(ids).toEqual(['ppsu_2', 'ppsu_1']);
    });

    it('falls back to the reference, then the plan, for a subscription with no name', () => {
        const withReference = {
            id: 'ppsu_1',
            reference: 'credits',
            pricing_plan_schedule_infos: [{ id: 'ppsc_a' }],
        } as unknown as PricingPlanSubscriptionExpanded;
        const bare = {
            id: 'ppsu_1',
            pricing_plan_schedule_infos: [{ id: 'ppsc_a' }],
        } as unknown as PricingPlanSubscriptionExpanded;

        expect(getTopUpSubscriptions(balanceOn(['ppsc_a']), [withReference])[0].name).toBe(
            'credits',
        );
        const onPlan = {
            id: 'ppsu_1',
            pricing_plan_schedule_infos: [
                {
                    id: 'ppsc_a',
                    start_at: '2026-01-01T00:00:00Z',
                    pricing_plan_schedule: { type: 'DEFAULT' },
                    pricing_plan_version: { pricing_plan: { name: 'Pro plan' } },
                },
            ],
        } as unknown as PricingPlanSubscriptionExpanded;

        expect(getTopUpSubscriptions(balanceOn(['ppsc_a']), [onPlan])[0].name).toBe('Pro plan');
        expect(getTopUpSubscriptions(balanceOn(['ppsc_a']), [bare])[0].name).toBeUndefined();
    });

    it('comes back empty without a wallet or without subscriptions', () => {
        expect(
            getTopUpSubscriptions(undefined, [subscription('ppsu_1', 'Pro', ['ppsc_a'])]),
        ).toEqual([]);
        expect(getTopUpSubscriptions(balanceOn(['ppsc_a']), [])).toEqual([]);
    });
});

describe('getAutoTopUpDenomination', () => {
    const flexibleItem = (currency: string) =>
        ({ pricingItemId: 'prii_1', flexiblePricing: { currency, bounds: {} } }) as never;

    const fixedItem = (currency: string) =>
        ({
            pricingItemId: 'prii_2',
            fixedPricing: {
                amount: { quantity: '10.00', currency },
                value: { amount: { quantity: '10.00', currency } },
            },
        }) as never;

    const grantingItem = (creditTypeId = 'ctyp_1', unitName?: string) =>
        ({
            pricingItemId: 'prii_3',
            fixedPricing: {
                amount: { quantity: '10.00', currency: 'EUR' },
                value: {
                    credits: {
                        quantity: '100',
                        credit_type_id: creditTypeId,
                        ...(unitName && { credit_type: { unit_name: { plural: unitName } } }),
                    },
                },
            },
        }) as never;

    it('takes the currency of the choose-your-amount top-up', () => {
        expect(getAutoTopUpDenomination([flexibleItem('USD')])).toEqual({ currency: 'USD' });
    });

    it('falls back to what a fixed top-up costs', () => {
        expect(getAutoTopUpDenomination([fixedItem('GBP')])).toEqual({ currency: 'GBP' });
    });

    it('follows the first top-up on offer, since a wallet is topped up in one thing', () => {
        expect(getAutoTopUpDenomination([fixedItem('GBP'), flexibleItem('USD')])).toEqual({
            currency: 'GBP',
        });
    });

    it('asks in credits for a wallet that grants credits outright', () => {
        expect(getAutoTopUpDenomination([grantingItem()])).toEqual({ creditTypeId: 'ctyp_1' });
    });

    it('asks in credits for a wallet that converts what is paid into credits', () => {
        const converting = {
            pricingItemId: 'prii_4',
            flexiblePricing: {
                currency: 'EUR',
                creditsConfiguration: { conversionRate: '10' },
                bounds: { minimum: { credits: { quantity: '10', credit_type_id: 'ctyp_2' } } },
            },
        } as never;

        expect(getAutoTopUpDenomination([converting])).toEqual({ creditTypeId: 'ctyp_2' });
    });

    it('offers nothing for a credit wallet whose credit type is missing', () => {
        const anonymous = {
            pricingItemId: 'prii_5',
            fixedPricing: {
                amount: { quantity: '10.00', currency: 'EUR' },
                value: { credits: { quantity: '100' } },
            },
        } as never;

        expect(getAutoTopUpDenomination([anonymous])).toBeUndefined();
    });

    it('offers nothing when the wallet cannot be topped up at all', () => {
        expect(getAutoTopUpDenomination([])).toBeUndefined();
        expect(getAutoTopUpDenomination()).toBeUndefined();
    });
});

describe('getAutoTopUpCreditUnitName', () => {
    it('names the credits in the plural, for labelling a threshold in them', () => {
        const granting = {
            pricingItemId: 'prii_1',
            fixedPricing: {
                amount: { quantity: '10.00', currency: 'EUR' },
                value: {
                    credits: {
                        quantity: '100',
                        credit_type_id: 'ctyp_1',
                        credit_type: { unit_name: { singular: 'coin', plural: 'coins' } },
                    },
                },
            },
        } as never;

        expect(getAutoTopUpCreditUnitName([granting])).toBe('coins');
    });

    it('has nothing to offer for a wallet counted in money', () => {
        const fixed = {
            pricingItemId: 'prii_2',
            fixedPricing: {
                amount: { quantity: '10.00', currency: 'EUR' },
                value: { amount: { quantity: '10.00', currency: 'EUR' } },
            },
        } as never;

        expect(getAutoTopUpCreditUnitName([fixed])).toBeUndefined();
        expect(getAutoTopUpCreditUnitName()).toBeUndefined();
    });
});

describe('getAutoTopUpConversionRate', () => {
    it('takes the rate from the top-up a rule can charge', () => {
        const flexible = {
            pricingItemId: 'prii_1',
            flexiblePricing: {
                currency: 'EUR',
                creditsConfiguration: { conversionRate: '10', unitNamePlural: 'coins' },
            },
        } as never;

        expect(getAutoTopUpConversionRate([flexible])).toBe('10');
    });

    it('has no rate for a wallet counted in money, where there is nothing to convert', () => {
        const flexible = {
            pricingItemId: 'prii_2',
            flexiblePricing: { currency: 'EUR' },
        } as never;

        expect(getAutoTopUpConversionRate([flexible])).toBeUndefined();
        expect(getAutoTopUpConversionRate()).toBeUndefined();
    });

    it('looks past a fixed pack, which grants its credits outright rather than converting', () => {
        const fixed = {
            pricingItemId: 'prii_3',
            fixedPricing: {
                amount: { quantity: '10.00', currency: 'EUR' },
                value: { credits: { quantity: '100', credit_type_id: 'ctyp_1' } },
            },
        } as never;
        const flexible = {
            pricingItemId: 'prii_4',
            flexiblePricing: { currency: 'EUR', creditsConfiguration: { conversionRate: '10' } },
        } as never;

        expect(getAutoTopUpConversionRate([fixed, flexible])).toBe('10');
    });
});

describe('getAutoTopUpBounds', () => {
    it('takes what the top-up may be charged for from its flexible pricing', () => {
        const flexible = {
            pricingItemId: 'prii_1',
            flexiblePricing: {
                currency: 'EUR',
                config: {
                    minimum_amount: { quantity: '5.00', currency: 'EUR' },
                    maximum_amount: { quantity: '500.00', currency: 'EUR' },
                },
            },
        } as never;

        expect(getAutoTopUpBounds([flexible])).toEqual({
            minimum: { quantity: '5.00', currency: 'EUR' },
            maximum: { quantity: '500.00', currency: 'EUR' },
        });
    });

    it('keeps the end the pricing configures and leaves the other open', () => {
        const flexible = {
            pricingItemId: 'prii_2',
            flexiblePricing: {
                currency: 'EUR',
                config: { minimum_amount: { quantity: '5.00', currency: 'EUR' } },
            },
        } as never;

        expect(getAutoTopUpBounds([flexible])).toEqual({
            minimum: { quantity: '5.00', currency: 'EUR' },
        });
    });

    it('has nothing to state for a pricing that bounds neither end', () => {
        const flexible = {
            pricingItemId: 'prii_3',
            flexiblePricing: { currency: 'EUR', config: {} },
        } as never;

        expect(getAutoTopUpBounds([flexible])).toEqual({});
        expect(getAutoTopUpBounds()).toEqual({});
    });

    it('looks past a fixed pack, which is sold at one price rather than within a range', () => {
        const fixed = {
            pricingItemId: 'prii_4',
            fixedPricing: {
                amount: { quantity: '10.00', currency: 'EUR' },
                value: { amount: { quantity: '10.00', currency: 'EUR' } },
            },
        } as never;
        const flexible = {
            pricingItemId: 'prii_5',
            flexiblePricing: {
                currency: 'EUR',
                config: { maximum_amount: { quantity: '500.00', currency: 'EUR' } },
            },
        } as never;

        expect(getAutoTopUpBounds([fixed, flexible])).toEqual({
            maximum: { quantity: '500.00', currency: 'EUR' },
        });
    });
});

describe('isTopUpRefusal', () => {
    const NOT_ACTIVE_MESSAGE =
        'Pricing item prii_1 tops up wallet wall_1, which is INACTIVE, not ACTIVE: activate the wallet first';

    it.each(['pricing_items.0.pricing_item_id', 'pricing_items.12.pricing_item_id'])(
        'recognises a 400 on the pricing item id at %s',
        (field) => {
            expect(
                isTopUpRefusal(
                    new ApiError({ statusCode: 400, field, message: NOT_ACTIVE_MESSAGE }),
                ),
            ).toBe(true);
        },
    );

    it('recognises the refusal by its field whatever the message says', () => {
        expect(
            isTopUpRefusal(
                new ApiError({
                    statusCode: 400,
                    field: 'pricing_items.0.pricing_item_id',
                    message: 'Something else entirely',
                }),
            ),
        ).toBe(true);
    });

    it.each([
        [
            'a 400 on the entered amount',
            { statusCode: 400, field: 'pricing_items.0.flexible_amount' },
        ],
        ['a 400 on the pricing items as a whole', { statusCode: 400, field: 'pricing_items' }],
        [
            'a 400 on a field below the pricing item id',
            { statusCode: 400, field: 'pricing_items.0.pricing_item_id.value' },
        ],
        ['a 400 on the payment method', { statusCode: 400, field: 'payment_method_id' }],
        ['a 400 without a field', { statusCode: 400 }],
        [
            'a 409 on the pricing item id',
            { statusCode: 409, field: 'pricing_items.0.pricing_item_id' },
        ],
        [
            'a 422 on the pricing item id',
            { statusCode: 422, field: 'pricing_items.0.pricing_item_id' },
        ],
        [
            'a 500 on the pricing item id',
            { statusCode: 500, field: 'pricing_items.0.pricing_item_id' },
        ],
    ])('does not take %s for the refusal', (_, error) => {
        expect(isTopUpRefusal(new ApiError({ ...error, message: NOT_ACTIVE_MESSAGE }))).toBe(false);
    });

    it('does not take an error that is not from the API for the refusal', () => {
        expect(isTopUpRefusal(new Error(NOT_ACTIVE_MESSAGE))).toBe(false);
        expect(isTopUpRefusal({ statusCode: 400, field: 'pricing_items.0.pricing_item_id' })).toBe(
            false,
        );
    });
});
