<script setup lang="ts">
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import { usePortalScope } from '@/composables/usePortalScope';
import type { PortalScopeCheck } from '@/scopes/portalScope.types';

const props = defineProps<{
    requiredScope?: PortalScopeCheck;
}>();

const logger = useLogger();
const { isGranted } = usePortalScope();
const isRequiredScopeGranted = !props.requiredScope || isGranted(props.requiredScope);

if (!isRequiredScopeGranted) {
    logger.warn('PORTAL_SCOPE_DENIED', 'The portal_url scope does not allow this element', {
        requiredScope: props.requiredScope,
    });
}
</script>

<template>
    <slot v-if="isRequiredScopeGranted" />
    <slot v-else name="unavailable" />
</template>
