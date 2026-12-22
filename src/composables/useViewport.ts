import { inject, ref } from 'vue';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

/**
 * Whether the box the host gives this element is below Tailwind's `sm` breakpoint — see
 * `createHostWidth`, which measures it once for the whole tree.
 *
 * Mounted outside the providers, as a screen is in a spec, there is nothing to measure and nothing
 * renders its narrow layout.
 */
export function useViewport() {
    const host = inject(HOST_ELEMENT_PROVIDER_INJECTION_KEY, null);

    return { isMobileViewport: host?.hostWidth.observe() ?? ref(false) };
}
