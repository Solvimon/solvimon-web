import type {
    CustomerEditableField,
    CustomerPortalScope,
    PaymentAcceptorEditableField,
    PaymentContextType,
    PaymentMethodEditableField,
    PricingPlanScheduleEditableField,
    PricingPlanSubscription,
    ShippingAddressEditableField,
} from '@solvimon/solvimon-types';

/** Covers invoice scopes too: their resources are a subset of these. */
type ScopeResources = Required<CustomerPortalScope>;

type ScopeActionName<Resource extends keyof ScopeResources> = Extract<
    keyof NonNullable<ScopeResources[Resource]>,
    string
>;

/** @example 'pricing_plan_subscription.view_list' */
export type PortalScopeAction = {
    [Resource in keyof ScopeResources]: `${Resource}.${ScopeActionName<Resource>}`;
}[keyof ScopeResources];

/** The fields each edit grant can list, such as `{ fields: ['email', 'locale'] }`. */
interface EditScopeFields {
    'customer.edit': CustomerEditableField;
    'shipping_address.edit': ShippingAddressEditableField;
    'payment_method.edit': PaymentMethodEditableField;
    'payment_acceptor.edit': PaymentAcceptorEditableField;
    'pricing_plan_schedule.edit': PricingPlanScheduleEditableField;
}

export type PortalScopeEditAction = keyof EditScopeFields;

/** @example PortalScopeField<'customer.edit'> includes 'email' */
export type PortalScopeField<A extends PortalScopeEditAction> = EditScopeFields[A];

/**
 * Without `statuses`: whether listing is granted at all.
 *
 * @example { action: 'pricing_plan_subscription.view_list', statuses: ['ACTIVE'] }
 */
interface SubscriptionListScopeCheck {
    readonly action: 'pricing_plan_subscription.view_list';
    readonly statuses?: readonly PricingPlanSubscription['status'][];
}

/**
 * `INVOICE` is the deprecated name of `PAY_INVOICE`; a grant that lists it passes too.
 *
 * @example { action: 'payment.authorize', contextType: 'PAY_INVOICE' }
 */
interface PaymentScopeCheck {
    readonly action: 'payment.authorize';
    readonly contextType: Exclude<PaymentContextType, 'INVOICE'>;
}

/**
 * One variant per action, so `field` is typed by it. Without `field`: whether editing is granted at
 * all.
 *
 * @example { action: 'customer.edit', field: 'email' }
 */
type EditScopeCheck = {
    [A in PortalScopeEditAction]: { readonly action: A; readonly field?: PortalScopeField<A> };
}[PortalScopeEditAction];

/** Their grants carry limits that checking for presence alone would miss. */
type RestrictedScopeAction =
    | SubscriptionListScopeCheck['action']
    | PaymentScopeCheck['action']
    | PortalScopeEditAction
    /** Has no check of its own, because no element uses it. */
    | 'signature_request.recipient_action';

/** @example { action: 'invoice.view' } */
interface PlainScopeCheck {
    readonly action: Exclude<PortalScopeAction, RestrictedScopeAction>;
}

export type PortalScopeActionCheck =
    | PlainScopeCheck
    | SubscriptionListScopeCheck
    | PaymentScopeCheck
    | EditScopeCheck;

export type PortalScopeCheck =
    | PortalScopeActionCheck
    | { readonly all: readonly PortalScopeCheck[] }
    | { readonly any: readonly PortalScopeCheck[] };

/** What the API checks a grant's allowlist against. */
export interface PortalScopeRequest {
    query?: Record<string, unknown>;
    body?: unknown;
}
