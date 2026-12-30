<script setup lang="ts">
import type { Invoice } from '@solvimon/solvimon-types';
import { Button, ErrorNotification, RadioGroupExtended, useIntl } from '@solvimon/solvimon-ui';
import { computed, ref, watch } from 'vue';
import type { TopUpModalEmits, TopUpModalProps, TopUpModalStep } from './TopUpModal.types';
import { TOP_UP_MODAL_STEPS } from './TopUpModal.types';
import {
    getTopUpPricingItems,
    getTopUpSubscriptions,
    isTopUpRefusal,
    withTopUpPricingItemsForSchedules,
} from './TopUpModal.lib';
import TopUpModalForm from './TopUpModalForm.vue';
import TopUpModalSuccess from './TopUpModalSuccess.vue';
import { useTopUpModalLabels } from './useTopUpModalLabels';
import SubscriptionSummary from '@/components/subscriptions/SubscriptionSummary.vue';
import { useCustomerPaymentMethodOptions } from '@/composables/useCustomerPaymentMethodOptions';
import { useWalletBalanceFormat } from '@/composables/useWalletBalanceFormat';
import OnDemandPaymentModalShell from '@/components/payments/OnDemandPaymentModalShell/OnDemandPaymentModalShell.vue';
import {
    getActiveAutoTopUpConfig,
    getAutoTopUpChargeTarget,
    toAutoTopUpRule,
    toCreateAutoTopUpConfigPayload,
} from '@/components/wallets/AutoTopUpModal/AutoTopUpModal.lib';
import type { AutoTopUpRule } from '@/components/wallets/AutoTopUpConfig/AutoTopUpConfig.types';
import { useAddPaymentMethodStep } from '@/composables/useAddPaymentMethodStep';
import { useSaveAutoTopUpConfig } from '@/composables/useSaveAutoTopUpConfig';
import { getChargeError } from '@/components/subscriptions/ChargeOnDemandModal/ChargeOnDemandModal.lib';
import { isOutcomeUnknownAfterError } from '@/utils/paymentOutcome';

const props = defineProps<TopUpModalProps>();
const emit = defineEmits<TopUpModalEmits>();

const { $t } = useIntl();
const { formatOpenBalance } = useWalletBalanceFormat();

const savedAutoTopUpRule = computed(() =>
    toAutoTopUpRule(getActiveAutoTopUpConfig(props.selectedBalanceItem)),
);

const currentBalance = computed(() => formatOpenBalance(props.selectedBalanceItem));

const topUpSubscriptions = computed(() =>
    getTopUpSubscriptions(props.selectedBalanceItem, props.subscriptions ?? []),
);

const selectedSubscriptionId = ref<string | boolean>();

watch(
    topUpSubscriptions,
    (available) => {
        const chosenIsStillOffered = available.some(
            ({ id }) => id === selectedSubscriptionId.value,
        );

        if (!chosenIsStillOffered) {
            selectedSubscriptionId.value = available[0]?.id;
        }
    },
    { immediate: true },
);

const hasSubscriptionChoice = computed(() => topUpSubscriptions.value.length > 1);

const subscriptionOptions = computed(() =>
    topUpSubscriptions.value.map(({ id, name }, index) => ({
        value: id,
        label:
            name ??
            $t(
                {
                    defaultMessage: 'Subscription {number}',
                    description:
                        'Accessible name of a subscription in the top-up modal when it has no name, numbered by its place in the list',
                    id: 'topup_modal.subscriptions.unnamed',
                },
                { number: String(index + 1) },
            ),
    })),
);

const summaryById = computed(() =>
    Object.fromEntries(
        topUpSubscriptions.value.flatMap(({ id, enabledPricingIds }) => {
            const subscription = (props.subscriptions ?? []).find(({ id: it }) => it === id);

            return subscription ? [[id, { subscription, enabledPricingIds }]] : [];
        }),
    ),
);

const balanceItemForSubscription = computed(() => {
    if (!props.selectedBalanceItem || !props.subscriptions?.length) {
        return props.selectedBalanceItem;
    }

    const selected = topUpSubscriptions.value.find(({ id }) => id === selectedSubscriptionId.value);

    if (!selected) {
        return { ...props.selectedBalanceItem, charge_on_demand_pricing_items: [] };
    }

    return withTopUpPricingItemsForSchedules(props.selectedBalanceItem, selected.scheduleIds);
});

const topUpPricingItems = computed(() =>
    getTopUpPricingItems(balanceItemForSubscription.value, props.subscriptions),
);

const {
    paymentMethodOptions,
    hasOptionsHiddenByScope,
    settledOptions,
    isPending: isPaymentMethodOptionsPending,
} = useCustomerPaymentMethodOptions({
    isOpen: computed(() => props.showModal),
    customer: computed(() => props.customer),
});

const step = ref<TopUpModalStep>('TOP_UP');

const hasStoredPaymentMethods = computed(() => (props.paymentMethods ?? []).length > 0);

const hasNoPaymentMethodOptions = computed(
    () => !isPaymentMethodOptionsPending.value && (paymentMethodOptions.value ?? []).length === 0,
);

const isTopUpUnavailable = computed(
    () =>
        step.value === 'TOP_UP' &&
        !hasStoredPaymentMethods.value &&
        hasNoPaymentMethodOptions.value,
);

/** Kept here rather than read off the form, which the customer may touch again. */
const chargedInvoice = ref<Invoice>();

const handlePaymentSuccess = () => {
    leaveAddPaymentMethod();
    emit('payment-success');
};

const {
    paneRef: addPaymentMethodRef,
    isActive: isAddingPaymentMethod,
    isSaving: isSavingPaymentMethod,
    open: openAddPaymentMethod,
    leave: leaveAddPaymentMethod,
    submit: submitPaymentMethod,
} = useAddPaymentMethodStep({ step, name: 'ADD_PAYMENT_METHOD', returnTo: 'TOP_UP' });

const { save: saveRule, isSaving: isSavingRule } = useSaveAutoTopUpConfig();

/** Bumped on every opening, so a rule save still out from the last one cannot land on this one. */
let opening = 0;

const topUpFormRef = ref<InstanceType<typeof TopUpModalForm>>();

const topUpValue = computed(() => topUpFormRef.value?.chargedValue);

const isPending = computed(
    () => isSavingPaymentMethod.value || isSavingRule.value || !!topUpFormRef.value?.isCharging,
);

const { title, subTitle, cancelButtonText, confirmButtonText } = useTopUpModalLabels({
    step,
    currentBalance,
    topUpValue,
});

const topUpError = ref<string>();
/** The charge may have gone through, so the modal offers no second top-up until it is reopened. */
const isTopUpUnconfirmed = ref(false);
/**
 * A refused charge holds until the modal is reopened; a refused preview clears once another option
 * previews priced.
 */
const isTopUpRefused = ref(false);
const isTopUpBlocked = computed(() => isTopUpRefused.value || !!topUpFormRef.value?.isRefused);
const hasAutoTopUpSaveFailed = ref(false);

const autoTopUpSaveError = computed(() =>
    hasAutoTopUpSaveFailed.value
        ? $t({
              defaultMessage:
                  "Your wallet was topped up, but we couldn't save your automatic top-up. You can set it up from your wallet.",
              description:
                  'Error shown on the top-up receipt when the automatic top-up rule set alongside it failed to save',
              id: 'topup_modal.success.auto_top_up_failed',
          })
        : undefined,
);

const handleConfirm = () => {
    if (isAddingPaymentMethod.value) {
        submitPaymentMethod();
        return;
    }

    if (isTopUpUnconfirmed.value || isTopUpBlocked.value) {
        return;
    }

    topUpError.value = undefined;
    void topUpFormRef.value?.submit();
};

const handleTopUpFailure = (error: unknown) => {
    emit('payment-failed', error);

    if (isOutcomeUnknownAfterError(error)) {
        isTopUpUnconfirmed.value = true;
        topUpError.value = $t({
            defaultMessage:
                "We couldn't confirm your top-up. It may still go through, so check your wallet balance before topping up again.",
            description:
                'Error shown in the top-up modal when charging the top-up got no clear answer, so the wallet may still have been topped up',
            id: 'topup_modal.error.charge_unconfirmed',
        });
        return;
    }

    if (isTopUpRefusal(error)) {
        isTopUpRefused.value = true;
        topUpError.value = $t({
            defaultMessage: "This wallet isn't active, so it can't be topped up.",
            description:
                'Error shown in the top-up modal when charging the top-up was refused because the wallet is not active',
            id: 'topup_modal.error.wallet_not_active',
        });
        return;
    }

    topUpError.value =
        getChargeError(error) === 'PAYMENT_FAILED'
            ? $t({
                  defaultMessage: 'Your payment was declined. Try another payment method.',
                  description: 'Error shown in the top-up modal when the payment was declined',
                  id: 'topup_modal.error.payment_declined',
              })
            : $t({
                  defaultMessage: "We couldn't top up your wallet. Please try again.",
                  description: 'Error shown in the top-up modal when charging the top-up failed',
                  id: 'topup_modal.error.charge_failed',
              });
};

/**
 * Billed against the wallet's choose-your-amount item rather than whichever pack was bought — the
 * only kind a rule can charge — on the schedule the top-up was charged on. The money is already
 * taken, so a failed save is reported on the receipt, not raised.
 */
const handleSaveAutoTopUp = async ({
    rule,
    paymentMethodId,
    pricingPlanScheduleId,
}: {
    rule: AutoTopUpRule;
    paymentMethodId: string;
    pricingPlanScheduleId: string;
}) => {
    const savedFor = opening;
    const { saved } = await saveRule(
        toCreateAutoTopUpConfigPayload({
            rule,
            walletBalanceItem: props.selectedBalanceItem,
            chargeTarget: getAutoTopUpChargeTarget(
                undefined,
                topUpPricingItems.value.filter(
                    (item) => item.pricingPlanScheduleId === pricingPlanScheduleId,
                ),
            ),
            paymentMethodId,
        }),
    );

    if (saved) {
        emit('auto-top-up-saved');
        return;
    }

    if (savedFor === opening) {
        hasAutoTopUpSaveFailed.value = true;
    }
};

const handleTopUpSuccess = (invoice: Invoice) => {
    chargedInvoice.value = invoice;
    step.value = 'SUCCESS';
};

/** Reported on the way out, so the balance is not reloaded under a receipt still being read. */
const handleDone = () => {
    if (isPending.value) {
        return;
    }

    emit('confirm');
    emit('close');
};

/**
 * Left a step the gateway was waiting on. The save goes with the dialog, but a top-up charged
 * before it may still have gone through — the customer was told to check their balance, so the
 * host is told to reload it rather than being left showing the one from before.
 */
const handleAbandon = () => {
    if (step.value === 'SUCCESS' || isTopUpUnconfirmed.value) {
        emit('confirm');
    }

    emit('close');
};

const handleCancel = () => {
    if (isPending.value) {
        return;
    }

    if (isAddingPaymentMethod.value) {
        leaveAddPaymentMethod();
        return;
    }

    // The top-up may have gone through, so the balance the customer is told to check is reloaded.
    if (step.value === 'SUCCESS' || isTopUpUnconfirmed.value) {
        handleDone();
        return;
    }

    emit('close');
};

const topUpFormKey = ref(0);

watch(
    () => props.showModal,
    (showModal) => {
        if (!showModal) {
            return;
        }

        opening += 1;
        step.value = 'TOP_UP';
        chargedInvoice.value = undefined;
        topUpError.value = undefined;
        isTopUpUnconfirmed.value = false;
        isTopUpRefused.value = false;
        hasAutoTopUpSaveFailed.value = false;
        topUpFormKey.value += 1;
    },
);
</script>

<template>
    <OnDemandPaymentModalShell
        ref="addPaymentMethodRef"
        :show-modal="showModal"
        :title="title"
        :sub-title="subTitle"
        :cancel-button-text="cancelButtonText"
        :confirm-button-text="confirmButtonText"
        :is-pending="isPending"
        :panes="TOP_UP_MODAL_STEPS"
        :step="step"
        add-payment-method-pane="ADD_PAYMENT_METHOD"
        :customer="customer"
        :payment-method-options="paymentMethodOptions"
        :has-options-hidden-by-scope="hasOptionsHiddenByScope"
        :is-payment-method-options-pending="isPaymentMethodOptionsPending"
        @confirm="handleConfirm"
        @cancel="handleCancel"
        @abandon="handleAbandon"
        @payment-success="handlePaymentSuccess"
        @payment-failed="(error) => $emit('payment-failed', error)"
    >
        <template #TOP_UP>
            <div v-if="hasSubscriptionChoice" class="mb-4">
                <RadioGroupExtended
                    v-model="selectedSubscriptionId"
                    class="sv-top-up-modal__subscription"
                    name="top-up-subscription"
                    direction="column"
                    required
                    :options="subscriptionOptions"
                    :show-radio="false"
                    :label="
                        $t({
                            defaultMessage: 'Subscription to top up',
                            description:
                                'Label above the list of subscriptions a top-up can be charged against, in the top-up modal',
                            id: 'topup_modal.subscriptions.label',
                        })
                    "
                >
                    <template #prefix="{ optionValue }">
                        <SubscriptionSummary
                            v-if="summaryById[String(optionValue)]"
                            class="sv-top-up-modal__subscription-option grow"
                            no-spacing
                            :subscription="summaryById[String(optionValue)].subscription"
                            :enabled-pricing-ids="
                                summaryById[String(optionValue)].enabledPricingIds
                            "
                        />
                    </template>

                    <template #label="{ option }">
                        <span class="sr-only">{{ option.label }}</span>
                    </template>
                </RadioGroupExtended>
            </div>

            <TopUpModalForm
                :key="topUpFormKey"
                ref="topUpFormRef"
                :top-up-pricing-items="topUpPricingItems"
                :payment-methods="paymentMethods"
                :auto-top-up-config="savedAutoTopUpRule"
                :is-new-wallet="!!selectedBalanceItem && !selectedBalanceItem.wallet_id"
                :payment-method-options="settledOptions"
                @add-payment-method="openAddPaymentMethod"
                @success="handleTopUpSuccess"
                @failure="handleTopUpFailure"
                @save-auto-top-up="handleSaveAutoTopUp"
            />

            <ErrorNotification
                v-if="topUpError"
                class="sv-top-up-modal__error sv-error mt-4"
                :title="topUpError"
            />
        </template>

        <template #SUCCESS>
            <ErrorNotification
                v-if="autoTopUpSaveError"
                class="sv-top-up-modal__auto-top-up-error sv-error mb-4"
                :title="autoTopUpSaveError"
            />

            <TopUpModalSuccess v-if="chargedInvoice" :invoice="chargedInvoice" />
        </template>

        <template
            v-if="
                step === 'SUCCESS' ||
                isTopUpUnavailable ||
                (step === 'TOP_UP' && (isTopUpUnconfirmed || isTopUpBlocked))
            "
            #footer
        >
            <div class="flex flex-col gap-2">
                <Button
                    v-if="step === 'SUCCESS'"
                    size="lg"
                    data-testid="done"
                    :loading="isPending"
                    @click="handleDone"
                    >{{ confirmButtonText }}</Button
                >

                <template v-else>
                    <Button size="lg" disabled data-testid="confirm">{{
                        confirmButtonText
                    }}</Button>
                    <Button size="lg" intent="subtle" data-testid="cancel" @click="handleCancel">{{
                        cancelButtonText
                    }}</Button>
                </template>
            </div>
        </template>
    </OnDemandPaymentModalShell>
</template>
