<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import type {
    AddPaymentMethodPaneEmits,
    AddPaymentMethodPaneProps,
} from './AddPaymentMethodPane.types';
import type PaymentMethodFormComponent from '@/public/components/PaymentMethodForm/PaymentMethodForm.vue';
import type { PaymentMethodFormSetupConfiguration } from '@/public/components/PaymentMethodForm/PaymentMethodForm.types';

const PaymentMethodForm = defineAsyncComponent(() =>
    import('@/public/components/PaymentMethodForm/PaymentMethodForm.vue').then((m) => m.default),
);

const props = defineProps<AddPaymentMethodPaneProps>();
const emit = defineEmits<AddPaymentMethodPaneEmits>();

/**
 * Adding a method here only stores it — whatever the host is charging is charged separately, against
 * the method chosen afterwards — so the form runs the tokenization flow rather than taking a payment.
 */
const configuration = computed<PaymentMethodFormSetupConfiguration>(() => ({ mode: 'setup' }));

/**
 * Built the first time the pane is shown and kept from then on. A host that slides between panes keeps
 * them all mounted, and the form starts up a payment gateway — not worth doing for a customer who
 * never comes here.
 */
const hasEverBeenActive = ref(false);

/**
 * Rebuilds the form. The gateway swaps its fields for a confirmation once a method is stored and
 * offers no way back, so a pane returned to after a success would otherwise still be showing it.
 */
const formKey = ref(0);
const hasStoredAMethod = ref(false);

watch(
    () => props.isActive,
    (isActive) => {
        hasEverBeenActive.value = hasEverBeenActive.value || !!isActive;

        // Only a finished form is replaced; a half-filled one is what the customer left behind.
        if (isActive && hasStoredAMethod.value) {
            hasStoredAMethod.value = false;
            formKey.value += 1;
        }
    },
    { immediate: true },
);

const handleSuccess = () => {
    hasStoredAMethod.value = true;
    emit('success');
};

const formRef = ref<InstanceType<typeof PaymentMethodFormComponent>>();

defineExpose({
    /** Submits the form, for a host whose own chrome owns the button — a modal footer, say. */
    submit: () => formRef.value?.submit(),
    /**
     * Whether the gateway is working on it, so the host can show it and hold everything else. Read
     * through the pane being on screen: a form left behind on another pane is not what is pending.
     */
    isSaving: computed(() => !!props.isActive && !!formRef.value?.isPaymentPending),
    /**
     * Whether the gateway has handed the customer something to do inside the form — a 3DS
     * challenge, a QR code. A host that owns the chrome around this pane stands back for it: its
     * cover would put the challenge out of reach, and its actions would be refused until the
     * challenge is answered. Gated on `isActive` for the reason `isSaving` is.
     */
    isAwaitingCustomer: computed(() => !!props.isActive && !!formRef.value?.isAwaitingCustomer),
    /**
     * Whether the form below is through, so a host that owns the footer can retire its Save: under
     * the gateway's confirmation there is nothing left to save.
     */
    isCompleted: computed(() => !!props.isActive && !!formRef.value?.isCompleted),
});
</script>

<template>
    <PaymentMethodForm
        v-if="customer && hasEverBeenActive"
        :key="formKey"
        ref="formRef"
        class="sv-add-payment-method-pane"
        hide-submit-button
        :customer="customer"
        :payment-method-options="paymentMethodOptions ?? []"
        :has-options-hidden-by-scope="hasOptionsHiddenByScope"
        :is-loading="isLoading"
        :configuration="configuration"
        @success="handleSuccess"
        @failure="(error) => $emit('failure', error)"
    />
</template>
