import type {
    CustomerEditableField,
    CustomerPortalScope,
    PaymentAcceptorEditableField,
    PaymentContextType,
    PaymentMethodEditableField,
    PortalScope,
    PortalScopeAction,
    PortalScopeEditGrant,
    PricingPlanScheduleEditableField,
    PricingPlanSubscription,
    ShippingAddressEditableField,
} from '@solvimon/solvimon-types';
import type { PortalObject } from '@/types/checkoutSession';

/*
 * A portal_url's scope says which portal API actions its token may call, and with which
 * constraints. A resource or action that is absent or `null` is not granted; `{}` grants it without
 * constraints. The API enforces the scope on every request: the checks here only decide what an
 * element loads, renders and offers.
 */

/**
 * The edit actions, and the fields each one's grant can list. An edit grant names the fields it
 * may change, such as `{ fields: ['email', 'locale'] }` for `customer.edit`.
 */
interface EditScopeFields {
    'customer.edit': CustomerEditableField;
    'shipping_address.edit': ShippingAddressEditableField;
    'payment_method.edit': PaymentMethodEditableField;
    'payment_acceptor.edit': PaymentAcceptorEditableField;
    'pricing_plan_schedule.edit': PricingPlanScheduleEditableField;
}

/** An `edit` action, whose grant lists the fields it may change. */
export type PortalScopeEditAction = keyof EditScopeFields;

/** A field an edit action's grant can list, such as `email` for `customer.edit`. */
export type PortalScopeField<A extends PortalScopeEditAction> = EditScopeFields[A];

/**
 * Whether a subscription list is granted. Without `statuses`: whether listing is granted at all.
 * With: whether every one of them may be listed.
 *
 * @example { action: 'pricing_plan_subscription.view_list', statuses: ['ACTIVE'] }
 */
interface SubscriptionListScopeCheck {
    readonly action: 'pricing_plan_subscription.view_list';
    readonly statuses?: readonly PricingPlanSubscription['status'][];
}

/**
 * Whether a payment in a context is granted. `INVOICE` is the deprecated name of `PAY_INVOICE`, so
 * the check asks for `PAY_INVOICE` and a grant that still lists `INVOICE` passes.
 *
 * @example { action: 'payment.authorize', contextType: 'PAY_INVOICE' }
 */
interface PaymentScopeCheck {
    readonly action: 'payment.authorize';
    readonly contextType: Exclude<PaymentContextType, 'INVOICE'>;
}

/**
 * Whether an edit is granted. Without `field`: whether editing is granted at all. With: whether
 * that field may change. One variant per edit action, so `field` is typed by the action:
 * `{ action: 'customer.edit'; field?: CustomerEditableField } | { action: 'shipping_address.edit'; … }`.
 *
 * @example { action: 'customer.edit', field: 'email' }
 */
type EditScopeCheck = {
    [A in PortalScopeEditAction]: { readonly action: A; readonly field?: PortalScopeField<A> };
}[PortalScopeEditAction];

/** The actions whose grant carries a constraint, each checked by its own kind of check above. */
type ConstrainedScopeAction =
    | SubscriptionListScopeCheck['action']
    | PaymentScopeCheck['action']
    | PortalScopeEditAction
    // Signature requests have no element in the SDK; their grant is not checked here.
    | 'signature_request.recipient_action';

/**
 * Whether an action without constraints is granted: its grant is present.
 *
 * @example { action: 'invoice.view' }
 */
interface PlainScopeCheck {
    readonly action: Exclude<PortalScopeAction, ConstrainedScopeAction>;
}

/** One question to a scope: whether it grants an action, and for a constrained one, how. */
export type PortalScopeCheck =
    | PlainScopeCheck
    | SubscriptionListScopeCheck
    | PaymentScopeCheck
    | EditScopeCheck;

/** What something needs from a scope: one check, all of a list, or any of a list. */
export type PortalScopeRequirement =
    | PortalScopeCheck
    | { readonly all: readonly PortalScopeRequirement[] }
    | { readonly any: readonly PortalScopeRequirement[] };

/**
 * The scope of the portal object an element was given, or `undefined` when it carries none: a
 * portal object kept from before portal_urls had scopes, or a type whose scope the SDK does not
 * check. Without a scope the SDK checks nothing, and the API alone decides.
 */
export function resolveScope(portalObject: PortalObject | undefined): PortalScope | undefined {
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

function editGrant(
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

// A stored grant may still list the deprecated INVOICE, which the API reads as PAY_INVOICE.
const grantsContext = (
    grantedTypes: readonly PaymentContextType[],
    context: Exclude<PaymentContextType, 'INVOICE'>,
): boolean => grantedTypes.some((type) => (type === 'INVOICE' ? 'PAY_INVOICE' : type) === context);

function meetsCheck(scope: CustomerPortalScope, check: PortalScopeCheck): boolean {
    switch (check.action) {
        case 'pricing_plan_subscription.view_list': {
            const allowed = grantedStatuses(scope);
            if (allowed === null) return false;
            if (allowed === 'any' || !check.statuses) return true;
            return check.statuses.every((status) => allowed.includes(status));
        }
        case 'payment.authorize': {
            const grant = scope.payment?.authorize;
            return !!grant && grantsContext(grant.context_types, check.contextType);
        }
        case 'customer.edit':
        case 'shipping_address.edit':
        case 'payment_method.edit':
        case 'payment_acceptor.edit':
        case 'pricing_plan_schedule.edit': {
            const grant = editGrant(scope, check.action);
            if (!grant) return false;
            const { field } = check;
            return field === undefined || grant.fields.some((granted) => granted === field);
        }
        default:
            return hasGrant(scope, check.action);
    }
}

function meetsRequirement(
    scope: CustomerPortalScope,
    requirement: PortalScopeRequirement,
): boolean {
    if ('all' in requirement) {
        return requirement.all.every((entry) => meetsRequirement(scope, entry));
    }
    if ('any' in requirement) {
        return requirement.any.some((entry) => meetsRequirement(scope, entry));
    }
    return meetsCheck(scope, requirement);
}

/** Whether the scope meets a requirement. Without a scope, everything is granted. */
export function isGranted(
    scope: PortalScope | undefined,
    requirement: PortalScopeRequirement,
): boolean {
    return !scope || meetsRequirement(scope, requirement);
}

/**
 * The subscription statuses a list may select: `'any'` when unrestricted, the allowlist when
 * restricted, `null` when listing is not granted. A restricted list must select at least one status.
 */
export function grantedStatuses(
    scope: PortalScope | undefined,
): 'any' | readonly PricingPlanSubscription['status'][] | null {
    if (!scope) return 'any';
    // An invoice scope has no subscription resource; read as a customer scope, its grant is absent.
    const resources: CustomerPortalScope = scope;
    const grant = resources.pricing_plan_subscription?.view_list;
    if (!grant) return null;
    return grant.statuses ?? 'any';
}

/**
 * The fields an edit action may change: `'any'` without a scope, none when editing is not granted.
 * The API stores concrete field paths only, so each names one field of the request body.
 */
export function grantedFields(
    scope: PortalScope | undefined,
    action: PortalScopeEditAction,
): ReadonlySet<string> | 'any' {
    if (!scope) return 'any';
    return new Set(editGrant(scope, action)?.fields ?? []);
}

/** The parts of a request the API reads a constrained action's grant against. */
export interface PortalScopeRequest {
    query?: Record<string, unknown>;
    body?: unknown;
}

function queryValues(query: Record<string, unknown> | undefined, key: string): string[] {
    const value = query?.[key];
    if (value === undefined || value === null) return [];
    return (Array.isArray(value) ? value : [value]).map(String);
}

function bodyContextType(body: unknown): string | undefined {
    if (!isPlainObject(body) || !isPlainObject(body.context)) return undefined;
    const { type } = body.context;
    return typeof type === 'string' ? type : undefined;
}

/**
 * Whether the scope lets one request through, read the way the API reads it. A subscription list
 * must select only granted statuses, and at least one when the grant restricts them; a payment
 * must be for a granted context. The fields of an edit body are left to the API.
 */
export function isRequestGranted(
    scope: PortalScope | undefined,
    action: PortalScopeAction,
    { query, body }: PortalScopeRequest,
): boolean {
    if (!scope) return true;
    if (action === 'pricing_plan_subscription.view_list') {
        const allowed = grantedStatuses(scope);
        if (allowed === null) return false;
        if (allowed === 'any') return true;
        // The API reads `status` and `statuses[]`; the SDK's query builder sends an array as `statuses[]`.
        const requested = ['status', 'statuses', 'statuses[]'].flatMap((key) =>
            queryValues(query, key),
        );
        return (
            requested.length > 0 &&
            requested.every((status) => allowed.some((granted) => granted === status))
        );
    }
    if (action === 'payment.authorize') {
        const grant = scope.payment?.authorize;
        const requested = bodyContextType(body);
        if (!grant || requested === undefined) return false;
        const canonical = requested === 'INVOICE' ? 'PAY_INVOICE' : requested;
        return grant.context_types.some(
            (type) => (type === 'INVOICE' ? 'PAY_INVOICE' : type) === canonical,
        );
    }
    return hasGrant(scope, action);
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The part of an edit body whose fields are granted: every granted field the body sets, at its
 * dotted path, and nothing else. An array is one field, as the API treats it.
 */
export function pickGrantedFields<T extends Record<string, unknown>>(
    body: T,
    granted: ReadonlySet<string> | 'any',
): Partial<T> {
    if (granted === 'any') return body;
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
