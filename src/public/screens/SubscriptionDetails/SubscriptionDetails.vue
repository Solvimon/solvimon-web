<script setup lang="ts">
import { computed, defineAsyncComponent, ref, toRef } from 'vue';
import { Button, Typography, useIntl, ErrorNotification } from '@solvimon/solvimon-ui';
import type {
    SubscriptionDetailsEmits,
    SubscriptionDetailsProps,
} from './SubscriptionDetails.types';
import { ContentWithAsideLayout } from '@/layouts';
import { useActionDispatchProvider } from '@/components/providers';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import { useSubscriptionActions } from '@/composables/useSubscriptionActions';
import { getSubscriptionName } from '@/utils/subscription';
import { getActiveDefaultScheduleInfo } from '@/utils/pricingPlanSchedule';
import CustomerWalletBalances from '@/public/components/CustomerWalletBalances/CustomerWalletBalances.vue';
import CustomerPaymentMethods from '@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.vue';
import EmptyStatePlaceholder from '@/components/checkout/EmptyStatePlaceholder.vue';
import Skeleton from '@/components/shared/Skeleton.vue';
import EnabledPricingsList from '@/components/subscriptions/EnabledPricingsList/EnabledPricingsList.vue';
import OnDemandItemsCard from '@/components/subscriptions/OnDemandItemsCard/OnDemandItemsCard.vue';
import { usePortalScope } from '@/composables/usePortalScope';
import { CHARGE_ON_DEMAND_SCOPE_CHECK } from '@/scopes/portalScopeChecks';
import SubscriptionCancellationModal from '@/components/subscriptions/SubscriptionCancellationModal/SubscriptionCancellationModal.vue';
import SubscriptionCancellationSuccess from '@/components/subscriptions/SubscriptionCancellationSuccess/SubscriptionCancellationSuccess.vue';

/**
 * Loaded on demand: the schedules are the heaviest thing this screen renders, and they sit behind
 * the subscription having arrived, so they cannot be part of the first paint however eagerly they
 * are imported. Fetching the chunk when there is finally something to draw keeps it out of the
 * bundle a host pays for to show the skeleton.
 */
const SubscriptionSchedules = defineAsyncComponent(
    () => import('@/public/components/SubscriptionSchedules/SubscriptionSchedules.vue'),
);

/** Only self-billing subscriptions show it, so the rest never download it. */
const CustomerPaymentAcceptors = defineAsyncComponent(
    () => import('@/public/components/CustomerPaymentAcceptors/CustomerPaymentAcceptors.vue'),
);

const ChargeOnDemandModal = defineAsyncComponent(
    () => import('@/components/subscriptions/ChargeOnDemandModal/ChargeOnDemandModal.vue'),
);

const props = withDefaults(defineProps<SubscriptionDetailsProps>(), {
    paymentAcceptors: undefined,
    walletBalances: () => [],
    onDemandItems: () => [],
});
const emit = defineEmits<SubscriptionDetailsEmits>();
const { dispatch } = useHostEvent();
const { dispatchAction, canRequestAction } = useActionDispatchProvider();

const { isGranted } = usePortalScope();
const canOrderOnDemand = isGranted(CHARGE_ON_DEMAND_SCOPE_CHECK);
const mayViewPaymentAcceptors = isGranted({ action: 'payment_acceptor.view_list' });

const { $t } = useIntl();

const {
    isCancellable,
    isRenewable,
    pendingVariant,
    confirmedVariant,
    confirm: confirmCancellation,
    cancel: handleCancel,
    renew: handleRenew,
    dismiss: handleDismissCancellation,
    manage: handleUpgrade,
} = useSubscriptionActions({ subscription: toRef(props, 'subscription') });

/**
 * The change landed, so the subscription on screen is stale — the host refetches it, which is what
 * flips the header between Cancel and Renew.
 */
const handleCancellationConfirmed = () => {
    confirmCancellation();
    emit('subscription-changed');
};

/**
 * The upgrades on offer are the ones enabled on the schedule the subscription is billed on now — not
 * one that is only scheduled to start.
 */
const currentScheduleInfo = computed(() =>
    getActiveDefaultScheduleInfo(props.subscription?.pricing_plan_schedule_infos ?? []),
);

const subscriptionPaymentMethod = computed(() =>
    (props.paymentMethods ?? []).find(({ id }) => id === props.subscription?.payment_method_id),
);

/** A subscription that names no method is missing nothing; one whose method is missing is. */
const hasMissingPaymentMethod = computed(
    () =>
        Boolean(props.hasPaymentMethodsError) &&
        Boolean(props.subscription?.payment_method_id) &&
        !subscriptionPaymentMethod.value,
);

/**
 * The one subscription this screen is about, so a wallet shared with others offers only the
 * top-ups billed on it.
 */
const topUpSubscriptions = computed(() => (props.subscription ? [props.subscription] : []));

const isOnDemandOrderOpen = ref(false);
const hasOpenedOnDemandOrder = ref(false);

const openOnDemandOrder = () => {
    hasOpenedOnDemandOrder.value = true;
    isOnDemandOrderOpen.value = true;
};

/** Falls back to the generic screen title while the subscription is loading or has no name. */
const title = computed<string>(() =>
    getSubscriptionName({
        subscription: props.subscription,
        fallback: $t({
            defaultMessage: 'Subscription details',
            id: 'subscription_details.title',
            description: 'Title for the subscription details page',
        }),
    }),
);
</script>

<template>
    <ContentWithAsideLayout class="sv-subscription-details sv-root sv-screen">
        <template #header>
            <div
                class="sv-subscription-details__header flex flex-col gap-2 md:flex-row md:items-center"
            >
                <Typography variant="heading-2" tag="h1" class="sv-subscription-details__title grow"
                    >{{ title }}
                </Typography>

                <Button
                    v-if="isRenewable"
                    intent="secondary"
                    class="sv-action sv-action--secondary sv-subscription-details__renew w-full md:w-auto"
                    type="button"
                    @click="handleRenew"
                >
                    {{
                        $t({
                            defaultMessage: 'Renew subscription',
                            id: 'subscription_details.renew_button.label',
                            description:
                                'Label for the renew subscription button on the subscription details page',
                        })
                    }}
                </Button>

                <Button
                    v-if="isCancellable"
                    intent="secondary"
                    class="sv-action sv-action--secondary sv-subscription-details__cancel w-full md:w-auto"
                    type="button"
                    @click="handleCancel"
                >
                    {{
                        $t({
                            defaultMessage: 'Cancel subscription',
                            id: 'subscription_details.cancel_button.label',
                            description:
                                'Label for the cancel subscription button on the subscription details page',
                        })
                    }}
                </Button>
            </div>
        </template>

        <template #content>
            <SubscriptionCancellationSuccess
                v-if="confirmedVariant"
                class="sv-subscription-details__cancellation-success"
                :variant="confirmedVariant"
            />

            <ErrorNotification
                v-if="error"
                class="sv-subscription-details__error sv-error"
                :title="
                    $t({
                        defaultMessage: 'Unable to load this subscription. Please try again later.',
                        id: 'subscription_details.load_error',
                        description:
                            'Error message shown when the subscription cannot be loaded on the subscription details page',
                    })
                "
            />

            <Skeleton v-else-if="isLoading" variant="section" class="min-h-[220px]" />

            <template v-else-if="subscription">
                <SubscriptionSchedules
                    class="sv-subscription-details__schedules"
                    :schedules-data="schedulesData ?? []"
                />
            </template>

            <EmptyStatePlaceholder
                v-else
                class="sv-subscription-details__empty-state"
                icon="receipt_long"
            >
                <template #title>
                    {{
                        $t({
                            defaultMessage: 'Subscription not found',
                            id: 'subscription_details.empty_state.title',
                            description:
                                'Title shown when the requested subscription does not exist',
                        })
                    }}
                </template>
                <template #message>
                    {{
                        $t({
                            defaultMessage: 'This subscription is no longer available.',
                            id: 'subscription_details.empty_state.message',
                            description:
                                'Message shown when the requested subscription does not exist',
                        })
                    }}
                </template>
            </EmptyStatePlaceholder>
        </template>

        <template #aside>
            <CustomerWalletBalances
                class="sv-subscription-details__wallet-balances"
                :has-error="Boolean(hasWalletBalancesError)"
                :is-loading="isLoading"
                :wallet-balances="walletBalances"
                show-top-up-button
                :customer="customer"
                :payment-methods="paymentMethods"
                :subscriptions="topUpSubscriptions"
                @top-up-charged="$emit('top-up-charged')"
                @auto-top-up-saved="$emit('auto-top-up-saved')"
                @auto-top-up-cancelled="$emit('auto-top-up-cancelled')"
                @payment-method-stored="$emit('payment-method-stored')"
            />

            <OnDemandItemsCard
                v-if="!isLoading && onDemandItems.length > 0"
                :items="onDemandItems"
                :show-order-button="canOrderOnDemand"
                class="sv-subscription-details__on-demand-items"
                @order="openOnDemandOrder"
            />

            <EnabledPricingsList
                v-if="currentScheduleInfo"
                class="sv-subscription-details__upgrades"
                :pricing-plan-schedule="currentScheduleInfo"
                :show-upgrade-button="canRequestAction('manage-subscription')"
                @upgrade="(entry) => handleUpgrade(entry.pricingId)"
            />

            <CustomerPaymentMethods
                v-if="subscriptionPaymentMethod || hasMissingPaymentMethod"
                class="sv-subscription-details__payment-method"
                :is-loading="isLoading"
                :payment-methods="subscriptionPaymentMethod ? [subscriptionPaymentMethod] : []"
                :has-error="hasMissingPaymentMethod"
                :configuration="{ showViewAllButton: false, showAddButton: false }"
            />

            <CustomerPaymentAcceptors
                v-if="
                    mayViewPaymentAcceptors &&
                    subscription?.variant === 'SELF_BILLING' &&
                    paymentAcceptors !== false
                "
                class="sv-subscription-details__payment-acceptors"
                :is-loading="isLoading"
                :subscription="subscription"
                :max-items="paymentAcceptors?.maxItems"
                :management="
                    customer?.roles?.includes('SELF_BILLING')
                        ? paymentAcceptors?.management
                        : 'read-only'
                "
            />

            <ChargeOnDemandModal
                v-if="hasOpenedOnDemandOrder && subscription && onDemandScheduleId"
                :show-modal="isOnDemandOrderOpen"
                :subscription="subscription"
                :schedule-id="onDemandScheduleId"
                :items="onDemandItems"
                :customer="customer"
                :payment-methods="paymentMethods"
                :show-view-invoice-button="
                    showViewInvoiceButton && canRequestAction('view-invoice')
                "
                @close="isOnDemandOrderOpen = false"
                @payment-method-stored="$emit('payment-method-stored')"
                @invoice-created="
                    (invoice) =>
                        dispatch('solvimon-invoice-created', {
                            invoiceId: invoice.id,
                            paymentStatus: invoice.payment_status,
                        })
                "
                @view-invoice="
                    (invoiceId) => dispatchAction({ action: 'view-invoice', data: { invoiceId } })
                "
            />

            <SubscriptionCancellationModal
                :show-modal="Boolean(pendingVariant)"
                :variant="pendingVariant"
                :subscription="subscription"
                :customer="customer"
                :payment-method="subscriptionPaymentMethod"
                :avatar="avatar"
                @confirmed="handleCancellationConfirmed"
                @close="handleDismissCancellation"
            />
        </template>
    </ContentWithAsideLayout>
</template>
