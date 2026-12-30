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
    // Read once: a portal_url's scope never changes, and another token remounts every caller.
    const scope = getPortalObjectScope(portal?.value);

    return {
        isGranted: (check: PortalScopeCheck) => isGranted(scope, check),
        isRequestGranted: (action: PortalScopeAction, request: PortalScopeRequest) =>
            isRequestGranted(scope, action, request),
        getListableSubscriptionStatuses: () => getListableSubscriptionStatuses(scope),
        getGrantedFields: <A extends PortalScopeEditAction>(action: A) =>
            getGrantedFields(scope, action),
    };
}
