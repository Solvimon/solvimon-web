import { computed, inject, type ComputedRef } from 'vue';
import { CONFIG_INJECTION_KEY } from '@/components/providers/ConfigProvider/ConfigProvider.lib';
import type { HostPageContract } from '@/components/providers/ConfigProvider/ConfigProvider.types';

/**
 * What this element may do to the page it is on. Unlike the service URLs beside it, a tree without
 * a `ConfigProvider` reads as an empty contract rather than failing: every part of it is optional,
 * and absent means the SDK does the plain thing. Anything that needs the configuration itself asks
 * `useConfig`, which does refuse a missing provider.
 */
export const useHostPage = (): ComputedRef<HostPageContract> => {
    const page = inject(CONFIG_INJECTION_KEY)?.page;
    return page ?? computed(() => ({}));
};
