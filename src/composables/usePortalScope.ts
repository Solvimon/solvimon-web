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

/**
 * The scope of the element's portal_url, for deciding what to load, render, offer and send. Without
 * a scope (outside a PortalProvider, a portal object that carries none, or a portal type the SDK
 * does not check) every check passes, and the API alone decides.
 */
export function usePortalScope() {
    const portal = inject(PORTAL_INJECTION_KEY, undefined);
    // Read per check, so that a portal object the host replaces is the one checked.
    const getScope = () => getPortalObjectScope(portal?.value);

    return {
        isGranted: (check: PortalScopeCheck) => isGranted(getScope(), check),
        isRequestGranted: (action: PortalScopeAction, request: PortalScopeRequest) =>
            isRequestGranted(getScope(), action, request),
        getListableSubscriptionStatuses: () => getListableSubscriptionStatuses(getScope()),
        getGrantedFields: (action: PortalScopeEditAction) => getGrantedFields(getScope(), action),
    };
}
