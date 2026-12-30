<script setup lang="ts">
import type { PaymentMethodOptionsResponse } from '@solvimon/solvimon-types';
import { computed, ref } from 'vue';
import { Button, ErrorNotification, Modal, useIntl } from '@solvimon/solvimon-ui';
import type {
    AddPaymentMethodModalEmits,
    AddPaymentMethodModalProps,
} from './AddPaymentMethodModal.types';
import AddPaymentMethodPane from '@/components/payments/AddPaymentMethodPane/AddPaymentMethodPane.vue';
import { useCustomerPaymentMethodOptions } from '@/composables/useCustomerPaymentMethodOptions';
import { useStoredPaymentMethodDoneLabel } from '@/composables/useStoredPaymentMethodDoneLabel';
import { useAddPaymentMethodPaneChrome } from '@/composables/useAddPaymentMethodPaneChrome';

const props = defineProps<AddPaymentMethodModalProps>();
const emit = defineEmits<AddPaymentMethodModalEmits>();

const { $t } = useIntl();

const paneRef = ref<InstanceType<typeof AddPaymentMethodPane>>();
const { isAwaitingCustomer, isSaving, isCovered } = useAddPaymentMethodPaneChrome(paneRef);
/** The form below is through: the method is stored, so there is nothing left to save or cancel. */
const isCompleted = computed(() => !!paneRef.value?.isCompleted);

const doneLabel = useStoredPaymentMethodDoneLabel();

/** The same wording the modal gives the dialog, for the one action a challenge leaves standing. */
const cancelLabel = computed(() =>
    $t({
        defaultMessage: 'Cancel',
        id: 'add_payment_method_modal.cancel_button.label',
        description: 'Label of the button that closes the modal without storing a method',
    }),
);

const hasOptionsLoadFailed = ref(false);

const { settledOptions, optionsHiddenByScope, isPending } = useCustomerPaymentMethodOptions({
    isOpen: computed(() => props.showModal),
    customer: computed(() => props.customer),
    subscriptionId: computed(() => props.subscription?.id),
    onError: () => {
        hasOptionsLoadFailed.value = true;
    },
});

/** Only the ways the subscription can be paid; without one, whatever the customer can store. */
const forSubscription = (options: PaymentMethodOptionsResponse) => {
    const acceptorIds = props.subscription?.payment_acceptor_ids;

    return acceptorIds
        ? options.filter(({ payment_acceptor }) => acceptorIds.includes(payment_acceptor.id))
        : options;
};

const paymentMethodOptions = computed(
    () => settledOptions.value && forSubscription(settledOptions.value),
);
const hasOptionsHiddenByScope = computed(
    () => forSubscription(optionsHiddenByScope.value).length > 0,
);

/** The gateway owns a save once it is out, so the customer cannot leave it half done. */
const handleClose = () => {
    // A save the gateway owns is not the customer's to drop — unless it is waiting on them, when
    // this is the only way out of a challenge it never answers for. Which is `isCovered`: the
    // dialog refuses to close for exactly as long as it covers itself.
    if (isCovered.value) return;

    hasOptionsLoadFailed.value = false;
    emit('close');
};
</script>

<template>
    <Modal
        no-click-away
        :no-backdrop-close="isSaving"
        :no-close-button="isAwaitingCustomer"
        :show-modal="showModal"
        size="lg"
        :title="
            $t({
                defaultMessage: 'Add payment method',
                id: 'add_payment_method_modal.title',
                description: 'Title of the modal that stores a new payment method',
            })
        "
        :sub-title="
            subTitle ??
            $t({
                defaultMessage: 'Add a new payment method.',
                id: 'add_payment_method_modal.subtitle',
                description:
                    'Shown under the title of the modal that stores a new payment method, when the host says nothing about what it is for',
            })
        "
        :confirm-button-text="
            $t({
                defaultMessage: 'Save payment method',
                id: 'add_payment_method_modal.save_button.label',
                description: 'Label of the button that stores the new payment method',
            })
        "
        :cancel-button-text="cancelLabel"
        :is-loading="isCovered"
        @confirm="paneRef?.submit()"
        @close="handleClose"
    >
        <template #body>
            <div class="sv-add-payment-method-modal grid grid-cols-1 gap-4 pb-4">
                <ErrorNotification
                    v-if="hasOptionsLoadFailed"
                    class="sv-add-payment-method-modal__options-error sv-error"
                    :title="
                        $t({
                            defaultMessage:
                                'We couldn\'t load the ways to add a payment method. Please try again.',
                            id: 'add_payment_method_modal.options_error',
                            description:
                                'Error shown in the modal that stores a new payment method when the ways to pay cannot be loaded',
                        })
                    "
                />

                <AddPaymentMethodPane
                    v-else
                    ref="paneRef"
                    :customer="customer"
                    :payment-method-options="paymentMethodOptions"
                    :has-options-hidden-by-scope="hasOptionsHiddenByScope"
                    :is-loading="isPending"
                    :is-active="showModal"
                    @success="emit('stored')"
                    @failure="(error) => emit('payment-failed', error)"
                />
            </div>
        </template>

        <!--
            The method is stored, so the footer offers leaving it rather than saving it again — and
            while the gateway waits on the customer it offers one way out instead of a Save that
            would be refused. Never nothing: a footer that renders no element is not an empty
            footer, and the modal draws its own pair in its place.
        -->
        <template v-if="isCompleted || isAwaitingCustomer" #footer>
            <!-- Sized as the pair it stands in for, so the footer keeps its height either way. -->
            <Button
                v-if="isCompleted"
                size="md"
                intent="primary"
                class="sv-action sv-action--primary sv-action--full-width sv-add-payment-method-modal__done w-full"
                @click="handleClose"
                >{{ doneLabel }}</Button
            >
            <Button
                v-else
                size="md"
                intent="secondary"
                class="sv-action sv-action--secondary sv-action--full-width sv-add-payment-method-modal__abandon w-full"
                @click="handleClose"
                >{{ cancelLabel }}</Button
            >
        </template>
    </Modal>
</template>
