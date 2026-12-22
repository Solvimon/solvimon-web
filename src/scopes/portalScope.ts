import type {
    CustomerPortalScope,
    PaymentContextType,
    PortalScope,
    PortalScopeEditGrant,
    PricingPlanSubscription,
} from '@solvimon/solvimon-types';
import type {
    PortalScopeAction,
    PortalScopeActionCheck,
    PortalScopeEditAction,
    PortalScopeRequest,
    PortalScopeCheck,
} from './portalScope.types';
import type { PortalObject } from '@/types/portalObject';

/** `undefined` when the portal object has no scope, or is of a type whose scope the SDK does not check. */
export function getPortalObjectScope(
    portalObject: PortalObject | undefined,
): PortalScope | undefined {
    switch (portalObject?.type) {
        case 'CUSTOMER':
            return portalObject.customer.scope ?? undefined;
        case 'PAY_INVOICE':
            return portalObject.invoice.scope ?? undefined;
        case 'INIT_PRICING_PLAN_SUBSCRIPTION':
        case 'CHECKOUT_SESSION':
        case undefined:
            return undefined;
        default: {
            // `never` makes a new portal type a compile error here.
            const _unknown: never = portalObject;
            return undefined;
        }
    }
}

/** A grant can be an empty object, so its presence is what counts. */
function hasGrant(scope: CustomerPortalScope, action: PortalScopeAction): boolean {
    const [resource, actionName] = action.split('.');
    const resourceScope: unknown = Reflect.get(scope, resource);
    return isPlainObject(resourceScope) && resourceScope[actionName] != null;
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
        default: {
            const _unknown: never = action;
            return undefined;
        }
    }
}

/**
 * Under an allowlist, the API refuses a list that selects no status. `undefined` statuses ask only
 * whether listing is granted.
 */
function isSubscriptionListGranted(
    scope: CustomerPortalScope,
    statuses: readonly string[] | undefined,
): boolean {
    const grant = scope.pricing_plan_subscription?.view_list;
    if (!grant) return false;
    const allowlist = grant.statuses;
    if (!allowlist || statuses === undefined) return true;
    return (
        statuses.length > 0 &&
        statuses.every((status) => allowlist.some((granted) => granted === status))
    );
}

/** The API treats the deprecated INVOICE as PAY_INVOICE. */
const getCurrentContextType = (type: string): string => (type === 'INVOICE' ? 'PAY_INVOICE' : type);

const isContextTypeGranted = (allowlist: readonly PaymentContextType[], type: string): boolean =>
    allowlist.some((granted) => getCurrentContextType(granted) === getCurrentContextType(type));

function isPaymentGranted(scope: CustomerPortalScope, contextType: string): boolean {
    const grant = scope.payment?.authorize;
    return !!grant && isContextTypeGranted(grant.context_types, contextType);
}

function isEditGranted(
    scope: CustomerPortalScope,
    action: PortalScopeEditAction,
    field: string | undefined,
): boolean {
    const grant = getEditGrant(scope, action);
    if (!grant) return false;
    return field === undefined || grant.fields.some((granted) => granted === field);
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

/** Without a scope everything is granted: the API enforces it on every request either way. */
export function isGranted(scope: PortalScope | undefined, check: PortalScopeCheck): boolean {
    if (!scope) return true;
    if ('all' in check) return check.all.every((entry) => isGranted(scope, entry));
    if ('any' in check) return check.any.some((entry) => isGranted(scope, entry));
    return isActionCheckGranted(scope, check);
}

/** `undefined` when no allowlist applies. Whether listing is granted at all is for `isGranted`. */
export function getListableSubscriptionStatuses(
    scope: PortalScope | undefined,
): readonly PricingPlanSubscription['status'][] | undefined {
    if (!scope || !('pricing_plan_subscription' in scope)) return undefined;
    return scope.pricing_plan_subscription?.view_list?.statuses ?? undefined;
}

/** `undefined` when there is no scope, so no limit. Empty when editing is not granted. */
export function getGrantedFields(
    scope: PortalScope | undefined,
    action: PortalScopeEditAction,
): ReadonlySet<string> | undefined {
    if (!scope) return undefined;
    return new Set(getEditGrant(scope, action)?.fields ?? []);
}

/** The API reads both `status` and `statuses[]`; the query builder turns `statuses` into the latter. */
function getRequestedStatuses(query: Record<string, unknown> | undefined): string[] {
    return ['status', 'statuses', 'statuses[]'].flatMap((key) => {
        const value = query?.[key];
        if (value === undefined || value === null) return [];
        return (Array.isArray(value) ? value : [value]).map(String);
    });
}

function getRequestedContextType(body: unknown): string | undefined {
    if (!isPlainObject(body) || !isPlainObject(body.context)) return undefined;
    const { type } = body.context;
    return typeof type === 'string' ? type : undefined;
}

/** Mirrors the API's check of the request, except for an edit's fields, which only the API checks. */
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

/** Granted fields are dotted paths. An array counts as one field, as in the API. */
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
