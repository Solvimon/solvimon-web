import { inject } from 'vue';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import {
    getGrantedFields,
    getListableSubscriptionStatuses,
    getPortalObjectScope,
    isGranted,
    isRequestGranted,
} from '@/scopes/portalScope';
import type {
    PortalScopeAction,
    PortalScopeCheck,
    PortalScopeEditAction,
    PortalScopeRequest,
} from '@/scopes/portalScope.types';

/** Without a scope every check passes: the API enforces it either way. */
export function usePortalScope() {
    const portal = inject(PORTAL_INJECTION_KEY, undefined);
    // Read once: the API never changes the scope of an existing portal_url, and another token remounts
    // every caller.
    const scope = getPortalObjectScope(portal?.value);

    return {
        isGranted: (check: PortalScopeCheck) => isGranted(scope, check),
        isRequestGranted: (action: PortalScopeAction, request: PortalScopeRequest) =>
            isRequestGranted(scope, action, request),
        getListableSubscriptionStatuses: () => getListableSubscriptionStatuses(scope),
        getGrantedFields: (action: PortalScopeEditAction) => getGrantedFields(scope, action),
    };
}
