import {
    getAllowedSubscriptionStatuses,
    getPortalScopeEditableFields,
    isPortalScopeOperationAllowed,
    isPortalScopeRequirementMet,
    type PortalScopeEditableResource,
    type PortalScopeOperation,
    type PortalScopeRequest,
    type PortalScopeRequirement,
} from '@/scopes';
import { usePortalScopePolicy } from '@/components/providers/PortalScopeProvider/PortalScopeProvider.lib';

/**
 * The element's portal_url scope, for deciding what to load, render and offer. An element without a
 * policy (an unscoped portal type, or outside a PortalScopeProvider) is limited by the API alone,
 * so every check passes there. The policy is fixed for the element's lifetime: PortalScopeProvider
 * renders nothing until it is known.
 */
export function usePortalScopes() {
    const policy = usePortalScopePolicy();

    /** Whether the policy meets a requirement: an operation, a list of them, or an `anyOf`. */
    function allows(requirement: PortalScopeRequirement): boolean {
        const current = policy?.value;
        return !current || isPortalScopeRequirementMet(current, requirement);
    }

    /**
     * The statuses a subscription list sends. Unrestricted, the screen's own; restricted, the
     * allowlist, since the API refuses a list that selects anything else or nothing. `null` when
     * listing is denied.
     */
    function subscriptionListStatuses(defaults: string[] | undefined): string[] | undefined | null {
        const current = policy?.value;
        if (!current) return defaults;
        const allowed = getAllowedSubscriptionStatuses(current);
        if (allowed === undefined) return null;
        if (allowed === 'any') return defaults;
        const narrowed = defaults?.filter((status) => allowed.includes(status));
        return narrowed?.length ? narrowed : allowed;
    }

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

    return { allows, allowsRequest, subscriptionListStatuses, editableFields };
}
