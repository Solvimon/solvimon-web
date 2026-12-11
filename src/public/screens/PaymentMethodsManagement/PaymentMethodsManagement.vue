<script setup lang="ts">
import { Button, Section, useIntl } from '@solvimon/solvimon-ui';
import { ref } from 'vue';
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
useAddPaymentMethodRedirectReturn({ open: () => (showPaymentMethodForm.value = true) });

/**
 * The new method appears in the list above, which is confirmation enough. Leaving the spent form
 * open would sit a save button under it with nothing left to save.
 */
const handleAdded = () => {
    showPaymentMethodForm.value = false;
    emit('added');
};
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
            />

            <template v-if="showPaymentMethodForm">
                <Button intent="secondary" @click="showPaymentMethodForm = false">
                    {{
                        $t({
                            defaultMessage: 'Cancel',
                            id: 'screens.payment_method_management.cancel_button',
                            description:
                                'Button closing the add payment method form on the payment method management screen',
                        })
                    }}
                </Button>
            </template>
            <template v-else>
                <Button intent="secondary" @click="showPaymentMethodForm = true">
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
        </template>
    </ContentWithAsideLayout>
</template>
