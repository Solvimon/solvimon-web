import type { CustomerPortalScope } from '@solvimon/solvimon-types';

/** Every action of a CUSTOMER policy, as a portal_url with no restrictions answers. */
export const createFullCustomerScope = (): CustomerPortalScope => ({
    platform: { view_branding: {} },
    portal_url: { view: {} },
    customer: {
        view: {},
        edit: { fields: ['*'] },
        view_wallet_balances: {},
        validate_tax_id: {},
    },
    shipping_address: {
        view_list: {},
        view: {},
        create: {},
        edit: { fields: ['*'] },
        deprecate: {},
    },
    pricing_plan_subscription: {
        view: {},
        view_list: {},
        cancel: {},
        change_plan: {},
        view_pricing_plan_group: {},
        set_payment_acceptors: {},
    },
    pricing_plan_schedule: {
        create: {},
        edit: { fields: ['*'] },
        view_on_demand_pricing_items: {},
    },
    invoice: {
        view_list: {},
        view: {},
        download: {},
        preview: {},
        preview_change_plan: {},
        charge_on_demand: {},
    },
    payment: {
        view_list: {},
        authorize: {
            context_types: [
                'PAY_INVOICE',
                'CREATE_PAYMENT_METHOD',
                'CHARGE_ON_DEMAND',
                'CREATE_PRICING_PLAN_SCHEDULE',
            ],
        },
        verify_details: {},
        view_method_options: {},
    },
    payment_method: { view_list: {}, edit: { fields: ['*'] }, tokenize: {} },
    payment_acceptor: {
        view_list: {},
        view: {},
        create: {},
        edit: { fields: ['*'] },
        delete: {},
    },
    auto_top_up_config: { view_list: {}, view: {}, create: {}, activate: {}, deactivate: {} },
});
