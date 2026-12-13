<script setup lang="ts">
import SubscriptionManagement from './SubscriptionManagement.vue';
import type { SolvimonSubscriptionManagementEntryProps } from './SubscriptionManagement.entry.types';
import { ACTION_REQUEST_REQUIREMENTS } from '@/scopes/portalScopeRequirements';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('subscription-management');

defineProps<SolvimonSubscriptionManagementEntryProps>();

const manageSubscriptionScope = ACTION_REQUEST_REQUIREMENTS['manage-subscription'];
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="manageSubscriptionScope"
        :required-configuration="{ subscriptionId: configuration?.subscriptionId }"
    >
        <SubscriptionManagement
            :key="configuration.subscriptionId"
            :configuration="configuration"
            :avatar="branding?.emblem?.public_url ?? undefined"
        />
    </EntryProvider>
</template>
