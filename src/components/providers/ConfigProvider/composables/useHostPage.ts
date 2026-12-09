import { computed, inject, type ComputedRef } from 'vue';
import { CONFIG_INJECTION_KEY } from '@/components/providers/ConfigProvider/ConfigProvider.lib';
import type { HostPageContract } from '@/components/providers/ConfigProvider/ConfigProvider.types';

/** What the SDK does to the page where its host has said nothing. */
const DEFAULTS: HostPageContract = { guessCountry: true };

/**
 * What this element may do to the page it is on. Unlike the service URLs beside it, every part of
 * this has a default that is what the SDK did before a host could say otherwise — so a tree
 * without a `ConfigProvider` reads as those defaults rather than failing. Anything that needs the
 * configuration itself asks `useConfig`, which does refuse a missing provider.
 */
export const useHostPage = (): ComputedRef<HostPageContract> => {
    const page = inject(CONFIG_INJECTION_KEY)?.page;
    return page ?? computed(() => DEFAULTS);
};
