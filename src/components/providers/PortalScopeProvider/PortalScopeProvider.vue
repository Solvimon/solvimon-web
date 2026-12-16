<script setup lang="ts">
import { computed, watch } from 'vue';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import { isGranted, resolveScope } from '@/scopes/portalScope';
import type { PortalScopeRequirement } from '@/scopes/portalScope.types';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import { injectOrThrow } from '@/utils/component';

const props = defineProps<{
    /** What the element's main content needs; unmet, the element shows the portal as unavailable. */
    requiredScope?: PortalScopeRequirement;
}>();

const portal = injectOrThrow(PORTAL_INJECTION_KEY, 'PortalProvider');
const logger = useLogger();

const isRequirementMet = computed(
    () => !props.requiredScope || isGranted(resolveScope(portal.value), props.requiredScope),
);

watch(
    isRequirementMet,
    (isMet) => {
        if (isMet) return;
        logger.warn('PORTAL_SCOPE_DENIED', 'The portal_url scope does not allow this element', {
            portalUrlId: portal.value.id,
            requiredScope: props.requiredScope,
        });
    },
    { immediate: true },
);
</script>

<template>
    <slot v-if="isRequirementMet" />
    <!-- Shown as a portal_url that cannot be used: no part of the element is open to it. -->
    <slot v-else name="unavailable" />
</template>
