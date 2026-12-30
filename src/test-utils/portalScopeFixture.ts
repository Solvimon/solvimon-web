import type {
    CustomerPortalScope,
    CustomerEditableField,
    ShippingAddressEditableField,
    PricingPlanScheduleEditableField,
    PaymentMethodEditableField,
    PaymentAcceptorEditableField,
} from '@solvimon/solvimon-types';

/** Takes a record, so a field added to the type is a compile error until it is listed. */
const allFields = <F extends string>(fields: Record<F, true>): F[] => {
    const keys: F[] = [];
    for (const field in fields) keys.push(field);
    return keys;
};

/** Grants every action and every edit field. */
export const createFullCustomerScope = (): CustomerPortalScope => ({
    platform: { view_branding: {} },
    portal_url: { view: {} },
    customer: {
        view: {},
        edit: {
            fields: allFields<CustomerEditableField>({
                type: true,
                email: true,
                locale: true,
                timezone: true,
                notification_preferences: true,
                custom_fields: true,
                'individual.name.first_name': true,
                'individual.name.last_name': true,
                'individual.name.infix': true,
                'individual.residential_address.line1': true,
                'individual.residential_address.line2': true,
                'individual.residential_address.city': true,
                'individual.residential_address.postal_code': true,
                'individual.residential_address.state': true,
                'individual.residential_address.country': true,
                'organization.legal_name': true,
                'organization.registration_number': true,
                'organization.tax_id': true,
                'organization.tax_ids': true,
                'organization.tax_exempt': true,
                'organization.tax_exempt_note': true,
                'organization.tax_registrations': true,
                'organization.registered_address.line1': true,
                'organization.registered_address.line2': true,
                'organization.registered_address.city': true,
                'organization.registered_address.postal_code': true,
                'organization.registered_address.state': true,
                'organization.registered_address.country': true,
            }),
        },
        view_wallet_balances: {},
        validate_tax_id: {},
    },
    shipping_address: {
        view_list: {},
        view: {},
        create: {},
        edit: {
            fields: allFields<ShippingAddressEditableField>({
                reference: true,
                description: true,
                'recipient.type': true,
                'recipient.phone_number': true,
                'recipient.email': true,
                'recipient.organization.company_name': true,
                'recipient.organization.attention_name': true,
                'recipient.individual.name.first_name': true,
                'recipient.individual.name.last_name': true,
                'recipient.individual.name.infix': true,
                'address.line1': true,
                'address.line2': true,
                'address.city': true,
                'address.postal_code': true,
                'address.state': true,
                'address.country': true,
            }),
        },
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
        edit: {
            fields: allFields<PricingPlanScheduleEditableField>({
                seats_values: true,
                enabled_pricings: true,
                promotion_codes: true,
                pricing_currency: true,
                billing_period: true,
            }),
        },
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
    payment_method: {
        view_list: {},
        edit: {
            fields: allFields<PaymentMethodEditableField>({
                is_default: true,
                status: true,
                billing_address: true,
            }),
        },
        tokenize: {},
    },
    payment_acceptor: {
        view_list: {},
        view: {},
        create: {},
        edit: {
            fields: allFields<PaymentAcceptorEditableField>({
                type: true,
                reference: true,
                name: true,
                description: true,
                beneficiary_name: true,
                status: true,
                bank_account: true,
                payment_gateway: true,
                custom_redirect: true,
            }),
        },
        delete: {},
    },
    auto_top_up_config: { view_list: {}, view: {}, create: {}, activate: {}, deactivate: {} },
});
