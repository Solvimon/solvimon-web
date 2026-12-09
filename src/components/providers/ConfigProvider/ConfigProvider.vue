<script setup lang="ts">
import { provide } from 'vue';
import { CONFIG_INJECTION_KEY } from './ConfigProvider.lib';
import type { ConfigProviderProps } from './ConfigProvider.types';
import { getConfig } from '@/config/lib';

const props = defineProps<ConfigProviderProps>();
const config = getConfig(props.environment, props.apiUrls);

provide(CONFIG_INJECTION_KEY, {
    ...config,
    // What the element may do to the page it is on, which only its host can decide.
    page: { returnUrl: props.returnUrl, guessCountry: !props.disableCountryLookup },
});
</script>

<template>
    <slot />
</template>
