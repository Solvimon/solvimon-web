import {
    checkPortalScopeOperation,
    checkPortalScopeRequirement,
    getPortalScopeGrant,
    type PortalScopeOperation,
    type PortalScopePolicy,
    type PortalScopeRequest,
    type PortalScopeRequirement,
} from './portalScopeGrants';
import {
    getEditableFields,
    isEditAllowed,
    type PortalScopeEditableResource,
} from './portalScopeFields';

export {
    getAllowedSubscriptionStatuses,
    getPortalScopeGrant,
    getPortalUrlScope,
    isPaymentContextAllowed,
} from './portalScopeGrants';
export type {
    PortalScopeOperation,
    PortalScopePolicy,
    PortalScopeRequest,
    PortalScopeRequirement,
    PortalScopeResource,
} from './portalScopeGrants';

/**
 * Whether the policy allows an operation, and, given the request, whether it meets the action's
 * constraints, an edit's fields included. A policy allowing it does not mean the API will:
 * ownership and business rules are checked there too.
 */
export function isPortalScopeOperationAllowed(
    policy: PortalScopePolicy,
    operation: PortalScopeOperation,
    request?: PortalScopeRequest,
): boolean {
    return checkPortalScopeOperation(policy, operation, request, isEditAllowed);
}

/** Whether the policy meets a requirement: every entry of a list, any of an `anyOf`. */
export function isPortalScopeRequirementMet(
    policy: PortalScopePolicy,
    requirement: PortalScopeRequirement,
): boolean {
    return checkPortalScopeRequirement(policy, requirement, isEditAllowed);
}

/** The concrete fields the policy lets an edit of the resource change; empty when editing is denied. */
export function getPortalScopeEditableFields(
    policy: PortalScopePolicy,
    resource: PortalScopeEditableResource,
): Set<string> {
    const grant = getPortalScopeGrant(policy, `${resource}.edit`);
    const fields: unknown = grant && Reflect.get(grant, 'fields');
    return getEditableFields(resource, Array.isArray(fields) ? fields : undefined);
}
