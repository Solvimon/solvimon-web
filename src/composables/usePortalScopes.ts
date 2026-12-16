import { inject } from 'vue';
import type { PortalScope } from '@solvimon/solvimon-types';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import {
    getGrantedFields,
    getListableSubscriptionStatuses,
    isGranted,
    getPortalObjectScope,
} from '@/scopes/portalScope';
import type { PortalScopeEditAction, PortalScopeCheck } from '@/scopes/portalScope.types';

/** The scope of the element's portal_url, or `undefined` outside a PortalProvider or without one. */
export function usePortalScope(): () => PortalScope | undefined {
    const portal = inject(PORTAL_INJECTION_KEY, undefined);
    return () => getPortalObjectScope(portal?.value);
}

/**
 * The element's portal_url scope, for deciding what to load, render and offer. Without a scope
 * (a portal object that carries none, or a portal type the SDK does not check) every check passes,
 * and the API alone decides.
 */
export function usePortalScopes() {
    const scope = usePortalScope();

    return {
        isGranted: (check: PortalScopeCheck) => isGranted(scope(), check),
        getListableSubscriptionStatuses: () => getListableSubscriptionStatuses(scope()),
        getGrantedFields: (action: PortalScopeEditAction) => getGrantedFields(scope(), action),
    };
}
