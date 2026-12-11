<script setup lang="ts">
import { Button, Section, useIntl } from '@solvimon/solvimon-ui';
import { computed, ref } from 'vue';
import type { PaymentMethodsManagementProps } from './PaymentMethodsManagement.types';
import ScreenTitle from '@/components/shared/ScreenTitle/ScreenTitle.vue';
import { ContentWithAsideLayout } from '@/layouts';
import PaymentMethodsList from '@/components/payments/PaymentMethodsList/PaymentMethodsList.vue';
import PaymentMethodForm from '@/public/components/PaymentMethodForm/PaymentMethodForm.vue';
import { useAddPaymentMethodRedirectReturn } from '@/composables/useAddPaymentMethodRedirectReturn';

defineProps<PaymentMethodsManagementProps>();
const emit = defineEmits<{ 'set-default': []; delete: []; added: [] }>();

const { $t } = useIntl();

const showPaymentMethodForm = ref(false);

// Back from a 3DS or bank redirect: only the form can confirm the method, so it opens on its own.
const { isConfirming, settle } = useAddPaymentMethodRedirectReturn({
    open: () => (showPaymentMethodForm.value = true),
});

/** Whether the gateway's confirmation is on screen, waiting for the customer to read it. */
const isShowingConfirmation = ref(false);

/**
 * A method added here needs no confirmation of its own: the customer watched it happen and it
 * appears in the list above, while leaving the spent form open would sit a save button under it
 * with nothing left to save. One authorised at a gateway is the other way round — the confirmation
 * is the first the customer sees of it, a second after the page came back, so it stays up.
 */
const handleAdded = () => {
    if (isConfirming.value) {
        isShowingConfirmation.value = true;
        // The return is answered, so a method added after this one is an ordinary add again.
        settle();
    } else {
        showPaymentMethodForm.value = false;
    }

    emit('added');
};

/**
 * The gateway turned the return down, or the form could not put it through. There is no longer a
 * confirmation on the way, so the button means Cancel again and what the customer adds next closes
 * the form as any other add does.
 */
const handleNotConfirmed = () => settle();

const closePaymentMethodForm = () => {
    showPaymentMethodForm.value = false;
    isShowingConfirmation.value = false;
    settle();
};

/** Cancelling is for a form with something still in it; a stored method is only left behind. */
const closeButtonLabel = computed(() =>
    isShowingConfirmation.value
        ? $t({
              defaultMessage: 'Done',
              id: 'screens.payment_method_management.done_button',
              description:
                  'Button closing the confirmation of a payment method stored at a gateway on the payment method management screen',
          })
        : $t({
              defaultMessage: 'Cancel',
              id: 'screens.payment_method_management.cancel_button',
              description:
                  'Button closing the add payment method form on the payment method management screen',
          }),
);
</script>

<template>
    <ContentWithAsideLayout>
        <template #header>
            <ScreenTitle
                :title="
                    $t({
                        defaultMessage: 'Payment methods',
                        id: 'screens.payment_method_management.title',
                        description: 'The title for the payment method management screen ',
                    })
                "
                :description="
                    $t({
                        defaultMessage:
                            'Add a new payment method or set a default payment method for your payments.',
                        id: 'screens.payment_method_management.description',
                        description:
                            'The descriptive text for the payment method management screen',
                    })
                "
            />
        </template>
        <template #content>
            <Section
                no-border
                no-spacing
                content-background="none"
                :title="
                    $t({
                        defaultMessage: 'Your payment methods',
                        id: 'screens.payment_method_management.list_title',
                        description:
                            'The title above the list of saved payment methods on the payment method management screen',
                    })
                "
            >
                <PaymentMethodsList
                    :payment-methods="paymentMethods"
                    @set-default="emit('set-default')"
                    @delete="emit('delete')"
                />
            </Section>

            <PaymentMethodForm
                v-if="showPaymentMethodForm"
                :customer="customer"
                :payment-method-options="paymentMethodOptions"
                @success="handleAdded"
                @failure="handleNotConfirmed"
            />

            <!-- Under a confirmation this is the screen's only action, the form having retired
                 its own submit button, so it leads rather than sits beside something. -->
            <Button
                v-if="showPaymentMethodForm"
                :intent="isShowingConfirmation ? 'primary' : 'secondary'"
                @click="closePaymentMethodForm"
            >
                {{ closeButtonLabel }}
            </Button>
            <Button v-else intent="secondary" @click="showPaymentMethodForm = true">
                {{
                    $t({
                        defaultMessage: 'Add payment method',
                        id: 'screens.payment_method_management.add_button',
                        description:
                            'Button opening the add payment method form on the payment method management screen',
                    })
                }}
            </Button>
        </template>
    </ContentWithAsideLayout>
</template>
