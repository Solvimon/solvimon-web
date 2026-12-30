<script setup lang="ts">
import type { SubscriptionsListEmits, SubscriptionsListProps } from './SubscriptionsList.types';
import SubscriptionsList from '@/components/subscriptions/SubscriptionsList/SubscriptionsList.vue';
import Skeleton from '@/components/shared/Skeleton.vue';
import { useActionDispatchProvider } from '@/components/providers';

defineProps<SubscriptionsListProps>();
defineEmits<SubscriptionsListEmits>();

const { dispatchAction, canRequestAction } = useActionDispatchProvider();
</script>

<template>
    <Skeleton
        v-if="isLoading"
        variant="section"
        class="sv-subscriptions-list sv-root sv-component sv-loading min-h-[100px]"
        data-testid="subscriptions-list-skeleton"
    />
    <SubscriptionsList
        v-else-if="customer"
        class="sv-subscriptions-list sv-root sv-component"
        :customer="customer"
        :subscriptions="subscriptions"
        :payment-methods="paymentMethods"
        :has-error="hasError"
        :has-more-items="hasMoreItems"
        :is-loading-more="isLoadingMore"
        :show-view-all-button="
            (configuration?.showViewAllButton ?? true) && canRequestAction('view-all-subscriptions')
        "
        :show-view-details-button="
            (configuration?.showViewDetailsButton ?? false) &&
            canRequestAction('view-subscription-details')
        "
        :show-manage-button="
            (configuration?.showManageButton ?? true) && canRequestAction('manage-subscription')
        "
        @view-subscription-details="
            dispatchAction({
                action: 'view-subscription-details',
                data: { subscriptionId: $event.subscriptionId },
            })
        "
        @view-all-subscriptions="dispatchAction({ action: 'view-all-subscriptions' })"
        @load-more="$emit('load-more')"
    />
</template>
