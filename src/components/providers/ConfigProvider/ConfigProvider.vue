<script setup lang="ts">
import { computed, provide } from 'vue';
import { CONFIG_INJECTION_KEY } from './ConfigProvider.lib';
import type { ConfigProviderProps } from './ConfigProvider.types';
import { readHostPage } from './hostPage';
import { getConfig } from '@/config/lib';

const props = defineProps<ConfigProviderProps>();
const config = getConfig(props.environment, props.apiUrls);

// What the element may do to the page it is on, which only its host can decide. Computed, so a
// host that changes either keeps the element it is on rather than having it mount again.
const page = computed(() => readHostPage(props));

provide(CONFIG_INJECTION_KEY, { ...config, page });
</script>

<template>
    <slot />
</template>
