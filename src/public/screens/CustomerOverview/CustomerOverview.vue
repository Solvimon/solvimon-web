<script setup lang="ts">
import { ApiStatus } from '@solvimon/solvimon-types';
import { computed, defineAsyncComponent, ref } from 'vue';
import type { CustomerOverviewProps } from './CustomerOverview.types';
import { ContentWithAsideLayout } from '@/layouts';
import InvoicesList from '@/public/components/InvoicesList/InvoicesList.vue';
import { useInvoicesList } from '@/composables/useInvoicesList';
import { usePortal } from '@/components/providers/PortalProvider/composables/usePortal';
import { useSubscriptionsList } from '@/composables/useSubscriptionsList';
import { useCustomer } from '@/composables/useCustomer';
import SubscriptionsList from '@/public/components/SubscriptionsList/SubscriptionsList.vue';
import { DEFAULT_PAYMENT_METHOD_FIRST, usePaymentMethods } from '@/composables/usePaymentMethods';
import BillingInformation from '@/public/components/BillingInformation/BillingInformation.vue';
import { recoverable, useLoadInitialData } from '@/composables/useLoadInitialData';
import CustomerPaymentMethods from '@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.vue';
import { DEFAULT_MAX_ITEMS } from '@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.lib';
import { useCustomerWalletBalances } from '@/composables/useCustomerWalletBalances';
import CustomerWalletBalances from '@/public/components/CustomerWalletBalances/CustomerWalletBalances.vue';
import { useActiveScheduleWarning } from '@/composables/useActiveScheduleWarning';
import { useHasShippedSubscription } from '@/composables/useHasShippedSubscription';
import { useCustomerPaymentMethodOptions } from '@/composables/useCustomerPaymentMethodOptions';
import LoadFailedNotice from '@/components/shared/LoadFailedNotice.vue';
import type { PaymentMethodsModalStep } from '@/components/payments/PaymentMethodsModal/PaymentMethodsModal.types';
import { useAddPaymentMethodRedirectReturn } from '@/composables/useAddPaymentMethodRedirectReturn';
import { usePortalScope } from '@/composables/usePortalScope';
import { isPaymentAnswerStillComing } from '@/utils/paymentFailure';

/** Only customers with an order that ships see it, so the rest never download it. */
const CustomerShippingAddresses = defineAsyncComponent(
    () => import('@/public/components/CustomerShippingAddresses/CustomerShippingAddresses.vue'),
);

/** Only self-billing customers see it, so the rest never download it. */
const CustomerPaymentAcceptors = defineAsyncComponent(
    () => import('@/public/components/CustomerPaymentAcceptors/CustomerPaymentAcceptors.vue'),
);

/** Most customers never open it, so it is not part of the overview until one does. */
const loadPaymentMethodsModal = () =>
    import('@/components/payments/PaymentMethodsModal/PaymentMethodsModal.vue');
const PaymentMethodsModal = defineAsyncComponent(loadPaymentMethodsModal);

/** Most customers never open it, so it is not part of the overview until one does. */
const BillingInformationModal = defineAsyncComponent(
    () => import('@/components/customer/BillingInformationForm/BillingInformationModal.vue'),
);

const props = defineProps<CustomerOverviewProps>();

const portal = usePortal();

const customerId = portal.value?.customer_id;

const customer = useCustomer({ customerId });
const invoices = useInvoicesList({ customerId, batchSize: 5 });
/**
 * How many subscriptions the block shows. Every active one is loaded — the top-up modal needs the
 * full set to work out which subscription a wallet is topped up for — but the block itself stays a
 * summary, with "View all" leading to the rest.
 */
const SUBSCRIPTIONS_SHOWN = 2;

const subscriptions = useSubscriptionsList({ customerId });
const paymentMethods = usePaymentMethods({ customerId, order: DEFAULT_PAYMENT_METHOD_FIRST });

/**
 * The order the methods loaded in, default first. A reload after a change in the modal keeps each
 * method where it stood rather than moving a new default to the top under the customer's pointer;
 * a method added since goes last.
 */
const loadedOrder = ref<string[]>();
const orderedPaymentMethods = computed(() => {
    const order = loadedOrder.value;
    if (!order) return paymentMethods.items.value;

    const position = (id: string) => {
        const index = order.indexOf(id);
        return index === -1 ? order.length : index;
    };
    return [...paymentMethods.items.value].sort((a, b) => position(a.id) - position(b.id));
});

const loadPaymentMethods = async (): Promise<void> => {
    await paymentMethods.fetchAll();
    loadedOrder.value = paymentMethods.items.value.map(({ id }) => id);
};
const customerWalletBalances = useCustomerWalletBalances({ customerId });
const walletBalanceItems = computed(
    () => customerWalletBalances.walletBalances.value?.wallet_balances ?? [],
);

const shownSubscriptions = computed(() => subscriptions.items.value.slice(0, SUBSCRIPTIONS_SHOWN));

/** The payment methods block is a summary here too, so it caps at what its own configuration asks for. */
const shownPaymentMethods = computed(() =>
    orderedPaymentMethods.value.slice(
        0,
        props.configuration?.paymentMethods?.maxItems ?? DEFAULT_MAX_ITEMS,
    ),
);

/** Shipping addresses are only shown to a customer with a subscription, of any status, that ships. */
const shippedSubscriptions = useHasShippedSubscription({ customerId });

const { isGranted } = usePortalScope();
const mayViewPaymentAcceptors = isGranted({ action: 'payment_acceptor.view_list' });
const mayViewShippingAddresses = isGranted({ action: 'shipping_address.view_list' });

/** Payment acceptors are only shown to a customer with the self-billing role. */
const isSelfBilling = computed(
    () => customer.customer.value?.roles?.includes('SELF_BILLING') ?? false,
);

const { isLoading } = useLoadInitialData(
    'customer-overview',
    customer.get.execute(),
    invoices.fetchInitial(),
    // The active subscriptions answer it for most customers whose order ships. Reading the others
    // can take several requests, so it does not hold up the rest of the screen.
    subscriptions
        .fetchAll()
        .finally(() => void shippedSubscriptions.check(subscriptions.items.value)),
    loadPaymentMethods(),
    recoverable(customerWalletBalances.fetch()),
);

const paymentMethodOptions = useCustomerPaymentMethodOptions({
    isOpen: ref(true),
    customer: customer.customer,
});
const hasNoPaymentMethodOptions = paymentMethodOptions.hasNoOptions;
const hasOptionsHiddenByScope = paymentMethodOptions.hasOptionsHiddenByScope;

const hasOpenedPaymentMethodsModal = ref(false);
const isPaymentMethodsModalShown = ref(false);
const paymentMethodsModalStart = ref<PaymentMethodsModalStep>('LIST');

/** The options once looked up, for the modal to use rather than asking again. */
const loadedPaymentMethodOptions = computed(() =>
    paymentMethodOptions.apiStatus.value === ApiStatus.Done
        ? paymentMethodOptions.paymentMethodOptions.value
        : undefined,
);

/** The modal, and the payment form it may show, so it opens on a form that is already there. */
const preloadPaymentMethodsModal = async (): Promise<void> => {
    await paymentMethodOptions.load();
    await Promise.allSettled([
        loadPaymentMethodsModal(),
        // Loaded on use too, so what it needs stays out of the overview's own code.
        import('@/components/payments/PaymentIntegrationForm/preloadPaymentIntegrationForms').then(
            ({ preloadPaymentIntegrationForms }) =>
                preloadPaymentIntegrationForms(loadedPaymentMethodOptions.value ?? []),
        ),
    ]);
};

/** How long adding waits for its form before the modal opens anyway and loads it there. */
const PRELOAD_TIMEOUT_MS = 3000;

const isOpeningPaymentMethodsModal = ref(false);

const openPaymentMethodsModal = async (start: PaymentMethodsModalStep): Promise<void> => {
    if (isOpeningPaymentMethodsModal.value) return;

    // Opened on the list, the form is only a click away, so it loads meanwhile.
    const preload = preloadPaymentMethodsModal();
    if (start === 'ADD_PAYMENT_METHOD') {
        isOpeningPaymentMethodsModal.value = true;
        try {
            await Promise.race([
                preload,
                new Promise((resolve) => setTimeout(resolve, PRELOAD_TIMEOUT_MS)),
            ]);
        } finally {
            isOpeningPaymentMethodsModal.value = false;
        }

        // The options arrived meanwhile with nothing to add; the block says so instead.
        if (hasNoPaymentMethodOptions.value) return;
    }

    paymentMethodsModalStart.value = start;
    hasOpenedPaymentMethodsModal.value = true;
    isPaymentMethodsModalShown.value = true;
};

const { settle: settlePaymentRedirect, isConfirming: isConfirmingPaymentRedirect } =
    useAddPaymentMethodRedirectReturn({
        open: async () => {
            await openPaymentMethodsModal('ADD_PAYMENT_METHOD');
            // It gives up when the options turn out to offer nothing to add.
            return isPaymentMethodsModalShown.value;
        },
    });

/** The gateway turned the return down, so what the customer stores next is an ordinary add. */
const handlePaymentNotConfirmed = (error: unknown) => {
    if (isPaymentAnswerStillComing(error)) return;

    settlePaymentRedirect();
};

const closePaymentMethodsModal = () => {
    isPaymentMethodsModalShown.value = false;
    settlePaymentRedirect();
};

const hasOpenedBillingInformationModal = ref(false);
const isBillingInformationModalShown = ref(false);

const openBillingInformationModal = () => {
    hasOpenedBillingInformationModal.value = true;
    isBillingInformationModalShown.value = true;
};

const closeBillingInformationModal = () => {
    isBillingInformationModalShown.value = false;
    // An error from a save given up on would greet the customer when the modal opens again.
    customer.update.error.value = null;
};

const handlePaymentMethodStored = () => {
    void paymentMethods.fetchAll();
};

const handleWalletBalancesChanged = () => {
    // The failure is kept in `apiStatus` for the block to show, and reported by the request
    // service; nothing awaits the call, so without this its rejection reaches the host's page.
    void customerWalletBalances.fetch().catch(() => {});
};

useActiveScheduleWarning(subscriptions.items);
</script>

<template>
    <ContentWithAsideLayout class="sv-customer-overview sv-root sv-screen">
        <!-- A slot left out drops its column or row from the layout; an empty one keeps it. -->
        <template v-if="customer.customer.value && subscriptions.isAllowed" #header>
            <SubscriptionsList
                class="sv-customer-overview__subscriptions"
                :customer="customer.customer.value"
                :subscriptions="shownSubscriptions"
                :payment-methods="paymentMethods.items.value"
                :is-loading="isLoading"
                :has-error="Boolean(subscriptions.error.value)"
            />
        </template>
        <template v-if="invoices.isAllowed" #content>
            <InvoicesList
                class="sv-customer-overview__invoices"
                :configuration="props.configuration?.invoices"
                :invoices="invoices.items.value"
                :has-more-items="invoices.hasNextBatch.value"
                :is-loading="isLoading || invoices.isPending.value"
                :error="invoices.error.value"
                @load-more="invoices.fetchMore"
            />
        </template>
        <template #aside>
            <CustomerWalletBalances
                v-if="customerWalletBalances.isAllowed"
                class="sv-customer-overview__wallet-balances"
                :has-error="customerWalletBalances.apiStatus.value === ApiStatus.Failed"
                :is-loading="isLoading"
                :wallet-balances="walletBalanceItems"
                show-top-up-button
                :customer="customer.customer.value"
                :payment-methods="paymentMethods.items.value"
                :subscriptions="subscriptions.items.value"
                @top-up-charged="handleWalletBalancesChanged"
                @auto-top-up-saved="handleWalletBalancesChanged"
                @auto-top-up-cancelled="handleWalletBalancesChanged"
                @payment-method-stored="handlePaymentMethodStored"
            />

            <CustomerPaymentMethods
                v-if="paymentMethods.isAllowed"
                class="sv-customer-overview__payment-methods"
                :configuration="configuration?.paymentMethods"
                :is-loading="isLoading"
                :payment-methods="shownPaymentMethods"
                :has-error="Boolean(paymentMethods.error.value)"
                :on-view-all="() => openPaymentMethodsModal('LIST')"
                :on-add="() => openPaymentMethodsModal('ADD_PAYMENT_METHOD')"
                :has-no-payment-method-options="hasNoPaymentMethodOptions"
                :has-more-payment-methods="
                    paymentMethods.items.value.length > shownPaymentMethods.length
                "
            />
            <PaymentMethodsModal
                v-if="hasOpenedPaymentMethodsModal"
                :show-modal="isPaymentMethodsModalShown"
                :start="paymentMethodsModalStart"
                :close-on-success="!isConfirmingPaymentRedirect"
                :is-payment-methods-pending="paymentMethods.isPending.value"
                :customer="customer.customer.value"
                :payment-methods="orderedPaymentMethods"
                :payment-method-options="loadedPaymentMethodOptions"
                :has-options-hidden-by-scope="hasOptionsHiddenByScope"
                @changed="handlePaymentMethodStored"
                @stored="settlePaymentRedirect"
                @payment-failed="handlePaymentNotConfirmed"
                @close="closePaymentMethodsModal"
            />

            <BillingInformation
                v-if="customer.customer.value"
                class="sv-customer-overview__billing-information"
                :is-loading="isLoading"
                :customer="customer.customer.value"
                :on-edit="openBillingInformationModal"
            />
            <LoadFailedNotice
                v-else-if="!isLoading"
                class="sv-customer-overview__billing-information"
            />
            <BillingInformationModal
                v-if="hasOpenedBillingInformationModal && customer.customer.value"
                :show-modal="isBillingInformationModalShown"
                :customer="customer.customer.value"
                :update="customer.update"
                @close="closeBillingInformationModal"
            />

            <CustomerPaymentAcceptors
                v-if="
                    mayViewPaymentAcceptors &&
                    isSelfBilling &&
                    configuration?.paymentAcceptors !== false
                "
                class="sv-customer-overview__payment-acceptors"
                :is-loading="isLoading"
                :customer-id="customerId"
                :max-items="configuration?.paymentAcceptors?.maxItems"
                :management="configuration?.paymentAcceptors?.management"
            />

            <CustomerShippingAddresses
                v-if="mayViewShippingAddresses && shippedSubscriptions.hasShippedSubscription.value"
                class="sv-customer-overview__shipping-addresses"
                :is-loading="isLoading"
                :customer-id="customerId"
                :customer="customer.customer.value"
            />
        </template>
    </ContentWithAsideLayout>
</template>
