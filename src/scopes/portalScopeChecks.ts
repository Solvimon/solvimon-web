import type { CustomerEditableField } from '@solvimon/solvimon-types';
import type { PortalScopeCheck } from './portalScope.types';
import type { ActionRequestDetail } from '@/public/core/action-request.types';

export const CHANGE_PLAN_SCOPE_CHECK = {
    all: [
        { action: 'pricing_plan_subscription.view_pricing_plan_group' },
        { action: 'invoice.preview_change_plan' },
        { action: 'pricing_plan_subscription.change_plan' },
    ],
} as const satisfies PortalScopeCheck;

export const CHOOSE_PRICINGS_SCOPE_CHECK = {
    all: [{ action: 'invoice.preview' }, { action: 'pricing_plan_schedule.create' }],
} as const satisfies PortalScopeCheck;

/** An edit creates a new address and deprecates the old one, so past orders keep theirs. */
export const EDIT_SHIPPING_ADDRESS_SCOPE_CHECK = {
    all: [{ action: 'shipping_address.create' }, { action: 'shipping_address.deprecate' }],
} as const satisfies PortalScopeCheck;

/** The portal deletes an acceptor by archiving it: `payment_acceptor.delete` is for another route. */
export const DELETE_PAYMENT_ACCEPTOR_SCOPE_CHECK = {
    action: 'payment_acceptor.edit',
    field: 'status',
} as const satisfies PortalScopeCheck;

/** The fields the form can change. A bank account is sent with its type. */
export const EDIT_PAYMENT_ACCEPTOR_SCOPE_CHECK = {
    all: [
        { action: 'payment_acceptor.edit', field: 'name' },
        { action: 'payment_acceptor.edit', field: 'type' },
        { action: 'payment_acceptor.edit', field: 'bank_account' },
    ],
} as const satisfies PortalScopeCheck;

/** An on-demand charge names the stored method it is taken from, so without the list there is none to pick. */
export const CHARGE_ON_DEMAND_SCOPE_CHECK = {
    all: [{ action: 'invoice.charge_on_demand' }, { action: 'payment_method.view_list' }],
} as const satisfies PortalScopeCheck;

/** An auto top-up is saved with the stored method it charges. */
export const CREATE_AUTO_TOP_UP_SCOPE_CHECK = {
    all: [{ action: 'auto_top_up_config.create' }, { action: 'payment_method.view_list' }],
} as const satisfies PortalScopeCheck;

/** What the billing information form can change, for a person and for a company. */
const BILLING_INFORMATION_FIELDS = [
    'email',
    'individual.name.first_name',
    'individual.name.last_name',
    'individual.residential_address.line1',
    'individual.residential_address.line2',
    'individual.residential_address.postal_code',
    'individual.residential_address.city',
    'individual.residential_address.state',
    'individual.residential_address.country',
    'organization.legal_name',
    'organization.tax_ids',
    'organization.registered_address.line1',
    'organization.registered_address.line2',
    'organization.registered_address.postal_code',
    'organization.registered_address.city',
    'organization.registered_address.state',
    'organization.registered_address.country',
] as const satisfies readonly CustomerEditableField[];

/** What the scope must grant for an element to offer each action, and for a host to route it. */
export const ACTION_REQUEST_SCOPE_CHECKS = {
    'view-invoice': { action: 'invoice.view' },
    'pay-invoice': {
        all: [
            { action: 'invoice.view' },
            // Paying with a stored method needs them too: they name the acceptor to charge through.
            { action: 'payment.view_method_options' },
            { action: 'payment.authorize', contextType: 'PAY_INVOICE' },
        ],
    },
    'view-subscription-details': { action: 'pricing_plan_subscription.view' },
    'view-all-subscriptions': { action: 'pricing_plan_subscription.view_list' },
    'manage-subscription': {
        all: [
            { action: 'pricing_plan_subscription.view' },
            // A change is only committed with a stored method picked to pay for it.
            { action: 'payment_method.view_list' },
            { any: [CHANGE_PLAN_SCOPE_CHECK, CHOOSE_PRICINGS_SCOPE_CHECK] },
        ],
    },
    'edit-billing-information': {
        all: [
            { action: 'customer.view' },
            {
                any: BILLING_INFORMATION_FIELDS.map(
                    (field) => ({ action: 'customer.edit', field }) as const,
                ),
            },
        ],
    },
    'view-all-payment-methods': {
        all: [{ action: 'customer.view' }, { action: 'payment_method.view_list' }],
    },
    'add-payment-method': {
        all: [
            // The country of the customer decides which methods the gateway offers.
            { action: 'customer.view' },
            { action: 'payment.view_method_options' },
            { action: 'payment_method.tokenize' },
        ],
    },
    'view-customer-overview': { action: 'customer.view' },
} as const satisfies Record<ActionRequestDetail['action'], PortalScopeCheck>;
