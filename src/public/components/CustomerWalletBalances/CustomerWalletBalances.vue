<script setup lang="ts">
import { ErrorNotification, useIntl, WalletBalances } from '@solvimon/solvimon-ui';
import type { ChargeOnDemandPricingItem, WalletAutoTopUpConfig } from '@solvimon/solvimon-types';
import { computed, ref } from 'vue';
import type {
    CustomerWalletBalancesEmits,
    CustomerWalletBalancesProps,
} from './CustomerWalletBalances.types';
import {
    getWalletBalanceForTopUpItem,
    getWalletBalancesForSubscriptions,
} from './CustomerWalletBalances.lib';
import Skeleton from '@/components/shared/Skeleton.vue';
import TopUpModal from '@/components/wallets/TopUpModal/TopUpModal.vue';
import AutoTopUpModal from '@/components/wallets/AutoTopUpModal/AutoTopUpModal.vue';
import AutoTopUpCancellationModal from '@/components/wallets/AutoTopUpCancellationModal/AutoTopUpCancellationModal.vue';
import { usePortalScope } from '@/composables/usePortalScope';
import {
    CHARGE_ON_DEMAND_SCOPE_CHECK,
    CREATE_AUTO_TOP_UP_SCOPE_CHECK,
} from '@/scopes/portalScopeChecks';
import { isPayablePaymentMethod } from '@/utils/paymentMethods';

defineOptions({ inheritAttrs: false });

const props = defineProps<CustomerWalletBalancesProps>();
const emit = defineEmits<CustomerWalletBalancesEmits>();

const { $t } = useIntl();
const { isGranted } = usePortalScope();

const canTopUp = computed(() => props.showTopUpButton && isGranted(CHARGE_ON_DEMAND_SCOPE_CHECK));

const canEnableAutoTopUp = computed(
    () => props.showTopUpButton && isGranted(CREATE_AUTO_TOP_UP_SCOPE_CHECK),
);

const canDisableAutoTopUp = computed(
    () => props.showTopUpButton && isGranted({ action: 'auto_top_up_config.deactivate' }),
);

/** An active auto top-up charges the customer, so it is shown even when they can not change it. */
const canViewAutoTopUp = computed(
    () =>
        canEnableAutoTopUp.value ||
        canDisableAutoTopUp.value ||
        (props.showTopUpButton && isGranted({ action: 'auto_top_up_config.view_list' })),
);

const shownWalletBalances = computed(() =>
    getWalletBalancesForSubscriptions(props.walletBalances, props.subscriptions),
);

const payablePaymentMethods = computed(() =>
    props.paymentMethods?.filter((paymentMethod) => isPayablePaymentMethod(paymentMethod)),
);

const selectedTopUpItem = ref<ChargeOnDemandPricingItem | undefined>();

const selectedBalanceItem = computed(() =>
    getWalletBalanceForTopUpItem(shownWalletBalances.value, selectedTopUpItem.value),
);

const showTopUpModal = computed(() => !!selectedBalanceItem.value);

const selectedAutoTopUpItem = ref<ChargeOnDemandPricingItem | undefined>();

const showAutoTopUpModal = computed(() => !!selectedAutoTopUpItem.value);

const autoTopUpWallet = computed(() =>
    getWalletBalanceForTopUpItem(shownWalletBalances.value, selectedAutoTopUpItem.value),
);

const cancellingAutoTopUpConfig = ref<WalletAutoTopUpConfig | undefined>();

const showAutoTopUpCancellation = computed(() => !!cancellingAutoTopUpConfig.value);
</script>

<template>
    <Skeleton
        v-if="isLoading"
        variant="section"
        v-bind="$attrs"
        class="sv-wallet-balances sv-root sv-component sv-loading min-h-48"
        data-testid="customer-wallet-balances-skeleton"
    />
    <ErrorNotification
        v-else-if="hasError"
        v-bind="$attrs"
        class="sv-wallet-balances sv-root sv-component sv-error"
        :title="
            $t({
                defaultMessage: 'Could not load wallet balances',
                description: 'Error shown when wallet balances fail to load',
                id: 'wallet_balance.load_failed',
            })
        "
    />
    <WalletBalances
        v-else-if="walletBalances.length > 0"
        v-bind="$attrs"
        class="sv-wallet-balances sv-root sv-component"
        :customer-wallet-balances="shownWalletBalances"
        :show-auto-top-up="canViewAutoTopUp"
        :show-enable-auto-top-up="canEnableAutoTopUp"
        :show-disable-auto-top-up="canDisableAutoTopUp"
        :show-manual-top-up="canTopUp"
        :title="
            $t(
                {
                    defaultMessage: '{count, plural, one {Wallet} other {Wallets}}',
                    description: 'Title for the wallets block on the customer overview page',
                    id: 'customer_overview.wallet_balances_block.title',
                },
                { count: String(walletBalances.length) },
            )
        "
        @top-up="selectedTopUpItem = $event"
        @auto-top-up="selectedAutoTopUpItem = $event"
        @cancel-auto-top-up="cancellingAutoTopUpConfig = $event"
    />

    <TopUpModal
        v-if="canTopUp"
        :show-modal="showTopUpModal"
        :selected-balance-item="selectedBalanceItem"
        :payment-methods="payablePaymentMethods"
        :customer="customer"
        :subscriptions="subscriptions"
        @close="selectedTopUpItem = undefined"
        @confirm="emit('top-up-charged')"
        @auto-top-up-saved="emit('auto-top-up-saved')"
        @payment-success="emit('payment-method-stored')"
        @payment-failed="(error) => emit('payment-failed', error)"
    />

    <AutoTopUpModal
        v-if="canEnableAutoTopUp"
        :show-modal="showAutoTopUpModal"
        :wallet-balance-item="autoTopUpWallet"
        :top-up-item="selectedAutoTopUpItem"
        :payment-methods="payablePaymentMethods"
        :customer="customer"
        :subscriptions="subscriptions"
        @close="selectedAutoTopUpItem = undefined"
        @saved="emit('auto-top-up-saved')"
        @payment-success="emit('payment-method-stored')"
        @payment-failed="(error) => emit('payment-failed', error)"
    />

    <AutoTopUpCancellationModal
        v-if="canDisableAutoTopUp"
        :show-modal="showAutoTopUpCancellation"
        :config="cancellingAutoTopUpConfig"
        @close="cancellingAutoTopUpConfig = undefined"
        @confirmed="emit('auto-top-up-cancelled')"
    />
</template>
