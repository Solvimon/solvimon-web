<script setup lang="ts">
import type { SolvimonSubscriptionSchedulesEntryProps } from './SubscriptionSchedules.entry.types';
import SubscriptionSchedules from './SubscriptionSchedules.vue';
import SubscriptionSchedulesEntryView from './SubscriptionSchedules.entry.view.vue';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';

const componentName = getComponentName('subscription-schedules');

const props = defineProps<SolvimonSubscriptionSchedulesEntryProps>();
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="{ action: 'pricing_plan_subscription.view' }"
        :required-configuration="{ subscriptionId: configuration?.subscriptionId }"
    >
        <SubscriptionSchedulesEntryView :key="configuration.subscriptionId" v-bind="props">
            <template #default="{ schedulesData }">
                <SubscriptionSchedules v-if="schedulesData" :schedules-data="schedulesData" />
            </template>
        </SubscriptionSchedulesEntryView>
    </EntryProvider>
</template>
