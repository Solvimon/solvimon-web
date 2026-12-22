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

// Every resource of an invoice scope is one of a customer scope, with the same grants.
type ScopeResources = Required<CustomerPortalScope>;

/** The actions of one resource, such as `'view' | 'edit' | …` for `customer`. */
type ScopeActionName<Resource extends keyof ScopeResources> = Extract<
    keyof NonNullable<ScopeResources[Resource]>,
    string
>;

/** Every `<resource>.<action>` a scope can grant, such as `pricing_plan_subscription.view_list`. */
export type PortalScopeAction = {
    [Resource in keyof ScopeResources]: `${Resource}.${ScopeActionName<Resource>}`;
}[keyof ScopeResources];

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

/** The actions whose grant can carry an allowlist, each checked by its own kind of check above. */
type RestrictedScopeAction =
    | SubscriptionListScopeCheck['action']
    | PaymentScopeCheck['action']
    | PortalScopeEditAction
    // Kept out of plain checks on purpose: its grant limits it to VIEW or SIGN, which a presence
    // check would ignore. The SDK has no element that needs it yet.
    | 'signature_request.recipient_action';

/**
 * Whether an action without an allowlist is granted: its grant is present.
 *
 * @example { action: 'invoice.view' }
 */
interface PlainScopeCheck {
    readonly action: Exclude<PortalScopeAction, RestrictedScopeAction>;
}

/** A check of one action: whether the scope grants it, and for one with an allowlist, how. */
export type PortalScopeActionCheck =
    | PlainScopeCheck
    | SubscriptionListScopeCheck
    | PaymentScopeCheck
    | EditScopeCheck;

/**
 * What `isGranted` checks a scope for: one action, every check of a list (`all`), or at least one
 * (`any`).
 */
export type PortalScopeCheck =
    | PortalScopeActionCheck
    | { readonly all: readonly PortalScopeCheck[] }
    | { readonly any: readonly PortalScopeCheck[] };

/** The parts of a request the API reads an action's allowlist against. */
export interface PortalScopeRequest {
    query?: Record<string, unknown>;
    body?: unknown;
}
