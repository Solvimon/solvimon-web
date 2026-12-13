<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, provide, ref, shallowRef } from 'vue';
import {
    acquirePortalScope,
    getPolicyReadKey,
    isScopedPortal,
    PORTAL_SCOPE_INJECTION_KEY,
    PortalUrlMismatchError,
    readPortalScope,
    releasePortalScope,
    toFailedState,
    type PortalScopeState,
} from './PortalScopeProvider.lib';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';
import { createPortalUrlsService, type PortalUrlRead } from '@/services/portalUrls';
import { getPortalUrlScope } from '@/scopes';
import { injectOrThrow } from '@/utils/component';

// Only an element whose portal_url could not be read for now needs it.
const PortalLinkUnverified = defineAsyncComponent(
    () => import('@/components/shared/PortalLinkUnverified.vue'),
);

const portal = injectOrThrow(PORTAL_INJECTION_KEY, 'PortalProvider');

// PortalProvider and AuthProvider remount the tree below for another portal object or token, so the
// portal_url this element reads is fixed for its lifetime.
const portalObject = portal.value;

/**
 * A policy cannot change after the portal_url is created, so one the host passed in is the
 * effective policy. A portal object without one (read before policies, or built by hand) is
 * read from the API.
 */
function initialState(): PortalScopeState {
    if (!isScopedPortal(portalObject)) return { state: 'ready', policy: undefined };
    const supplied = getPortalUrlScope(portalObject);
    return supplied ? { state: 'ready', policy: supplied } : { state: 'loading' };
}

const scopeState = shallowRef<PortalScopeState>(initialState());
const isReading = ref(false);

async function read(readKey: string, getPortalUrl: (id: string) => Promise<PortalUrlRead>) {
    isReading.value = true;
    scopeState.value = { state: 'loading' };
    try {
        const policy = await readPortalScope(readKey, async () => {
            const portalUrl = await getPortalUrl(portalObject.id);
            // The answer must be the portal_url this element was given, or its policy is not ours.
            if (portalUrl.id !== portalObject.id || portalUrl.type !== portalObject.type) {
                throw new PortalUrlMismatchError();
            }
            return portalUrl;
        });
        scopeState.value = { state: 'ready', policy };
    } catch (error) {
        scopeState.value = toFailedState(error);
    } finally {
        isReading.value = false;
    }
}

// Set up only when the policy has to be read, so an element given its policy makes no request.
let retry = () => {};
if (scopeState.value.state === 'loading') {
    const readKey = getPolicyReadKey(portalObject.id, useConfig().apiUrls.transaction);
    const { getPortalUrl } = createPortalUrlsService();
    acquirePortalScope(readKey);
    onBeforeUnmount(() => releasePortalScope(readKey));
    retry = () => {
        if (!isReading.value) void read(readKey, getPortalUrl);
    };
    retry();
}

const policy = computed(() =>
    scopeState.value.state === 'ready' ? scopeState.value.policy : undefined,
);
provide(PORTAL_SCOPE_INJECTION_KEY, policy);
</script>

<template>
    <slot v-if="scopeState.state === 'ready'" />
    <!-- Shown as a portal_url that cannot be used: no part of the element is open to it. -->
    <slot v-else-if="scopeState.state === 'denied'" name="unavailable" />
    <PortalLinkUnverified v-else-if="scopeState.state === 'unavailable'" @retry="retry" />
</template>
