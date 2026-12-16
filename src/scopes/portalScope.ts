import type {
    CustomerPortalScope,
    PaymentContextType,
    PortalScope,
    PortalScopeAction,
    PortalScopeEditGrant,
    PricingPlanSubscription,
} from '@solvimon/solvimon-types';
import type {
    PortalScopeActionCheck,
    PortalScopeEditAction,
    PortalScopeRequest,
    PortalScopeCheck,
} from './portalScope.types';
import type { PortalObject } from '@/types/checkoutSession';

/**
 * The scope of the portal object an element was given, or `undefined` when it carries none: a
 * portal object kept from before portal_urls had scopes, or a type whose scope the SDK does not
 * check. Without a scope the SDK checks nothing, and the API alone decides.
 */
export function getPortalObjectScope(
    portalObject: PortalObject | undefined,
): PortalScope | undefined {
    switch (portalObject?.type) {
        case 'CUSTOMER':
            return portalObject.customer.scope ?? undefined;
        case 'INIT_PRICING_PLAN_SUBSCRIPTION':
        case 'CHECKOUT_SESSION':
        case undefined:
            return undefined;
        default: {
            // Fails to compile once a portal type is added without a case. At runtime, a type the
            // SDK does not know yet has no scope it can read, so the API alone decides.
            const unhandled: never = portalObject;
            void unhandled;
            return undefined;
        }
    }
}

/** Whether an action is granted: its grant is present, whatever it holds. */
function hasGrant(scope: CustomerPortalScope, action: PortalScopeAction): boolean {
    const [resource, name] = action.split('.');
    const group: unknown = Object.entries(scope).find(([key]) => key === resource)?.[1];
    if (typeof group !== 'object' || group === null) return false;
    return Object.entries(group).some(([key, grant]) => key === name && grant != null);
}

function getEditGrant(
    scope: CustomerPortalScope,
    action: PortalScopeEditAction,
): PortalScopeEditGrant | undefined {
    switch (action) {
        case 'customer.edit':
            return scope.customer?.edit ?? undefined;
        case 'shipping_address.edit':
            return scope.shipping_address?.edit ?? undefined;
        case 'payment_method.edit':
            return scope.payment_method?.edit ?? undefined;
        case 'payment_acceptor.edit':
            return scope.payment_acceptor?.edit ?? undefined;
        case 'pricing_plan_schedule.edit':
            return scope.pricing_plan_schedule?.edit ?? undefined;
    }
}

/**
 * Whether a subscription list may select these statuses. Without an allowlist, any selection may.
 * Under one, the list must select at least one status, and only allowed ones. Without `statuses`,
 * whether listing is granted at all: an empty allowlist denies it.
 */
function isSubscriptionListGranted(
    scope: CustomerPortalScope,
    statuses: readonly string[] | undefined,
): boolean {
    const allowlist = getGrantedStatuses(scope);
    if (!allowlist) return true;
    if (statuses === undefined) return allowlist.length > 0;
    return (
        statuses.length > 0 &&
        statuses.every((status) => allowlist.some((allowed) => allowed === status))
    );
}

// The API reads the deprecated INVOICE as PAY_INVOICE, in a stored grant and in a request alike.
const getCurrentContextType = (type: string): string => (type === 'INVOICE' ? 'PAY_INVOICE' : type);

const isContextTypeAllowed = (allowlist: readonly PaymentContextType[], type: string): boolean =>
    allowlist.some((allowed) => getCurrentContextType(allowed) === getCurrentContextType(type));

/** Whether a payment may be authorized in a context: its type is in the `context_types` allowlist. */
function isPaymentGranted(scope: CustomerPortalScope, contextType: string): boolean {
    const grant = scope.payment?.authorize;
    return !!grant && isContextTypeAllowed(grant.context_types, contextType);
}

/** Whether an edit is granted, and with `field`, whether its `fields` allowlist holds that field. */
function isEditGranted(
    scope: CustomerPortalScope,
    action: PortalScopeEditAction,
    field: string | undefined,
): boolean {
    const grant = getEditGrant(scope, action);
    if (!grant) return false;
    return field === undefined || grant.fields.some((allowed) => allowed === field);
}

function isActionCheckGranted(scope: CustomerPortalScope, check: PortalScopeActionCheck): boolean {
    switch (check.action) {
        case 'pricing_plan_subscription.view_list':
            return isSubscriptionListGranted(scope, check.statuses);
        case 'payment.authorize':
            return isPaymentGranted(scope, check.contextType);
        case 'customer.edit':
        case 'shipping_address.edit':
        case 'payment_method.edit':
        case 'payment_acceptor.edit':
        case 'pricing_plan_schedule.edit':
            return isEditGranted(scope, check.action, check.field);
        default:
            return hasGrant(scope, check.action);
    }
}

function isCheckGranted(scope: CustomerPortalScope, check: PortalScopeCheck): boolean {
    if ('all' in check) {
        return check.all.every((entry) => isCheckGranted(scope, entry));
    }
    if ('any' in check) {
        return check.any.some((entry) => isCheckGranted(scope, entry));
    }
    return isActionCheckGranted(scope, check);
}

/**
 * Whether the scope passes a check. Without a scope, everything is granted. The API enforces
 * the scope on every request: this only decides what an element loads, renders and offers.
 */
export function isGranted(scope: PortalScope | undefined, check: PortalScopeCheck): boolean {
    return !scope || isCheckGranted(scope, check);
}

/**
 * The allowlist of subscription statuses a list may select, or `undefined` when there is none and a
 * list may select any status, as without a scope. The API only stores a non-empty allowlist, so an
 * empty one means listing is not granted. A list under an allowlist must select at least one status.
 */
export function getGrantedStatuses(
    scope: PortalScope | undefined,
): readonly PricingPlanSubscription['status'][] | undefined {
    if (!scope) return undefined;
    // An invoice scope has no subscription resource; read as a customer scope, its grant is absent.
    const resources: CustomerPortalScope = scope;
    const grant = resources.pricing_plan_subscription?.view_list;
    if (!grant) return [];
    return grant.statuses ?? undefined;
}

/**
 * The fields an edit action may change, or `undefined` without a scope, when no field is limited.
 * None when editing is not granted. The API stores concrete field paths only, so each names one
 * field of the request body.
 */
export function getGrantedFields(
    scope: PortalScope | undefined,
    action: PortalScopeEditAction,
): ReadonlySet<string> | undefined {
    if (!scope) return undefined;
    return new Set(getEditGrant(scope, action)?.fields ?? []);
}

/**
 * The statuses a subscription list request selects. The API reads `status` and `statuses[]`; the
 * SDK's query builder sends an array as `statuses[]`.
 */
function getRequestedStatuses(query: Record<string, unknown> | undefined): string[] {
    return ['status', 'statuses', 'statuses[]'].flatMap((key) => {
        const value = query?.[key];
        if (value === undefined || value === null) return [];
        return (Array.isArray(value) ? value : [value]).map(String);
    });
}

/** The context type a payment authorization request is for, from its body. */
function getRequestedContextType(body: unknown): string | undefined {
    if (!isPlainObject(body) || !isPlainObject(body.context)) return undefined;
    const { type } = body.context;
    return typeof type === 'string' ? type : undefined;
}

/**
 * Whether the scope lets one request through, read the way the API reads it. Most actions only need
 * their grant. Two carry an allowlist the API checks against the request itself: a subscription
 * list against the statuses its query selects, and a payment authorization against the context
 * type in its body. An edit body's fields are left to the API.
 */
export function isRequestGranted(
    scope: PortalScope | undefined,
    action: PortalScopeAction,
    { query, body }: PortalScopeRequest,
): boolean {
    if (!scope) return true;
    switch (action) {
        case 'pricing_plan_subscription.view_list':
            return isSubscriptionListGranted(scope, getRequestedStatuses(query));
        case 'payment.authorize': {
            const contextType = getRequestedContextType(body);
            return contextType !== undefined && isPaymentGranted(scope, contextType);
        }
        default:
            return hasGrant(scope, action);
    }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The part of an edit body whose fields are granted: every granted field the body sets, at its
 * dotted path, and nothing else. An array is one field, as the API treats it. Without granted fields
 * (no scope), the whole body.
 */
export function pickGrantedFields<T extends Record<string, unknown>>(
    body: T,
    granted: ReadonlySet<string> | undefined,
): Partial<T> {
    if (!granted) return body;
    return pickGranted(body, '', granted);
}

function pickGranted<T extends Record<string, unknown>>(
    value: T,
    prefix: string,
    granted: ReadonlySet<string>,
): Partial<T> {
    const picked: Partial<T> = {};
    for (const [key, child] of Object.entries(value)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (isPlainObject(child)) {
            const nested = pickGranted(child, path, granted);
            if (Object.keys(nested).length > 0) Reflect.set(picked, key, nested);
        } else if (granted.has(path)) {
            Reflect.set(picked, key, child);
        }
    }
    return picked;
}
