import type { PortalScopeRequirement } from './portalScope';
import type { ActionRequestDetail } from '@/public/core/action-request.types';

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
    'pay-invoice': ['invoice.view', 'payment.authorize'],
    'view-subscription-details': 'pricing_plan_subscription.view',
    'view-all-subscriptions': 'pricing_plan_subscription.view_list',
    // A plan change, or a new schedule for seats and add-ons.
    'manage-subscription': [
        'pricing_plan_subscription.view',
        { anyOf: ['pricing_plan_subscription.change_plan', 'pricing_plan_schedule.create'] },
    ],
    'edit-billing-information': ['customer.view', 'customer.edit'],
    'view-all-payment-methods': 'payment_method.view_list',
    'add-payment-method': ['payment_method.tokenize', 'payment.view_method_options'],
    'view-customer-overview': 'customer.view',
};
