import { getPortalScopeEditableFields, isPortalScopeOperationAllowed } from '@/scopes/portalScope';
import type { PortalScopeEditableResource } from '@/scopes/portalScopeFields';
import type { PortalScopeOperation, PortalScopeRequest } from '@/scopes/portalScopeGrants';
import { usePortalScopePolicy } from '@/components/providers/PortalScopeProvider/PortalScopeProvider.lib';

/**
 * What the element's portal_url scope lets an edit change. Apart from `usePortalScopes`, since the
 * field catalogues it reads belong only in the elements that edit. Without a policy, only the API
 * limits an edit.
 */
export function usePortalScopeEdits() {
    const policy = usePortalScopePolicy();

    /** The fields an edit may change, or `'any'` when only the API limits them. */
    function editableFields(resource: PortalScopeEditableResource): Set<string> | 'any' {
        const current = policy?.value;
        return current ? getPortalScopeEditableFields(current, resource) : 'any';
    }

    /** Whether the policy allows one request, its query and body included, as the API checks it. */
    function allowsRequest(operation: PortalScopeOperation, request: PortalScopeRequest): boolean {
        const current = policy?.value;
        return !current || isPortalScopeOperationAllowed(current, operation, request);
    }

    return { editableFields, allowsRequest };
}
