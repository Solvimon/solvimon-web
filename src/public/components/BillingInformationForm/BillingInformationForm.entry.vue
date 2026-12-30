<script setup lang="ts">
import BillingInformationForm from './BillingInformationForm.vue';
import BillingInformationFormEntryView from './BillingInformationForm.entry.view.vue';
import type { SolvimonBillingInformationFormEntryProps } from './BillingInformationForm.entry.types';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';

const componentName = getComponentName('billing-information-form');

defineProps<SolvimonBillingInformationFormEntryProps>();

const editBillingInformationScope = ACTION_REQUEST_SCOPE_CHECKS['edit-billing-information'];
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="editBillingInformationScope"
    >
        <BillingInformationFormEntryView v-bind="$props">
            <template #default="{ customer, updateCustomer, isLoading, apiError }">
                <BillingInformationForm
                    v-if="customer"
                    :customer="customer"
                    :is-loading="isLoading"
                    :update-customer="({ payload }) => updateCustomer.execute(payload)"
                    :api-error="apiError"
                />
            </template>
        </BillingInformationFormEntryView>
    </EntryProvider>
</template>
