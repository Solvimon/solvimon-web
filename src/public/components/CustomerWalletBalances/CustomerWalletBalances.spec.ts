import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import type { Plugin } from 'vue';
import type { CustomerWalletBalanceItem } from '@solvimon/solvimon-types';
import CustomerWalletBalances from './CustomerWalletBalances.vue';
import { createPortalScopePlugin } from '@/test-utils/portalScopePlugin';

// Both modals build their own request services, which need providers this mount does not have. The
vi.mock('@/components/wallets/TopUpModal/TopUpModal.vue', () => ({
    default: defineComponent({
        name: 'TopUpModalStub',
        props: { showModal: Boolean, selectedBalanceItem: Object, paymentMethods: Array },
        emits: ['close', 'confirm', 'auto-top-up-saved', 'payment-success'],
        setup: (props) => () =>
            h('div', { class: 'top-up-modal', 'data-open': String(props.showModal) }),
    }),
}));

vi.mock('@/components/wallets/AutoTopUpModal/AutoTopUpModal.vue', () => ({
    default: defineComponent({
        name: 'AutoTopUpModalStub',
        props: {
            showModal: Boolean,
            walletBalanceItem: Object,
            topUpItem: Object,
            paymentMethods: Array,
        },
        emits: ['close', 'saved', 'payment-success'],
        setup: (props) => () =>
            h('div', { class: 'auto-top-up-modal', 'data-open': String(props.showModal) }),
    }),
}));

vi.mock('@/components/wallets/AutoTopUpCancellationModal/AutoTopUpCancellationModal.vue', () => ({
    default: defineComponent({
        name: 'AutoTopUpCancellationModalStub',
        props: { showModal: Boolean, config: Object },
        emits: ['close', 'confirmed'],
        setup: (props) => () =>
            h('div', { class: 'auto-top-up-cancellation', 'data-open': String(props.showModal) }),
    }),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        WalletBalances: defineComponent({
            name: 'WalletBalancesStub',
            props: {
                customerWalletBalances: { type: Array, required: true },
                title: String,
                showAutoTopUp: Boolean,
                showEnableAutoTopUp: Boolean,
                showDisableAutoTopUp: Boolean,
                showManualTopUp: Boolean,
            },
            emits: ['top-up', 'auto-top-up', 'cancel-auto-top-up'],
            setup: (props) => () =>
                h('div', { class: 'wallet-balances' }, String(props.customerWalletBalances.length)),
        }),
    });
});

const flexibleTopUp = { pricing_item_id: 'prii_flexible', pricing_plan_schedule_id: 'ppsc_1' };

const walletBalance = {
    wallet_id: 'wall_1',
    wallet_balance: { open_balance: { amount: { quantity: '25.00', currency: 'EUR' } } },
    charge_on_demand_pricing_items: [flexibleTopUp],
} as unknown as CustomerWalletBalanceItem;

const otherWallet = {
    wallet_id: 'wall_2',
    wallet_balance: { open_balance: { amount: { quantity: '10.00', currency: 'EUR' } } },
    charge_on_demand_pricing_items: [
        { pricing_item_id: 'prii_other', pricing_plan_schedule_id: 'ppsc_2' },
    ],
} as unknown as CustomerWalletBalanceItem;

const mountBlock = (props: Record<string, unknown> = {}, plugins: Plugin[] = []) =>
    mount(CustomerWalletBalances, {
        global: { plugins },
        props: {
            hasError: false,
            isLoading: false,
            walletBalances: [walletBalance],
            showTopUpButton: true,
            ...props,
        },
    });

const rows = (wrapper: ReturnType<typeof mountBlock>) =>
    wrapper.findComponent({ name: 'WalletBalancesStub' });

const topUpModal = (wrapper: ReturnType<typeof mountBlock>) =>
    wrapper.findComponent({ name: 'TopUpModalStub' });

const autoTopUpModal = (wrapper: ReturnType<typeof mountBlock>) =>
    wrapper.findComponent({ name: 'AutoTopUpModalStub' });

const cancellationModal = (wrapper: ReturnType<typeof mountBlock>) =>
    wrapper.findComponent({ name: 'AutoTopUpCancellationModalStub' });

describe('CustomerWalletBalances', () => {
    it('renders the balances it is given', () => {
        expect(mountBlock().find('.wallet-balances').text()).toBe('1');
    });

    it('keeps both modals closed until a wallet asks for one', () => {
        const wrapper = mountBlock();

        expect(topUpModal(wrapper).attributes('data-open')).toBe('false');
        expect(autoTopUpModal(wrapper).attributes('data-open')).toBe('false');
    });

    it('offers neither modal a method that cannot pay', () => {
        const card = { id: 'pmet_valid', type: 'CARD', status: 'ACTIVE', card: { brand: 'VISA' } };
        const expired = {
            id: 'pmet_expired',
            type: 'CARD',
            status: 'ACTIVE',
            card: { brand: 'VISA', expiry_date: { expiry_month: 1, expiry_year: 2024 } },
        };
        const inactive = {
            id: 'pmet_inactive',
            type: 'CARD',
            status: 'INACTIVE',
            card: { brand: 'VISA' },
        };
        const wrapper = mountBlock({ paymentMethods: [card, expired, inactive] });

        expect(topUpModal(wrapper).props('paymentMethods')).toEqual([card]);
        expect(autoTopUpModal(wrapper).props('paymentMethods')).toEqual([card]);
    });

    describe('topping up', () => {
        it('opens the top-up modal on the wallet the chosen top-up belongs to', async () => {
            const wrapper = mountBlock({ walletBalances: [otherWallet, walletBalance] });

            rows(wrapper).vm.$emit('top-up', flexibleTopUp);
            await nextTick();

            expect(topUpModal(wrapper).attributes('data-open')).toBe('true');
            expect(topUpModal(wrapper).props('selectedBalanceItem')).toMatchObject({
                wallet_id: 'wall_1',
            });
        });

        it('closes again when the modal is dismissed', async () => {
            const wrapper = mountBlock();

            rows(wrapper).vm.$emit('top-up', flexibleTopUp);
            await nextTick();
            topUpModal(wrapper).vm.$emit('close');
            await nextTick();

            expect(topUpModal(wrapper).attributes('data-open')).toBe('false');
        });

        it('reports a charged top-up so the balance can be reloaded', () => {
            const wrapper = mountBlock();

            topUpModal(wrapper).vm.$emit('confirm');

            expect(wrapper.emitted('top-up-charged')).toHaveLength(1);
        });

        it('reports a rule saved alongside the top-up so the wallet can be reloaded', () => {
            const wrapper = mountBlock();

            topUpModal(wrapper).vm.$emit('auto-top-up-saved');

            expect(wrapper.emitted('auto-top-up-saved')).toHaveLength(1);
        });
    });

    describe('automatic top-up', () => {
        it('stays on for the wallets the customer has while a wallet not bought yet is listed', () => {
            const newWallet = { ...walletBalance, wallet_id: '' };

            expect(
                rows(mountBlock({ walletBalances: [walletBalance, newWallet] })).props(
                    'showAutoTopUp',
                ),
            ).toBe(true);
        });

        it('opens the auto top-up modal for the top-up that asked', async () => {
            const wrapper = mountBlock();

            rows(wrapper).vm.$emit('auto-top-up', flexibleTopUp);
            await nextTick();

            expect(autoTopUpModal(wrapper).attributes('data-open')).toBe('true');
            expect(autoTopUpModal(wrapper).props('topUpItem')).toEqual(flexibleTopUp);
        });

        it('resolves the wallet the chosen top-up belongs to', async () => {
            const wrapper = mountBlock({ walletBalances: [otherWallet, walletBalance] });

            rows(wrapper).vm.$emit('auto-top-up', flexibleTopUp);
            await nextTick();

            expect(autoTopUpModal(wrapper).props('walletBalanceItem')).toMatchObject({
                wallet_id: 'wall_1',
            });
        });

        it('closes again when the modal is dismissed', async () => {
            const wrapper = mountBlock();

            rows(wrapper).vm.$emit('auto-top-up', flexibleTopUp);
            await nextTick();
            autoTopUpModal(wrapper).vm.$emit('close');
            await nextTick();

            expect(autoTopUpModal(wrapper).attributes('data-open')).toBe('false');
        });

        it('reports a saved rule so the wallet showing it can be reloaded', () => {
            const wrapper = mountBlock();

            autoTopUpModal(wrapper).vm.$emit('saved');

            expect(wrapper.emitted('auto-top-up-saved')).toHaveLength(1);
        });
    });

    describe('turning an automatic top-up off', () => {
        const activeRule = { id: 'atuc_1', status: 'ACTIVE' };

        it('asks before turning the rule off', async () => {
            const wrapper = mountBlock();

            rows(wrapper).vm.$emit('cancel-auto-top-up', activeRule);
            await nextTick();

            expect(cancellationModal(wrapper).attributes('data-open')).toBe('true');
            expect(cancellationModal(wrapper).props('config')).toEqual(activeRule);
        });

        it('keeps the question shut until a rule is picked', () => {
            expect(cancellationModal(mountBlock()).attributes('data-open')).toBe('false');
        });

        it('closes again when the question is dismissed', async () => {
            const wrapper = mountBlock();

            rows(wrapper).vm.$emit('cancel-auto-top-up', activeRule);
            await nextTick();
            cancellationModal(wrapper).vm.$emit('close');
            await nextTick();

            expect(cancellationModal(wrapper).attributes('data-open')).toBe('false');
        });

        it('reports the rule being off so the wallet showing it can be reloaded', () => {
            const wrapper = mountBlock();

            cancellationModal(wrapper).vm.$emit('confirmed');

            expect(wrapper.emitted('auto-top-up-cancelled')).toHaveLength(1);
        });
    });

    it('offers the top-up buttons where topping up is offered', () => {
        expect(rows(mountBlock()).props()).toMatchObject({
            showManualTopUp: true,
            showAutoTopUp: true,
        });
    });

    // Without the modals behind them, the buttons would do nothing.
    it('offers no top-up buttons where topping up is not offered', () => {
        expect(rows(mountBlock({ showTopUpButton: false })).props()).toMatchObject({
            showManualTopUp: false,
            showAutoTopUp: false,
        });
    });

    it('offers no manual top-up when the scope does not grant the charge', () => {
        const wrapper = mountBlock({}, [
            createPortalScopePlugin({ auto_top_up_config: { create: {}, deactivate: {} } }),
        ]);

        expect(rows(wrapper).props()).toMatchObject({
            showManualTopUp: false,
            showAutoTopUp: true,
        });
        expect(topUpModal(wrapper).exists()).toBe(false);
    });

    it.each([
        { granted: 'enabling', auto_top_up_config: { create: {} }, enable: true, disable: false },
        {
            granted: 'disabling',
            auto_top_up_config: { deactivate: {} },
            enable: false,
            disable: true,
        },
    ])(
        'offers only $granted an auto top-up when the scope grants just that',
        ({ auto_top_up_config, enable, disable }) => {
            const wrapper = mountBlock({}, [
                createPortalScopePlugin({
                    invoice: { charge_on_demand: {} },
                    payment_method: { view_list: {} },
                    auto_top_up_config,
                }),
            ]);

            expect(rows(wrapper).props()).toMatchObject({
                showManualTopUp: true,
                showAutoTopUp: true,
                showEnableAutoTopUp: enable,
                showDisableAutoTopUp: disable,
            });
            expect(autoTopUpModal(wrapper).exists()).toBe(enable);
            expect(cancellationModal(wrapper).exists()).toBe(disable);
        },
    );

    it('offers no top-up, manual or auto, without the stored methods to charge', () => {
        const wrapper = mountBlock({}, [
            createPortalScopePlugin({
                invoice: { charge_on_demand: {} },
                auto_top_up_config: { create: {}, view_list: {} },
            }),
        ]);

        expect(rows(wrapper).props()).toMatchObject({
            showManualTopUp: false,
            showEnableAutoTopUp: false,
        });
        expect(topUpModal(wrapper).exists()).toBe(false);
        expect(autoTopUpModal(wrapper).exists()).toBe(false);
    });

    it('only shows an auto top-up when the scope grants viewing but not changing one', () => {
        const wrapper = mountBlock({}, [
            createPortalScopePlugin({ auto_top_up_config: { view_list: {} } }),
        ]);

        expect(rows(wrapper).props()).toMatchObject({
            showAutoTopUp: true,
            showEnableAutoTopUp: false,
            showDisableAutoTopUp: false,
        });
        expect(autoTopUpModal(wrapper).exists()).toBe(false);
        expect(cancellationModal(wrapper).exists()).toBe(false);
    });

    it('leaves out auto top-ups when the scope grants neither viewing nor changing one', () => {
        const wrapper = mountBlock({}, [
            createPortalScopePlugin({ invoice: { charge_on_demand: {} } }),
        ]);

        expect(rows(wrapper).props('showAutoTopUp')).toBe(false);
    });

    it('offers only the top-ups billed on the subscriptions it is handed', () => {
        const wrapper = mountBlock({
            walletBalances: [walletBalance, otherWallet],
            subscriptions: [{ id: 'ppsu_1', pricing_plan_schedule_infos: [{ id: 'ppsc_1' }] }],
        });

        const offered = (
            rows(wrapper).props('customerWalletBalances') as CustomerWalletBalanceItem[]
        ).map(({ charge_on_demand_pricing_items }) => charge_on_demand_pricing_items);

        expect(offered).toEqual([[flexibleTopUp], []]);
    });

    // The rule belongs to the wallet, so it is shown whichever subscription it charges.
    it('keeps the active auto top-up of a wallet topped up on another subscription', () => {
        const wallet = { id: 'wall_2', auto_top_up_configs: [{ id: 'atuc_1', status: 'ACTIVE' }] };
        const wrapper = mountBlock({
            walletBalances: [{ ...otherWallet, wallet }],
            subscriptions: [{ id: 'ppsu_1', pricing_plan_schedule_infos: [{ id: 'ppsc_1' }] }],
        });

        expect(rows(wrapper).props('showAutoTopUp')).toBe(true);
        expect(rows(wrapper).props('customerWalletBalances')).toEqual([
            { ...otherWallet, wallet, charge_on_demand_pricing_items: [] },
        ]);
    });

    it('builds neither modal where topping up is not offered', () => {
        const wrapper = mountBlock({ showTopUpButton: false });

        expect(topUpModal(wrapper).exists()).toBe(false);
        expect(autoTopUpModal(wrapper).exists()).toBe(false);
        expect(cancellationModal(wrapper).exists()).toBe(false);
    });
});
