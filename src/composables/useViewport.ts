import { inject, onBeforeUnmount, ref, watch } from 'vue';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

/** Tailwind's `sm` breakpoint: at exactly 640px the `sm:` classes apply, so it is no longer mobile. */
const SM_BREAKPOINT = 640;

/**
 * Whether the box the host gives this element is below Tailwind's `sm` breakpoint.
 *
 * It measures the element, not the window. The SDK renders in a shadow root inside whatever box the
 * host gives it, which is often far narrower — the self-serve portal puts a screen beside a brand
 * column — and a media query there would answer for a width the SDK does not have.
 */
export function useViewport() {
    const isMobileViewport = ref(false);
    const host = inject(HOST_ELEMENT_PROVIDER_INJECTION_KEY, null);

    if (!host) return { isMobileViewport };

    const measure = (element: HTMLElement) => {
        const width = element.offsetWidth;

        // A width of 0 is an element that has not been laid out — jsdom reports it for everything —
        // rather than one that is genuinely narrower than a phone.
        if (width > 0) isMobileViewport.value = width < SM_BREAKPOINT;
    };

    // Unavailable in jsdom and in older browsers. Without it the width is still measured once, it
    // just stops following later resizes.
    const observer =
        typeof ResizeObserver === 'undefined'
            ? undefined
            : new ResizeObserver((entries) => {
                  const element = entries[0]?.target;
                  if (element instanceof HTMLElement) measure(element);
              });

    watch(
        host.hostRef,
        (element, previousElement) => {
            if (previousElement) observer?.unobserve(previousElement);
            if (!element) return;

            measure(element);
            observer?.observe(element);
        },
        // `post`, so a later host is measured after the render that put it in place. The first
        // real measurement comes from the observer, which reports once as soon as it observes.
        { immediate: true, flush: 'post' },
    );

    onBeforeUnmount(() => {
        observer?.disconnect();
    });

    return { isMobileViewport };
}
