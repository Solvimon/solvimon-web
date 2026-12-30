<script setup lang="ts">
import { computed } from 'vue';
import type { CustomerPaymentMethodsProps } from './CustomerPaymentMethods.types';
import CustomerPaymentMethodsBlock from '@/components/customer/CustomerPaymentMethodsBlock/CustomerPaymentMethodsBlock.vue';
import Skeleton from '@/components/shared/Skeleton.vue';
import PaymentMethodsLoadFailedNotice from '@/components/payments/PaymentMethodsLoadFailedNotice.vue';
import { useActionDispatchProvider } from '@/components/providers';
import { resolveConfiguration } from '@/utils/configuration';

/** Only the options this component reads — the item limit is resolved where the methods are fetched. */
const DEFAULT_CONFIGURATION = {
    showViewAllButton: true,
    showAddButton: true,
};

const props = defineProps<
    CustomerPaymentMethodsProps & {
        /** Shows every method in place, as the customer overview does; without it the host is asked. */
        onViewAll?: () => void;
        /** Adds a method in place, as the customer overview does; without it the host is asked. */
        onAdd?: () => void;
        /** Set by a host that looked the options up, as the customer overview does. */
        hasNoPaymentMethodOptions?: boolean;
        /** Set by a host that shows fewer methods than the customer has, as the customer overview does. */
        hasMorePaymentMethods?: boolean;
        /**
         * The stored methods could not be read. An empty block would read as "you have none",
         * which is not what happened.
         */
        hasError?: boolean;
    }
>();

const configuration = computed(() =>
    resolveConfiguration(DEFAULT_CONFIGURATION, props.configuration),
);

const { dispatchAction, canRequestAction } = useActionDispatchProvider();
</script>

<template>
    <Skeleton
        v-if="isLoading"
        variant="section"
        class="sv-payment-methods sv-root sv-component sv-loading h-72"
        data-testid="customer-payment-methods-skeleton"
    />
    <!-- Only with nothing to show: a reload that fails leaves the methods already read in place. -->
    <PaymentMethodsLoadFailedNotice
        v-else-if="hasError && !paymentMethods.length"
        class="sv-payment-methods sv-root sv-component"
    />
    <CustomerPaymentMethodsBlock
        v-else
        class="sv-payment-methods sv-root sv-component"
        :payment-methods="paymentMethods"
        :show-view-all-button="
            configuration.showViewAllButton && canRequestAction('view-all-payment-methods')
        "
        :is-managed="!!onViewAll"
        :show-add-button="configuration.showAddButton && canRequestAction('add-payment-method')"
        :has-no-payment-method-options="hasNoPaymentMethodOptions"
        :has-more-payment-methods="hasMorePaymentMethods"
        @view-all-payment-methods="
            onViewAll ? onViewAll() : dispatchAction({ action: 'view-all-payment-methods' })
        "
        @add-payment-method="onAdd ? onAdd() : dispatchAction({ action: 'add-payment-method' })"
    />
</template>
