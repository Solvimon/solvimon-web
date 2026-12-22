import { ref, type ComponentInternalInstance, type InjectionKey, type Ref } from 'vue';
import type { SolvimonEventMap } from '@/public/core/events.types';

export interface HostElementContext {
    /**
     * The host element for the current component tree (custom element or mount container).
     */
    hostRef: Ref<HTMLElement | null>;
    /**
     * The component name (custom element name) for this tree, from ConfigProvider.
     */
    customElementName: string;
    /**
     * How wide the host element is, for the components that render a narrow layout of their own.
     */
    hostWidth: HostWidth;
}

/** Tailwind's `sm` breakpoint: at exactly 640px the `sm:` classes apply, so it is no longer mobile. */
const SM_BREAKPOINT = 640;

export interface HostWidth {
    /** Starts measuring if nothing has yet, and reports whether the host box is below `sm`. */
    observe: () => Ref<boolean>;
    /** Measures again, for a host element that was not in place when it was first asked for. */
    refresh: () => void;
    stop: () => void;
}

/**
 * Tracks whether the box the host gives this element is below Tailwind's `sm` breakpoint.
 *
 * It measures the element, not the window. The SDK renders in a shadow root inside whatever box the
 * host gives it, which is often far narrower — the self-serve portal puts a screen beside a brand
 * column — and a media query there would answer for a width the SDK does not have.
 *
 * One of these per element tree rather than one per component that asks, and it observes nothing
 * until the first of them does: most entries have no narrow layout to switch to.
 */
export function createHostWidth(hostRef: Ref<HTMLElement | null>): HostWidth {
    const isMobileViewport = ref(false);
    let observer: ResizeObserver | undefined;
    let wanted = false;

    const measure = (element: HTMLElement) => {
        const width = element.offsetWidth;

        // A width of 0 is an element that has not been laid out — jsdom reports it for everything —
        // rather than one that is genuinely narrower than a phone.
        if (width > 0) isMobileViewport.value = width < SM_BREAKPOINT;
    };

    const attach = () => {
        const element = hostRef.value;
        if (!wanted || !element) return;

        measure(element);

        // Unavailable in jsdom and in older browsers. Without it the width is still measured once,
        // it just stops following later resizes.
        if (typeof ResizeObserver === 'undefined') return;

        observer ??= new ResizeObserver((entries) => {
            const observed = entries[0]?.target;
            if (observed instanceof HTMLElement) measure(observed);
        });

        observer.disconnect();
        observer.observe(element);
    };

    return {
        observe: () => {
            wanted = true;
            attach();
            return isMobileViewport;
        },
        refresh: attach,
        stop: () => observer?.disconnect(),
    };
}

export const HOST_ELEMENT_PROVIDER_INJECTION_KEY: InjectionKey<HostElementContext> =
    Symbol('hostElement');

/**
 * The element a `defineCustomElement` tree renders into. Vue sets `ce` on the tree's root instance
 * only, which is why `useHost()` returns nothing below the entry component.
 */
export function getCustomElementHost(
    instance: ComponentInternalInstance | null,
): HTMLElement | null {
    const root = instance?.root;
    const host = root && 'ce' in root ? root.ce : undefined;

    return host instanceof HTMLElement ? host : null;
}

/**
 * Dispatches an SDK event on `host`: one of `SolvimonEventMap`, with the detail it declares. Every
 * SDK event bubbles and crosses the shadow root, so one listener on a container hears every element
 * inside it. Only the two events that end on a redirect are cancelable — the payment that succeeded
 * and the checkout session found already complete — since only they have a default action a host
 * could stop. Without a host there is no one to tell, and it dispatches nothing.
 *
 * @returns `false` when a listener cancelled the event.
 */
export function dispatchHostEvent<K extends keyof SolvimonEventMap>(
    host: HTMLElement | null | undefined,
    name: K,
    detail: SolvimonEventMap[K]['detail'],
): boolean {
    const cancelable =
        name === 'solvimon-payment-succeeded' || name === 'solvimon-checkout-session-completed';

    return (
        host?.dispatchEvent(
            new CustomEvent(name, { detail, bubbles: true, composed: true, cancelable }),
        ) ?? true
    );
}
