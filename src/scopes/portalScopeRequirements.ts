import type { PortalScopeRequirement } from './portalScopeGrants';
import type { ActionRequestDetail } from '@/public/core/action-request.types';

/** Moving a subscription to another plan in its group: reading the group, pricing the move, making it. */
export const CHANGE_PLAN_REQUIREMENT = [
    'pricing_plan_subscription.view_pricing_plan_group',
    'invoice.preview_change_plan',
    'pricing_plan_subscription.change_plan',
] as const satisfies PortalScopeRequirement;

/** Choosing other pricings on a subscription's plan: pricing the choice and starting a schedule on it. */
export const CHOOSE_PRICINGS_REQUIREMENT = [
    'invoice.preview',
    'pricing_plan_schedule.create',
] as const satisfies PortalScopeRequirement;

/**
 * What the destination of each `solvimon-action-request` needs from the policy for its main
 * content. An element does not offer an action whose destination the portal_url cannot use; a host
 * routing the request applies the same check on arrival.
 */
export const ACTION_REQUEST_REQUIREMENTS: Record<
    ActionRequestDetail['action'],
    PortalScopeRequirement
> = {
    'view-invoice': 'invoice.view',
    'pay-invoice': [
        'invoice.view',
        { operation: 'payment.authorize', request: { body: { context: { type: 'INVOICE' } } } },
    ],
    'view-subscription-details': 'pricing_plan_subscription.view',
    'view-all-subscriptions': 'pricing_plan_subscription.view_list',
    'manage-subscription': [
        'pricing_plan_subscription.view',
        { anyOf: [CHANGE_PLAN_REQUIREMENT, CHOOSE_PRICINGS_REQUIREMENT] },
    ],
    'edit-billing-information': ['customer.view', 'customer.edit'],
    'view-all-payment-methods': 'payment_method.view_list',
    'add-payment-method': ['payment_method.tokenize', 'payment.view_method_options'],
    'view-customer-overview': 'customer.view',
};
