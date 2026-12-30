<script setup lang="ts">
import { computed } from 'vue';
import type { SolvimonPaymentMethodFormEntryProps } from './PaymentMethodForm.entry.types';
import PaymentMethodFormEntryView from './PaymentMethodForm.entry.view.vue';
import PaymentMethodForm from './PaymentMethodForm.vue';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';
import type { PortalScopeCheck } from '@/scopes/portalScope.types';

const componentName = getComponentName('payment-method-form');

const props = defineProps<SolvimonPaymentMethodFormEntryProps>();

/** A payment is authorized and stores nothing; without a payment the method is tokenized. */
const requiredScope = computed<PortalScopeCheck>(() =>
    props.configuration?.mode === 'payment'
        ? {
              all: [
                  { action: 'customer.view' },
                  { action: 'payment.view_method_options' },
                  { action: 'payment.authorize', contextType: 'PAY_INVOICE' },
              ],
          }
        : ACTION_REQUEST_SCOPE_CHECKS['add-payment-method'],
);
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="requiredScope"
        :required-configuration="
            configuration?.mode === 'payment'
                ? { invoiceId: configuration.invoiceId, amount: configuration.amount }
                : {}
        "
    >
        <PaymentMethodFormEntryView v-bind="props">
            <template #default="{ customer, paymentMethodOptions, isLoading }">
                <PaymentMethodForm
                    v-if="customer"
                    :customer="customer"
                    :payment-method-options="paymentMethodOptions.paymentMethodOptions.value"
                    :has-options-hidden-by-scope="
                        paymentMethodOptions.hasOptionsHiddenByScope.value
                    "
                    :configuration="configuration"
                    :is-loading="isLoading"
                />
            </template>
        </PaymentMethodFormEntryView>
    </EntryProvider>
</template>
