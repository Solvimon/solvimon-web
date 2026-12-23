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

/** What the scope must grant for an element to offer each action, and for a host to route it. */
export const ACTION_REQUEST_SCOPE_CHECKS: Record<ActionRequestDetail['action'], PortalScopeCheck> =
    {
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
                { any: [CHANGE_PLAN_SCOPE_CHECK, CHOOSE_PRICINGS_SCOPE_CHECK] },
            ],
        },
        'edit-billing-information': {
            all: [{ action: 'customer.view' }, { action: 'customer.edit' }],
        },
        'view-all-payment-methods': { action: 'payment_method.view_list' },
        'add-payment-method': {
            all: [{ action: 'payment_method.tokenize' }, { action: 'payment.view_method_options' }],
        },
        'view-customer-overview': { action: 'customer.view' },
    };
