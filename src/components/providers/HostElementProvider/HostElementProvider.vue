<script setup lang="ts">
import { getCurrentInstance, provide, ref, onMounted, onUnmounted } from 'vue';
import {
    createHostWidth,
    getCustomElementHost,
    HOST_ELEMENT_PROVIDER_INJECTION_KEY,
} from './HostElementProvider.lib';
import type { HostElementProviderProps } from './HostElementProvider.types';

const { customElementName } = defineProps<HostElementProviderProps>();
const instance = getCurrentInstance();

// Resolved during setup so the providers below can log, dispatch and adopt styles while they
// mount; `onMounted` here runs only after all of them have.
const host = getCustomElementHost(instance);
const hostRef = ref<HTMLElement | null>(host);

// The tag the element is actually registered under, which a host that gave this bundle a
// `tagPrefix` of its own has changed. Every event and log entry names it, and on a page carrying
// two SDK bundles the canonical name would make their elements indistinguishable.
const tagName = host?.tagName.toLowerCase() ?? customElementName;

const hostWidth = createHostWidth(hostRef);

onMounted(() => {
    if (!hostRef.value) {
        const el = instance?.vnode?.el;
        if (el && typeof el === 'object' && el instanceof Node) {
            const root = el.getRootNode();
            hostRef.value =
                root instanceof ShadowRoot ? getHtmlHost(root) : (el.parentElement ?? null);
        }
    }

    // The components below asked while they were setting up, before the host was resolved here.
    hostWidth.refresh();
});

onUnmounted(() => {
    hostWidth.stop();
    hostRef.value = null;
});

provide(HOST_ELEMENT_PROVIDER_INJECTION_KEY, { hostRef, customElementName: tagName, hostWidth });

function getHtmlHost(root: ShadowRoot): HTMLElement | null {
    return root.host instanceof HTMLElement ? root.host : null;
}
</script>

<template>
    <slot />
</template>
