import type { PortalScopeRequirement } from './portalScope.types';
import type { ActionRequestDetail } from '@/public/core/action-request.types';

/** Changing a subscription to another plan of its group, with a preview of what it costs. */
export const CHANGE_PLAN_REQUIREMENT = {
    all: [
        { action: 'pricing_plan_subscription.view_pricing_plan_group' },
        { action: 'invoice.preview_change_plan' },
        { action: 'pricing_plan_subscription.change_plan' },
    ],
} as const satisfies PortalScopeRequirement;

/** Choosing the pricings of a subscription for its next period, with a preview of what it costs. */
export const CHOOSE_PRICINGS_REQUIREMENT = {
    all: [{ action: 'invoice.preview' }, { action: 'pricing_plan_schedule.create' }],
} as const satisfies PortalScopeRequirement;

/**
 * What each action an element can request of its host needs from the scope. An element offers an
 * action only when its scope meets this; a host routing the request applies the same check on
 * arrival.
 */
export const ACTION_REQUEST_REQUIREMENTS: Record<
    ActionRequestDetail['action'],
    PortalScopeRequirement
> = {
    'view-invoice': { action: 'invoice.view' },
    'pay-invoice': {
        all: [
            { action: 'invoice.view' },
            { action: 'payment.authorize', contextType: 'PAY_INVOICE' },
        ],
    },
    'view-subscription-details': { action: 'pricing_plan_subscription.view' },
    'view-all-subscriptions': { action: 'pricing_plan_subscription.view_list' },
    'manage-subscription': {
        all: [
            { action: 'pricing_plan_subscription.view' },
            { any: [CHANGE_PLAN_REQUIREMENT, CHOOSE_PRICINGS_REQUIREMENT] },
        ],
    },
    'edit-billing-information': { all: [{ action: 'customer.view' }, { action: 'customer.edit' }] },
    'view-all-payment-methods': { action: 'payment_method.view_list' },
    'add-payment-method': {
        all: [{ action: 'payment_method.tokenize' }, { action: 'payment.view_method_options' }],
    },
    'view-customer-overview': { action: 'customer.view' },
};
