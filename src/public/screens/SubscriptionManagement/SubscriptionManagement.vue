<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import {
    Button,
    ErrorNotification,
    Typography,
    getEnabledPricingIds,
    useIntl,
} from '@solvimon/solvimon-ui';
import type {
    PaymentMethod,
    Pricing,
    PricingPlan,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import type { SubscriptionManagementProps } from './SubscriptionManagement.types';
import { selectionAcrossRedirect } from './savedSelection';
import { ContentWithAsideLayout } from '@/layouts';
import { useActionDispatchProvider, useLogger, usePortal } from '@/components/providers';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import type { SolvimonSubscriptionChange } from '@/public/core/events.types';
import { useSubscription } from '@/composables/useSubscription';
import { useSubscriptionActions } from '@/composables/useSubscriptionActions';
import { useCustomer } from '@/composables/useCustomer';
import { usePaymentMethods } from '@/composables/usePaymentMethods';
import { usePaymentMethodOptions } from '@/composables/usePaymentMethodOptions';
import { isExpiredCard, isPayablePaymentMethod } from '@/utils/paymentMethods';
import { useLoadInitialData } from '@/composables/useLoadInitialData';
import { usePortalScopes } from '@/composables/usePortalScopes';
import { CHANGE_PLAN_SCOPE_CHECK, CHOOSE_PRICINGS_SCOPE_CHECK } from '@/scopes/portalScopeChecks';
import { useSubscriptionUpgradePreview } from '@/composables/useSubscriptionUpgradePreview';
import { useSubscriptionPlanChangePreview } from '@/composables/useSubscriptionPlanChangePreview';
import {
    useSubscriptionPlanGroup,
    type SubscriptionPlanOption,
} from '@/composables/useSubscriptionPlanGroup';
import { createPricingPlanSchedulesService } from '@/services/pricingPlanSchedules';
import {
    createSubscriptionsService,
    type SubscriptionCancellationVariant,
} from '@/services/subscriptions';
import SubscriptionCancellationSuccess from '@/components/subscriptions/SubscriptionCancellationSuccess/SubscriptionCancellationSuccess.vue';
import SecurePaymentsKPI from '@/components/payments/SecurePaymentsKPI/SecurePaymentsKPI.vue';
import PaymentMethodsLoadFailedNotice from '@/components/payments/PaymentMethodsLoadFailedNotice.vue';
import SubscriptionManagementForm from '@/components/subscriptions/SubscriptionManagement/SubscriptionManagementForm.vue';
import SubscriptionManagementSummary from '@/components/subscriptions/SubscriptionManagement/SubscriptionManagementSummary.vue';
import SubscriptionManagementSuccess from '@/components/subscriptions/SubscriptionManagement/SubscriptionManagementSuccess.vue';
import SubscriptionPlanChangeSummary from '@/components/subscriptions/SubscriptionManagement/SubscriptionPlanChangeSummary.vue';
import EmptyStatePlaceholder from '@/components/checkout/EmptyStatePlaceholder.vue';
import Skeleton from '@/components/shared/Skeleton.vue';
import {
    getActiveDefaultScheduleInfo,
    getPricingGroupByPricingId,
} from '@/utils/pricingPlanSchedule';
import { hasCustomizedPricings, withScheduleOverrides } from '@/utils/pricingPlanScheduleOverrides';
import { isOutcomeUnknownAfterError } from '@/utils/paymentOutcome';
import { useAddPaymentMethodRedirectReturn } from '@/composables/useAddPaymentMethodRedirectReturn';
import { isPaymentAnswerStillComing } from '@/utils/paymentFailure';
import { hasPaymentRedirectReturn } from '@/utils/paymentRedirect';

const props = defineProps<SubscriptionManagementProps>();

const AddPaymentMethodModal = defineAsyncComponent(
    () => import('@/components/payments/AddPaymentMethodModal/AddPaymentMethodModal.vue'),
);

const SubscriptionCancellationModal = defineAsyncComponent(
    () =>
        import('@/components/subscriptions/SubscriptionCancellationModal/SubscriptionCancellationModal.vue'),
);

/**
 * The submit button sits in the aside, outside the form, so it names the form — which is also what
 * lets Enter in the form commit. Bound as a plain attribute, since `Button` does not declare it.
 */
const FORM_ID = 'sv-subscription-management-form';
const CUSTOMIZED_PRICING_ID = 'sv-subscription-management__customized-pricing-message';

/** The payment method types `validatePaymentMethod` lets a portal change be charged to. */
const CHARGEABLE_PAYMENT_METHOD_TYPES: string[] = [
    'BUY_NOW_PAY_LATER',
    'CARD',
    'DIGITAL_WALLET',
    'DIRECT_DEBIT',
    'ONLINE_BANKING',
];

const isChargeable = (
    paymentMethod: PaymentMethod,
    subscription: PricingPlanSubscriptionExpanded | undefined,
): boolean =>
    Boolean(subscription) &&
    isPayablePaymentMethod(paymentMethod) &&
    paymentMethod.customer_id === subscription?.customer_id &&
    CHARGEABLE_PAYMENT_METHOD_TYPES.includes(paymentMethod.type);

const { $t } = useIntl();
const portal = usePortal();
const logger = useLogger();
const { dispatchAction } = useActionDispatchProvider();
const { dispatch, componentName } = useHostEvent();
const { createPricingPlanSchedule } = createPricingPlanSchedulesService();
const { changeSubscriptionPlan, setSubscriptionPaymentMethod } = createSubscriptionsService();

const {
    subscription,
    get: fetchSubscription,
    error: subscriptionError,
} = useSubscription({
    subscriptionId: props.configuration.subscriptionId,
});

const {
    items: paymentMethods,
    error: paymentMethodsError,
    fetchAll: fetchPaymentMethods,
} = usePaymentMethods({
    customerId: portal.value.customer_id,
});

const { paymentMethodOptions, get: fetchPaymentMethodOptions } = usePaymentMethodOptions();

const { isGranted } = usePortalScopes();
const mayChangePlan = isGranted(CHANGE_PLAN_SCOPE_CHECK);
const mayChoosePricings = isGranted(CHOOSE_PRICINGS_SCOPE_CHECK);

const { isLoading } = useLoadInitialData(
    'subscription-management',
    fetchSubscription(),
    fetchPaymentMethods(),
    fetchPaymentMethodOptions({ customerId: portal.value.customer_id }),
);

/** A failed reload keeps the subscription on screen; only a failed first load replaces it. */
const refreshSubscription = () =>
    fetchSubscription().catch((error: unknown) => {
        logger.error(
            'SUBSCRIPTION_LOAD_FAILED',
            'Failed to reload the subscription after it changed',
            {},
            error,
        );
    });

/**
 * The stored methods the change can be paid with: any the API can charge. The API charges the
 * subscription's own method, so picking another links it to the subscription first.
 */
const chargeablePaymentMethods = computed(() =>
    paymentMethods.value.filter((paymentMethod) => isChargeable(paymentMethod, subscription.value)),
);

/**
 * Only with nothing to pick from: a reload that fails leaves the methods already read in place,
 * and an empty picker reads as "you have none", which is not what happened.
 */
const hasPaymentMethodsError = computed(
    () => Boolean(paymentMethodsError.value) && !chargeablePaymentMethods.value.length,
);

const hasExpiredPaymentMethod = computed(() =>
    paymentMethods.value.some(
        (paymentMethod) =>
            paymentMethod.id === subscription.value?.payment_method_id &&
            isExpiredCard(paymentMethod),
    ),
);

const activeScheduleInfo = computed(() =>
    getActiveDefaultScheduleInfo(subscription.value?.pricing_plan_schedule_infos ?? []),
);

/** With its customized pricings in place, under the ids the schedule bills them by. */
const billedScheduleInfo = computed(() => {
    const scheduleInfo = activeScheduleInfo.value;

    if (!scheduleInfo?.pricing_plan_version) {
        return scheduleInfo;
    }

    return {
        ...scheduleInfo,
        pricing_plan_version: withScheduleOverrides(scheduleInfo),
    };
});

const scheduledPricingIds = computed(() =>
    getEnabledPricingIds(activeScheduleInfo.value?.pricing_plan_schedule ?? {}),
);

/**
 * A new schedule starts from enabled pricings alone and the API copies no customized pricing onto
 * it, nor takes the original of one as enabled. Any change would drop the customization, so a
 * subscription that has one is not changed here at all.
 */
const isCustomized = computed(() =>
    hasCustomizedPricings(activeScheduleInfo.value?.pricing_plan_schedule),
);

/**
 * The group the screen changes. The host names the pricing the customer came in on; when it does
 * not, the schedule answers for it — the group its own enabled pricings were chosen from — so
 * opening the screen on a subscription alone still lands on something to change.
 */
const pricingGroup = computed(() => {
    const scheduleInfo = billedScheduleInfo.value;

    if (!scheduleInfo || !mayChoosePricings) {
        return undefined;
    }

    const { currentPricingId } = props.configuration;
    const pricingIds = currentPricingId ? [currentPricingId] : scheduledPricingIds.value;

    return pricingIds
        .map((pricingId) =>
            getPricingGroupByPricingId({ pricingPlanScheduleInfo: scheduleInfo, pricingId }),
        )
        .find((group) => Boolean(group));
});

const title = computed<string>(() =>
    $t({
        defaultMessage: 'Manage subscription',
        id: 'subscription_management.title',
        description: 'Title for the manage subscription page',
    }),
);

const enabledPricingIds = ref<Pricing['id'][]>([]);
const paymentMethodId = ref<PaymentMethod['id'] | undefined>();

/**
 * The choice opens on the method the subscription is charged to today, when that is one on offer —
 * one the API would refuse is not offered, so it cannot be the starting choice either.
 */
watch(
    [() => subscription.value?.payment_method_id, chargeablePaymentMethods],
    ([subscriptionMethodId, offered]) => {
        if (!paymentMethodId.value && offered.some(({ id }) => id === subscriptionMethodId)) {
            paymentMethodId.value = subscriptionMethodId;
        }
    },
    { immediate: true },
);

/** Only a method on offer can pay for the change, whatever was picked before the list changed. */
const isPaymentMethodOffered = computed(() =>
    chargeablePaymentMethods.value.some(({ id }) => id === paymentMethodId.value),
);

const isAddingPaymentMethod = ref(false);

/**
 * What the customer had chosen before a gateway took them away, applied once the data that says
 * whether it still exists has loaded. Taken here so a visit that is not a return clears it too.
 */
const keptSelection = selectionAcrossRedirect(props.configuration.subscriptionId);
let restoredSelection = keptSelection.take();
const isRestoringSelection = hasPaymentRedirectReturn('TOKENIZE') && !!restoredSelection;

let hasRestoredPlan = !isRestoringSelection;
let hasRestoredPricings = !isRestoringSelection;

/**
 * What a trip to a gateway has to keep. Until a restore has been put back, it is the restore
 * rather than the form that holds the customer's choice: the screen reopens the modal to confirm
 * a return before the plan group has answered, and saving the form then would store the plan they
 * are on over the one they had picked.
 */
const selectionToKeep = () => ({
    pricingPlanId: hasRestoredPlan ? pricingPlanId.value : restoredSelection?.pricingPlanId,
    enabledPricingIds: hasRestoredPricings
        ? enabledPricingIds.value
        : (restoredSelection?.enabledPricingIds ?? []),
});

/** Nothing left to put back: the customer has moved on, so a later return starts on the schedule. */
const abandonRestore = () => {
    hasRestoredPlan = true;
    hasRestoredPricings = true;
    restoredSelection = undefined;
    keptSelection.clear();
};

/**
 * A subscription that accepts no gateway has no way to store a method for it either, and
 * `undefined` until the subscription says — offering it before that is offering a form for
 * something that may well not take one. Readers spell out what they make of that: the form offers
 * it unless told otherwise, so the binding below says no rather than passing the `undefined` on.
 */
const canAddPaymentMethod = computed(() =>
    subscription.value ? subscription.value.payment_acceptor_ids?.length !== 0 : undefined,
);

/**
 * The form starts on what the schedule already has enabled, so the ids of the groups that are not
 * being changed survive being submitted back. Within the group being managed the host's
 * `currentPricingId` wins, so the screen opens on the pricing the customer came in on even when the
 * schedule has since moved on.
 */
watch(
    [scheduledPricingIds, pricingGroup],
    ([scheduled, group]) => {
        const { currentPricingId } = props.configuration;
        const groupPricingIds = (group?.pricings ?? []).map(({ id }) => id);

        enabledPricingIds.value =
            currentPricingId && groupPricingIds.includes(currentPricingId)
                ? [...scheduled.filter((id) => !groupPricingIds.includes(id)), currentPricingId]
                : scheduled;
    },
    { immediate: true },
);

/**
 * The choice from before the redirect, once the group says which pricings it still holds. Only the
 * ones inside the group come from the customer; the rest are the schedule's, as they always are,
 * so a pricing that has since gone is dropped rather than submitted back.
 */
if (isRestoringSelection) {
    watch(
        [pricingGroup, scheduledPricingIds],
        ([group, scheduled]) => {
            if (hasRestoredPricings || !group) return;

            const groupPricingIds = new Set((group.pricings ?? []).map(({ id }) => id));
            const kept = (restoredSelection?.enabledPricingIds ?? []).filter((id) =>
                groupPricingIds.has(id),
            );

            hasRestoredPricings = true;
            // Nothing of the choice is left for this group: the schedule's own seeding stands,
            // rather than a group with nothing picked and an Update button that cannot be pressed.
            if (!kept.length) return;

            enabledPricingIds.value = [
                ...scheduled.filter((id) => !groupPricingIds.has(id)),
                ...kept,
            ];
        },
        { immediate: true },
    );
}

/** Committing what the schedule already bills would only start a duplicate of it. */
const hasChange = computed(() => {
    const selected = new Set(enabledPricingIds.value);
    const scheduled = new Set(scheduledPricingIds.value);

    return selected.size !== scheduled.size || [...selected].some((id) => !scheduled.has(id));
});

const {
    options: planOptions,
    currentPricingPlanId,
    isPending: isPlanGroupPending,
    error: planGroupError,
    load: loadPlanGroup,
} = useSubscriptionPlanGroup();

/**
 * Whether the screen knows yet if the plan can be changed. Only the first load holds the screen
 * back; a reload keeps what is on screen until it answers.
 */
const hasLoadedPlanGroup = ref(false);

watch(isPlanGroupPending, (pending, wasPending) => {
    if (wasPending && !pending) hasLoadedPlanGroup.value = true;
});

watch(
    activeScheduleInfo,
    (scheduleInfo) => {
        if (!mayChangePlan) return;
        void loadPlanGroup({
            subscriptionId: props.configuration.subscriptionId,
            scheduleInfo,
        });
    },
    { immediate: true },
);

const pricingPlanId = ref<PricingPlan['id'] | undefined>();

watch(
    currentPricingPlanId,
    (planId) => {
        pricingPlanId.value = planId;
    },
    { immediate: true },
);

/** Applied after the plan group answers, which is what says the saved plan is still on offer. */
if (isRestoringSelection) {
    watch(
        planOptions,
        (options) => {
            if (hasRestoredPlan || !options.length) return;

            hasRestoredPlan = true;
            const saved = restoredSelection?.pricingPlanId;
            if (saved && options.some(({ pricingPlanId: id }) => id === saved)) {
                pricingPlanId.value = saved;
            }
        },
        { immediate: true },
    );
}

const selectedPlanOption = computed(() =>
    planOptions.value.find((option) => option.pricingPlanId === pricingPlanId.value),
);

const isChangingPlan = computed(() =>
    Boolean(selectedPlanOption.value && !selectedPlanOption.value.isCurrent),
);

const {
    invoice: previewInvoice,
    isPending: isPreviewPending,
    error: previewError,
    load: loadPreview,
} = useSubscriptionUpgradePreview();

/**
 * Re-price on every change of choice, so the summary always answers for what is selected now.
 * Immediate, since the ids are seeded from the schedule before this watcher is registered.
 */
watch(
    [enabledPricingIds, subscription, activeScheduleInfo, isCustomized, isChangingPlan],
    ([pricingIds, loadedSubscription, scheduleInfo, customized, isPlanChange]) => {
        // Nothing is priced that cannot be committed. A plan change has a preview of its own: it
        // moves the subscription off the very schedule this one is calculated on.
        if (!loadedSubscription || pricingIds.length === 0 || customized || isPlanChange) {
            return;
        }

        void loadPreview({
            subscription: loadedSubscription,
            scheduleInfo,
            enabledPricingIds: pricingIds,
        });
    },
    { immediate: true },
);

const {
    invoice: planChangeInvoice,
    isPending: isPlanChangePreviewPending,
    error: planChangePreviewError,
    load: loadPlanChangePreview,
    reset: resetPlanChangePreview,
} = useSubscriptionPlanChangePreview();

watch(
    [subscription, pricingPlanId, isChangingPlan, isCustomized],
    ([loadedSubscription, planId, isPlanChange, customized]) => {
        if (!loadedSubscription || !planId || !isPlanChange || customized) {
            resetPlanChangePreview();
            return;
        }

        void loadPlanChangePreview({
            subscriptionId: loadedSubscription.id,
            pricingPlanId: planId,
        });
    },
    { immediate: true },
);

const summaryInvoice = computed(() =>
    isChangingPlan.value ? planChangeInvoice.value : previewInvoice.value,
);
const isSummaryPending = computed(() =>
    isChangingPlan.value ? isPlanChangePreviewPending.value : isPreviewPending.value,
);
const summaryError = computed(() =>
    isChangingPlan.value ? planChangePreviewError.value : previewError.value,
);
const summaryPlanName = computed(
    () =>
        selectedPlanOption.value?.name ??
        activeScheduleInfo.value?.pricing_plan_version?.pricing_plan?.name,
);

const canChangePlan = computed(() => planOptions.value.length > 1);

const submitLabel = computed<string>(() => {
    if (isChangingPlan.value && selectedPlanOption.value?.direction === 'UPGRADE') {
        return $t({
            defaultMessage: 'Upgrade plan',
            id: 'subscription_management.update_button.upgrade_label',
            description:
                'Label of the button that moves the subscription to a higher plan in its group',
        });
    }

    if (isChangingPlan.value && selectedPlanOption.value?.direction === 'DOWNGRADE') {
        return $t({
            defaultMessage: 'Downgrade plan',
            id: 'subscription_management.update_button.downgrade_label',
            description:
                'Label of the button that moves the subscription to a lower plan in its group',
        });
    }

    if (canChangePlan.value && !isChangingPlan.value && !hasChange.value) {
        return $t({
            defaultMessage: 'Your current plan',
            id: 'subscription_management.update_button.current_plan_label',
            description:
                'Label of the disabled button while the customer has their current plan selected and nothing changed',
        });
    }

    return $t({
        defaultMessage: 'Update subscription',
        id: 'subscription_management.update_button.label',
        description: 'Label of the button that commits the subscription change',
    });
});

const isUpdating = ref(false);
const updateError = ref<string | undefined>();
/** The change may have gone through, and the charge for it with it, so it is not offered again. */
const isUpdateUnconfirmed = ref(false);

/**
 * The plan the committed change moved to, kept because the selection is what the confirmation
 * names and the options behind it are reloaded once the subscription catches up.
 */
const committedPlanChange = ref<SubscriptionPlanOption | undefined>();

/**
 * The change is committed, so the screen stops offering it and confirms it instead. The customer
 * leaves in their own time, since the change takes a while to show up on the subscription.
 */
const isUpdated = ref(false);

/**
 * Leaving the confirmation. The portal is sent to the customer overview and never sees what
 * follows, but a host embedding this screen may have no overview to go to — so the screen also
 * leaves its success state, which puts the subscription, as the change left it, back on screen
 * rather than a button that does nothing.
 */
const handleDone = () => {
    dispatchAction({ action: 'view-customer-overview' });
    isUpdated.value = false;
    committedPlanChange.value = undefined;
};

/**
 * Only a change whose price the customer has seen can be committed, and only once there is a
 * payment method to charge it to. A plan change only needs a plan to move to; a change on the
 * current plan needs pricings to enable that differ from what it bills.
 */
const canUpdate = computed(
    () =>
        !isLoading.value &&
        !isUpdating.value &&
        !isUpdateUnconfirmed.value &&
        Boolean(subscription.value) &&
        !isCustomized.value &&
        isPaymentMethodOffered.value &&
        (isChangingPlan.value ||
            (Boolean(pricingGroup.value) &&
                enabledPricingIds.value.length > 0 &&
                hasChange.value)) &&
        !isSummaryPending.value &&
        !summaryError.value &&
        Boolean(summaryInvoice.value),
);

const handleUpdate = async () => {
    if (!canUpdate.value || !subscription.value) {
        return;
    }

    isUpdating.value = true;
    updateError.value = undefined;

    const somethingWentWrong = () =>
        $t({
            defaultMessage: 'Something went wrong. Please try again.',
            id: 'subscription_management.update_error',
            description: 'Error shown when committing a subscription change fails',
        });

    const subscriptionId = subscription.value.id;
    // Read before anything awaits, as `isLinkingPaymentMethod` is: a plan group reloading under
    // the request would otherwise have a plan change tell the host it changed pricings.
    const change: SolvimonSubscriptionChange =
        isChangingPlan.value && pricingPlanId.value ? 'plan' : 'pricings';
    /** Confirmed by the API, so a host reloading the subscription on this reads it as it is now. */
    const told = (what: SolvimonSubscriptionChange) =>
        dispatch('solvimon-subscription-changed', { componentName, subscriptionId, change: what });

    // The change is charged to the subscription's own method, so another one is linked first.
    const isLinkingPaymentMethod = Boolean(
        paymentMethodId.value && paymentMethodId.value !== subscription.value.payment_method_id,
    );

    if (paymentMethodId.value && isLinkingPaymentMethod) {
        try {
            await setSubscriptionPaymentMethod({
                id: subscription.value.id,
                paymentMethodId: paymentMethodId.value,
            });

            // Written, so the host hears it whether or not the change it was linked for lands.
            told('payment-method');
        } catch (error) {
            logger.error(
                'SUBSCRIPTION_PAYMENT_METHOD_UPDATE_FAILED',
                'Failed to link the payment method to the subscription',
                {},
                error,
            );
            updateError.value = somethingWentWrong();
            isUpdating.value = false;
            return;
        }
    }

    try {
        if (isChangingPlan.value && pricingPlanId.value) {
            await changeSubscriptionPlan({
                id: subscription.value.id,
                pricingPlanId: pricingPlanId.value,
            });

            committedPlanChange.value = selectedPlanOption.value;
        } else {
            await createPricingPlanSchedule({
                pricingPlanSubscriptionId: subscription.value.id,
                enabledPricings: enabledPricingIds.value.map((pricingId) => ({
                    pricing_id: pricingId,
                })),
            });
        }

        // The change is committed, so there is nothing left to put the customer back on. A plan
        // group that only answers now would otherwise re-arm it behind the confirmation.
        abandonRestore();

        // Read again before the confirmation shows. Done returns to this form, and on the data
        // from before the change the same change would still be selected and committable a second
        // time — another schedule, or a second proration charge on a plan change.
        await refreshSubscription();

        isUpdated.value = true;
        told(change);
    } catch (error) {
        if (isChangingPlan.value) {
            logger.error(
                'SUBSCRIPTION_PLAN_CHANGE_FAILED',
                'Failed to move the subscription to another plan in its group',
                {},
                error,
            );
        } else {
            logger.error(
                'SUBSCRIPTION_UPDATE_FAILED',
                'Failed to start a new pricing plan schedule',
                {},
                error,
            );
        }

        // The method stays linked whatever became of the change, so the subscription on screen has to
        // show it pays with it now.
        if (isLinkingPaymentMethod) void refreshSubscription();

        if (isOutcomeUnknownAfterError(error)) {
            isUpdateUnconfirmed.value = true;
            updateError.value = $t({
                defaultMessage:
                    "We couldn't confirm your change. It may still go through, so check your subscription before trying again.",
                id: 'subscription_management.update_unconfirmed',
                description:
                    'Error shown when committing a subscription change got no clear answer, so the change may still have been made',
            });
            return;
        }

        updateError.value = somethingWentWrong();
    } finally {
        isUpdating.value = false;
    }
};

const billingPeriod = computed(
    () =>
        activeScheduleInfo.value?.pricing_plan_schedule?.billing_period ??
        subscription.value?.billing_period,
);

const {
    isCancellable,
    isRenewable,
    pendingVariant,
    confirmedVariant,
    confirm: confirmCancellation,
    cancel,
    renew,
    dismiss: handleDismissCancellation,
} = useSubscriptionActions({ subscription });

/**
 * The customer is only needed by the modals — to date a cancellation in their timezone, or to store
 * a method for them — so it is loaded the first time one opens rather than on every visit.
 */
const { customer, get: fetchCustomer } = useCustomer({ customerId: portal.value.customer_id });
let hasRequestedCustomer = false;

const loadCustomer = () => {
    if (hasRequestedCustomer) return;

    hasRequestedCustomer = true;
    // The failure is kept in `fetchCustomer.error` for the modal to show; nothing awaits the call.
    void fetchCustomer.execute().catch(() => {});
};

const openAddPaymentMethod = () => {
    loadCustomer();
    // Storing a method can redirect to the gateway, which remounts the screen on the way back.
    keptSelection.save(selectionToKeep());
    isAddingPaymentMethod.value = true;
};

const closeAddPaymentMethod = () => {
    isAddingPaymentMethod.value = false;
    settlePaymentRedirect();
    // Closed rather than left for a gateway: there is no return to restore anything for.
    keptSelection.clear();
};

/*
 * The subscription decides which gateways are on offer, so the modal waits for it: opened before it
 * lands, the form would mount on whichever acceptor came first and drop a return meant for another.
 */
const { settle: settlePaymentRedirect, settleStoredMethod } = useAddPaymentMethodRedirectReturn({
    open: openAddPaymentMethod,
    when: () => canAddPaymentMethod.value,
});

/**
 * The gateway turned the return down. There is no confirmation coming, so what the customer stores
 * next closes the modal as an ordinary add does.
 *
 * The kept selection stays: the modal is still open for them to try another method, and that try
 * can redirect again, which is the trip the selection exists for. It is cleared where it always
 * was — when the modal closes, or on the method that does get stored — and `take()` drops it on
 * the next mount regardless.
 */
const handlePaymentNotConfirmed = (error: unknown) => {
    if (isPaymentAnswerStillComing(error)) return;

    settlePaymentRedirect();
};

/** Reloaded, so the form picks up the stored method and selects it. */
const handlePaymentMethodStored = () => {
    if (settleStoredMethod()) {
        isAddingPaymentMethod.value = false;
        // Stored without leaving the page, so the modal closes without a `close` of its own.
        keptSelection.clear();
    }

    void fetchPaymentMethods();
};

/** Loaded on demand too: most visits to this screen are for a change, not to cancel. */
const hasRequestedCancellation = ref(false);

const requestCancellation = (variant: SubscriptionCancellationVariant) => {
    hasRequestedCancellation.value = true;
    loadCustomer();

    if (variant === 'RENEW') renew();
    else cancel();
};

const subscriptionPaymentMethod = computed(() =>
    paymentMethods.value.find(({ id }) => id === subscription.value?.payment_method_id),
);

/** The subscription on screen is stale once it is cancelled or renewed, which is what flips the button. */
const handleCancellationConfirmed = () => {
    confirmCancellation();
    void refreshSubscription();
};

/** What the content column shows, in order of precedence. */
const contentState = computed<
    'updated' | 'loading' | 'load-error' | 'customized' | 'form' | 'empty'
>(() => {
    if (isUpdated.value) return 'updated';
    if (isLoading.value) return 'loading';
    if (!subscription.value && subscriptionError.value) return 'load-error';
    if (isPlanGroupPending.value && !hasLoadedPlanGroup.value) return 'loading';
    if (!pricingGroup.value && planGroupError.value) return 'load-error';
    if ((pricingGroup.value || canChangePlan.value) && isCustomized.value) return 'customized';
    if ((pricingGroup.value || canChangePlan.value) && billingPeriod.value) return 'form';
    return 'empty';
});

/**
 * Tells a customer looking at the disabled button why it is disabled — only by a message that is
 * on screen.
 */
const submitButtonAttrs = computed(() => {
    const reasonId = contentState.value === 'customized' ? CUSTOMIZED_PRICING_ID : undefined;

    return { form: FORM_ID, ...(reasonId && { 'aria-describedby': reasonId }) };
});
</script>

<template>
    <ContentWithAsideLayout class="sv-subscription-management sv-root sv-screen">
        <template #header>
            <div
                class="sv-subscription-management__header flex flex-col gap-2 md:flex-row md:items-center"
            >
                <Typography
                    variant="heading-2"
                    tag="h1"
                    class="sv-subscription-management__title grow"
                >
                    {{ title }}
                </Typography>

                <template v-if="contentState !== 'updated'">
                    <Button
                        v-if="isRenewable"
                        intent="secondary"
                        class="sv-action sv-action--secondary sv-subscription-management__renew w-full md:w-auto"
                        type="button"
                        @click="requestCancellation('RENEW')"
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
                        v-else-if="isCancellable"
                        intent="secondary"
                        class="sv-action sv-action--secondary sv-subscription-management__cancel w-full md:w-auto"
                        type="button"
                        @click="requestCancellation('CANCEL')"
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
                </template>
            </div>
        </template>

        <template #content>
            <SubscriptionCancellationSuccess
                v-if="confirmedVariant"
                class="sv-subscription-management__cancellation-success"
                :variant="confirmedVariant"
            />

            <!-- Above the form, where the method to pay the change with is picked. -->
            <PaymentMethodsLoadFailedNotice
                v-if="contentState === 'form' && hasPaymentMethodsError"
                class="sv-subscription-management__payment-methods-error"
            />

            <SubscriptionManagementSuccess
                v-if="contentState === 'updated'"
                class="sv-subscription-management__success"
                :pricing-group-name="committedPlanChange ? undefined : pricingGroup?.name"
                :pricing-plan-name="committedPlanChange?.name"
            />

            <Skeleton
                v-else-if="contentState === 'loading'"
                variant="section"
                class="min-h-[220px]"
            />

            <ErrorNotification
                v-else-if="contentState === 'load-error'"
                class="sv-subscription-management__load-error sv-error"
                :title="
                    $t({
                        defaultMessage: 'Unable to load this subscription. Please try again later.',
                        id: 'subscription_management.load_error',
                        description:
                            'Error shown in place of the manage subscription form when the subscription cannot be loaded',
                    })
                "
            />

            <EmptyStatePlaceholder
                v-else-if="contentState === 'customized'"
                class="sv-subscription-management__customized-pricing"
                icon="info"
            >
                <template #title>
                    {{
                        $t({
                            defaultMessage: 'This subscription has custom pricing',
                            id: 'subscription_management.customized_pricing.title',
                            description:
                                'Title shown on the manage subscription screen in place of the form when the subscription has pricing customized for it, which cannot be changed here',
                        })
                    }}
                </template>
                <template #message>
                    <span :id="CUSTOMIZED_PRICING_ID">{{
                        $t({
                            defaultMessage: 'Please contact support to change it.',
                            id: 'subscription_management.customized_pricing.message',
                            description:
                                'Message shown on the manage subscription screen when the subscription has pricing customized for it, which cannot be changed here',
                        })
                    }}</span>
                </template>
            </EmptyStatePlaceholder>

            <SubscriptionManagementForm
                v-else-if="contentState === 'form' && billingPeriod"
                :id="FORM_ID"
                v-model:enabled-pricing-ids="enabledPricingIds"
                v-model:payment-method-id="paymentMethodId"
                v-model:pricing-plan-id="pricingPlanId"
                class="sv-subscription-management__form"
                :pricing-group="isChangingPlan ? undefined : pricingGroup"
                :plan-options="planOptions"
                :payment-methods="chargeablePaymentMethods"
                :has-expired-payment-method="hasExpiredPaymentMethod"
                :billing-period="billingPeriod"
                :currency="subscription?.billing_currency"
                :disabled="isUpdating || isUpdateUnconfirmed"
                :avatar="avatar"
                :can-add-payment-method="canAddPaymentMethod === true"
                @submit="handleUpdate"
                @add-payment-method="openAddPaymentMethod"
            />

            <EmptyStatePlaceholder
                v-else
                class="sv-subscription-management__empty-state"
                icon="receipt_long"
            >
                <template #title>
                    {{
                        $t({
                            defaultMessage: 'Nothing to change',
                            id: 'subscription_management.empty_state.title',
                            description:
                                'Title shown on the manage subscription screen when the subscription has nothing the customer can change',
                        })
                    }}
                </template>
                <template #message>
                    {{
                        $t({
                            defaultMessage:
                                'This subscription has no options that can be changed right now.',
                            id: 'subscription_management.empty_state.message',
                            description:
                                'Message shown on the manage subscription screen when the subscription is not running or has no group of options to choose from',
                        })
                    }}
                </template>
            </EmptyStatePlaceholder>
        </template>

        <template #aside>
            <!-- The change is paid for by the time it is confirmed, so there is nothing left to do
                 here but leave. -->
            <Button
                v-if="isUpdated"
                size="lg"
                class="sv-action sv-action--primary sv-action--full-width sv-subscription-management__done w-full"
                type="button"
                @click="handleDone"
            >
                {{
                    $t({
                        defaultMessage: 'Done',
                        id: 'subscription_management.done_button.label',
                        description:
                            'Label of the button that leaves the manage subscription screen once the change is committed',
                    })
                }}
            </Button>

            <template v-else>
                <SubscriptionManagementSummary
                    v-if="!isCustomized"
                    class="sv-subscription-management__summary"
                    :invoice="summaryInvoice"
                    :is-pending="isLoading || isSummaryPending"
                    :has-error="Boolean(summaryError)"
                    :plan-name="summaryPlanName"
                    :avatar="avatar"
                >
                    <SubscriptionPlanChangeSummary
                        v-if="isChangingPlan && selectedPlanOption"
                        class="sv-subscription-management__plan-change-summary"
                        :change-type="selectedPlanOption.changeType"
                    />
                </SubscriptionManagementSummary>

                <ErrorNotification
                    v-if="updateError"
                    class="sv-subscription-management__update-error sv-error"
                    :title="updateError"
                />

                <div class="flex flex-col gap-2">
                    <Button
                        size="lg"
                        class="sv-action sv-action--primary sv-action--full-width sv-subscription-management__update w-full"
                        type="submit"
                        v-bind="submitButtonAttrs"
                        :disabled="!canUpdate"
                        :loading="isUpdating"
                    >
                        {{ submitLabel }}
                    </Button>

                    <SecurePaymentsKPI
                        class="sv-subscription-management__kpi"
                        :payment-method-options="paymentMethodOptions"
                    />
                </div>
            </template>

            <AddPaymentMethodModal
                v-if="isAddingPaymentMethod"
                :show-modal="isAddingPaymentMethod"
                :customer="customer"
                :subscription="subscription"
                :sub-title="
                    $t({
                        defaultMessage: 'Add a payment method to pay for your subscription.',
                        id: 'subscription_management.add_payment_method.subtitle',
                        description:
                            'Shown under the title of the modal that stores a new payment method on the manage subscription screen',
                    })
                "
                @stored="handlePaymentMethodStored"
                @payment-failed="handlePaymentNotConfirmed"
                @close="closeAddPaymentMethod"
            />

            <SubscriptionCancellationModal
                v-if="hasRequestedCancellation"
                :show-modal="Boolean(pendingVariant)"
                :variant="pendingVariant"
                :subscription="subscription"
                :customer="customer"
                :payment-method="subscriptionPaymentMethod"
                @confirmed="handleCancellationConfirmed"
                @close="handleDismissCancellation"
            />
        </template>
    </ContentWithAsideLayout>
</template>
