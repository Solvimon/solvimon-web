import type {
    CustomerPortalScope,
    InvoicePortalScope,
    PortalScopePaymentContextType,
} from '@solvimon/solvimon-types';
import type { PortalScopeEditableResource } from './portalScopeFields';

/** The permission policy of a portal_url: `customer.scope` or `invoice.scope`. */
export type PortalScopePolicy = CustomerPortalScope | InvoicePortalScope;

type Resources = Required<CustomerPortalScope>;

/** A resource group of a policy, such as `pricing_plan_subscription`. */
export type PortalScopeResource = keyof Resources;

/**
 * One portal API action, `<resource>.<action>` as the policy names it, such as
 * `pricing_plan_subscription.view_list`. Each portal API route checks exactly one.
 */
export type PortalScopeOperation = {
    [R in PortalScopeResource]: `${R}.${keyof NonNullable<Resources[R]> & string}`;
}[PortalScopeResource];

/**
 * The parts of a request an action's constraints read, the way the API reads them: the query
 * parameters and the JSON body.
 */
export interface PortalScopeRequest {
    query?: Record<string, unknown>;
    body?: unknown;
}

/**
 * What something needs from a policy. An operation; a list, which needs every entry; or `anyOf`,
 * which needs at least one.
 */
export type PortalScopeRequirement =
    | PortalScopeOperation
    /** An operation for one kind of request, such as `payment.authorize` for an invoice. */
    | { readonly operation: PortalScopeOperation; readonly request: PortalScopeRequest }
    | readonly PortalScopeRequirement[]
    | { readonly anyOf: readonly PortalScopeRequirement[] };

// Every resource group of a policy is optional, so any object reads as one: an empty object denies all.
const isPolicy = (value: unknown): value is PortalScopePolicy =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isRequirementList = (
    requirement: PortalScopeRequirement,
): requirement is readonly PortalScopeRequirement[] => Array.isArray(requirement);

/**
 * The policy of a portal_url, or `undefined` when it carries none: a portal object read before
 * portal_urls had scopes, or a type without a policy. `undefined` is not a grant; read the
 * portal_url from the API for its effective policy.
 */
export function getPortalUrlScope(portalUrl: unknown): PortalScopePolicy | undefined {
    if (typeof portalUrl !== 'object' || portalUrl === null) return undefined;
    const type: unknown = Reflect.get(portalUrl, 'type');
    const parentKey =
        type === 'CUSTOMER'
            ? 'customer'
            : type === 'PAY_INVOICE' || type === 'INVOICE'
              ? 'invoice'
              : undefined;
    if (!parentKey) return undefined;

    const parent: unknown = Reflect.get(portalUrl, parentKey);
    if (typeof parent !== 'object' || parent === null) return undefined;
    const scope: unknown = Reflect.get(parent, 'scope');

    return isPolicy(scope) ? scope : undefined;
}

/** The grant for one operation, or `undefined` when the policy denies it. */
export function getPortalScopeGrant(
    policy: PortalScopePolicy,
    operation: PortalScopeOperation,
): object | undefined {
    const [resource, action] = operation.split('.');
    if (!resource || !action) return undefined;
    const group: unknown = Reflect.get(policy, resource);
    if (typeof group !== 'object' || group === null) return undefined;
    const grant: unknown = Reflect.get(group, action);

    return typeof grant === 'object' && grant !== null ? grant : undefined;
}

function queryValues(query: Record<string, unknown> | undefined, key: string): string[] {
    const value = query?.[key];
    if (value === undefined || value === null) return [];
    return (Array.isArray(value) ? value : [value]).map(String);
}

/**
 * The statuses a list request selects. The API reads `status` and `statuses[]`; the SDK's query
 * builder turns an array under `statuses` into `statuses[]`.
 */
function requestedSubscriptionStatuses(query: Record<string, unknown> | undefined): string[] {
    return [
        ...queryValues(query, 'status'),
        ...queryValues(query, 'statuses'),
        ...queryValues(query, 'statuses[]'),
    ];
}

// INVOICE is the deprecated name of PAY_INVOICE, in a grant and in a request alike.
const canonicalContextType = (type: string) => (type === 'INVOICE' ? 'PAY_INVOICE' : type);

function readContextType(body: unknown): string | undefined {
    if (typeof body !== 'object' || body === null) return undefined;
    const context: unknown = Reflect.get(body, 'context');
    if (typeof context !== 'object' || context === null) return undefined;
    const type: unknown = Reflect.get(context, 'type');
    return typeof type === 'string' ? type : undefined;
}

/**
 * Checks an edit's body against its grant's `fields`. Kept out of this module, which every element
 * loads: the field catalogues it needs are only loaded where something edits.
 */
export type PortalScopeEditCheck = (
    resource: PortalScopeEditableResource,
    grantedFields: readonly unknown[],
    body: unknown,
) => boolean;

const EDIT_OPERATIONS: Partial<Record<PortalScopeOperation, PortalScopeEditableResource>> = {
    'customer.edit': 'customer',
    'shipping_address.edit': 'shipping_address',
    'payment_method.edit': 'payment_method',
    'payment_acceptor.edit': 'payment_acceptor',
    'pricing_plan_schedule.edit': 'pricing_plan_schedule',
};

/** The resource an edit operation changes, or `undefined` for any other operation. */
export const getEditedResource = (
    operation: PortalScopeOperation,
): PortalScopeEditableResource | undefined => EDIT_OPERATIONS[operation];

/**
 * The request constraints of the actions that have them, as the API validates them. Without a
 * request, a grant is enough: the API refuses to store a constraint no request could meet.
 */
function satisfiesConstraints(
    operation: PortalScopeOperation,
    grant: object,
    request: PortalScopeRequest | undefined,
    checkEdit: PortalScopeEditCheck | undefined,
): boolean {
    if (!request) return true;

    if (operation === 'pricing_plan_subscription.view_list') {
        const allowed: unknown = Reflect.get(grant, 'statuses');
        if (!Array.isArray(allowed)) return true;
        const requested = requestedSubscriptionStatuses(request.query);
        return requested.length > 0 && requested.every((status) => allowed.includes(status));
    }

    if (operation === 'payment.authorize') {
        const allowed: unknown = Reflect.get(grant, 'context_types');
        const requested = readContextType(request.body);
        if (!Array.isArray(allowed) || requested === undefined) return false;
        return allowed.some(
            (type) =>
                typeof type === 'string' &&
                canonicalContextType(type) === canonicalContextType(requested),
        );
    }

    const editableResource = EDIT_OPERATIONS[operation];
    if (editableResource) {
        const fields: unknown = Reflect.get(grant, 'fields');
        // Without the check at hand, an edit body is not taken as allowed.
        return (
            Array.isArray(fields) &&
            !!checkEdit &&
            checkEdit(editableResource, fields, request.body ?? null)
        );
    }

    return true;
}

/**
 * Whether the policy allows an operation, and, given the request, whether it meets the action's
 * constraints. A policy allowing it does not mean the API will: ownership and business rules are
 * checked there too.
 */
export function checkPortalScopeOperation(
    policy: PortalScopePolicy,
    operation: PortalScopeOperation,
    request?: PortalScopeRequest,
    checkEdit?: PortalScopeEditCheck,
): boolean {
    const grant = getPortalScopeGrant(policy, operation);
    return !!grant && satisfiesConstraints(operation, grant, request, checkEdit);
}

/** Whether the policy meets a requirement: every entry of a list, any of an `anyOf`. */
export function checkPortalScopeRequirement(
    policy: PortalScopePolicy,
    requirement: PortalScopeRequirement,
    checkEdit?: PortalScopeEditCheck,
): boolean {
    const meets = (entry: PortalScopeRequirement) =>
        checkPortalScopeRequirement(policy, entry, checkEdit);
    if (typeof requirement === 'string') {
        return checkPortalScopeOperation(policy, requirement, undefined, checkEdit);
    }
    if (isRequirementList(requirement)) return requirement.every(meets);
    if ('operation' in requirement) {
        return checkPortalScopeOperation(
            policy,
            requirement.operation,
            requirement.request,
            checkEdit,
        );
    }
    return requirement.anyOf.some(meets);
}

/**
 * The subscription statuses a list may select: `'any'` when unrestricted, the allowlist when
 * restricted, and `undefined` when listing is denied. A restricted list must select at least one.
 */
export function getAllowedSubscriptionStatuses(
    policy: PortalScopePolicy,
): 'any' | string[] | undefined {
    const grant = getPortalScopeGrant(policy, 'pricing_plan_subscription.view_list');
    if (!grant) return undefined;
    const statuses: unknown = Reflect.get(grant, 'statuses');
    return Array.isArray(statuses) ? statuses.map(String) : 'any';
}

/** Whether the policy allows authorizing a payment in this context, such as `PAY_INVOICE`. */
export function isPaymentContextAllowed(
    policy: PortalScopePolicy,
    contextType: PortalScopePaymentContextType,
): boolean {
    return checkPortalScopeOperation(policy, 'payment.authorize', {
        body: { context: { type: contextType } },
    });
}
