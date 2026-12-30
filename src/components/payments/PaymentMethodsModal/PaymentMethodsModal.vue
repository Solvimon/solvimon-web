<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Button, Icon, Section, Typography, useIntl } from '@solvimon/solvimon-ui';
import {
    PAYMENT_METHODS_MODAL_STEPS,
    type PaymentMethodsModalEmits,
    type PaymentMethodsModalProps,
    type PaymentMethodsModalStep,
} from './PaymentMethodsModal.types';
import OnDemandPaymentModalShell from '@/components/payments/OnDemandPaymentModalShell/OnDemandPaymentModalShell.vue';
import PaymentMethodsList from '@/components/payments/PaymentMethodsList/PaymentMethodsList.vue';
import { useAddPaymentMethodStep } from '@/composables/useAddPaymentMethodStep';
import { useCustomerPaymentMethodOptions } from '@/composables/useCustomerPaymentMethodOptions';
import { usePortalScope } from '@/composables/usePortalScope';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';

const props = withDefaults(defineProps<PaymentMethodsModalProps>(), {
    closeOnSuccess: true,
});
const emit = defineEmits<PaymentMethodsModalEmits>();

const { $t } = useIntl();

const mayAddPaymentMethod = usePortalScope().isGranted(
    ACTION_REQUEST_SCOPE_CHECKS['add-payment-method'],
);

const step = ref<PaymentMethodsModalStep>('LIST');
/** The step the modal opened on, which is where closing it is one step back. */
const openedAt = ref<PaymentMethodsModalStep>('LIST');

const {
    settledOptions,
    hasOptionsHiddenByScope: hasLookedUpOptionsHiddenByScope,
    isPending: isPaymentMethodOptionsPending,
    hasNoOptions,
} = useCustomerPaymentMethodOptions({
    isOpen: computed(() => props.showModal && !props.paymentMethodOptions),
    customer: computed(() => props.customer),
});

const paymentMethodOptions = computed(() => props.paymentMethodOptions ?? settledOptions.value);
const hasOptionsHiddenByScope = computed(() =>
    props.paymentMethodOptions
        ? props.hasOptionsHiddenByScope
        : hasLookedUpOptionsHiddenByScope.value,
);
const isOptionsPending = computed(
    () => !props.paymentMethodOptions && isPaymentMethodOptionsPending.value,
);

const hasNoPaymentMethodOptions = computed(() =>
    props.paymentMethodOptions ? props.paymentMethodOptions.length === 0 : hasNoOptions.value,
);

const {
    paneRef: addPaymentMethodRef,
    isActive: isAddingPaymentMethod,
    isSaving,
    open: openAddPaymentMethod,
    leave: leaveAddPaymentMethod,
    submit: submitPaymentMethod,
} = useAddPaymentMethodStep({ step, name: 'ADD_PAYMENT_METHOD', returnTo: 'LIST' });

watch(
    () => props.showModal,
    (isShown) => {
        if (!isShown) return;

        openedAt.value = props.start ?? 'LIST';
        step.value = openedAt.value;
    },
    { immediate: true },
);

const handleConfirm = () => {
    if (isAddingPaymentMethod.value) submitPaymentMethod();
};

const handleCancel = () => {
    if (isSaving.value) return;

    if (isAddingPaymentMethod.value && openedAt.value === 'LIST') {
        leaveAddPaymentMethod();
        return;
    }

    emit('close');
};

/** Back to the list, where the new method shows, unless the modal was opened for just adding it. */
const handlePaymentSuccess = () => {
    // Read before the host hears of the method: what it settles on hearing must not decide what
    // this same success does here.
    const closes = props.closeOnSuccess;

    emit('changed');
    emit('stored');

    if (openedAt.value === 'ADD_PAYMENT_METHOD' && closes) {
        emit('close');
        return;
    }

    // The list is now where the modal stands, so adding another method from it steps back here
    // rather than closing, as it does for a modal that opened on the list.
    openedAt.value = 'LIST';
    leaveAddPaymentMethod();
};

const title = computed(() =>
    isAddingPaymentMethod.value
        ? $t({
              defaultMessage: 'Add payment method',
              id: 'payment_methods_modal.add.title',
              description: 'Title of the payment methods modal while a payment method is added',
          })
        : $t({
              defaultMessage: 'Payment methods',
              id: 'payment_methods_modal.title',
              description: "Title of the modal that lists the customer's payment methods",
          }),
);

const subTitle = computed(() =>
    isAddingPaymentMethod.value
        ? $t({
              defaultMessage: 'Add a payment method to pay your invoices with.',
              id: 'payment_methods_modal.add.subtitle',
              description: 'Subtitle of the payment methods modal while a payment method is added',
          })
        : $t({
              defaultMessage: 'Set your default payment method, or add or delete one.',
              id: 'payment_methods_modal.subtitle',
              description: "Subtitle of the modal that lists the customer's payment methods",
          }),
);

const confirmButtonText = computed(() =>
    $t({
        defaultMessage: 'Save payment method',
        id: 'payment_methods_modal.save_button.label',
        description: 'Label of the button that stores the payment method being added',
    }),
);

// Named for what it does: while adding from the list it steps back rather than closing.
const cancelButtonText = computed(() =>
    isAddingPaymentMethod.value && openedAt.value === 'LIST'
        ? $t({
              defaultMessage: 'Back',
              id: 'payment_methods_modal.back_button.label',
              description:
                  'Label of the button that leaves adding a payment method for the list of payment methods',
          })
        : $t({
              defaultMessage: 'Close',
              id: 'payment_methods_modal.close_button.label',
              description: 'Label of the button that closes the payment methods modal',
          }),
);
</script>

<template>
    <OnDemandPaymentModalShell
        ref="addPaymentMethodRef"
        class="sv-payment-methods-modal"
        :show-modal="showModal"
        :title="title"
        :sub-title="subTitle"
        :cancel-button-text="cancelButtonText"
        :confirm-button-text="confirmButtonText"
        :is-pending="isSaving"
        :panes="PAYMENT_METHODS_MODAL_STEPS"
        :step="step"
        add-payment-method-pane="ADD_PAYMENT_METHOD"
        :no-bottom-spacing="!isAddingPaymentMethod"
        :customer="customer"
        :payment-method-options="paymentMethodOptions"
        :has-options-hidden-by-scope="hasOptionsHiddenByScope"
        :is-payment-method-options-pending="isOptionsPending"
        @confirm="handleConfirm"
        @cancel="handleCancel"
        @abandon="emit('close')"
        @payment-success="handlePaymentSuccess"
        @payment-failed="(error) => emit('payment-failed', error)"
    >
        <template #LIST>
            <div class="grid grid-cols-1 gap-2 pt-2">
                <Section
                    v-if="paymentMethods.length === 0 && !isPaymentMethodsPending"
                    class="sv-empty-state sv-payment-methods-modal__empty"
                >
                    <Typography variant="body-sm" color="subtle" no-spacing>{{
                        $t({
                            defaultMessage: 'You have no payment methods yet.',
                            id: 'payment_methods_modal.empty_text',
                            description:
                                'Shown in the payment methods modal when the customer has no payment methods',
                        })
                    }}</Typography>
                </Section>
                <PaymentMethodsList
                    :payment-methods="paymentMethods"
                    @set-default="emit('changed')"
                    @delete="emit('changed')"
                />
                <button
                    v-if="mayAddPaymentMethod && !hasNoPaymentMethodOptions"
                    type="button"
                    class="sv-action sv-action--link sv-payment-methods-modal__add inline-flex w-fit items-center gap-1 rounded text-sm text-primary-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
                    @click="openAddPaymentMethod"
                >
                    <Icon icon="add" size="xs" />
                    {{
                        $t({
                            defaultMessage: 'Add a new payment method',
                            id: 'payment_methods_modal.add_button.label',
                            description:
                                'Label of the button in the payment methods modal that adds a payment method',
                        })
                    }}
                </button>
            </div>
        </template>

        <!-- The list has nothing to confirm, so it closes with one button rather than two. -->
        <template v-if="!isAddingPaymentMethod" #footer>
            <Button
                size="lg"
                intent="secondary"
                class="sv-action sv-action--secondary sv-payment-methods-modal__close w-full"
                @click="handleCancel"
                >{{ cancelButtonText }}</Button
            >
        </template>
    </OnDemandPaymentModalShell>
</template>
