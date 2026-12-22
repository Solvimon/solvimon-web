import type {
    Address,
    BillingEntity,
    BillingPeriod,
    CheckoutSessionNewCustomerType,
    CheckoutSessionPortalUrlStatus,
    CheckoutSessionStatus,
    ConfiguredMeterValue,
    CreatedCheckoutSessionPortalUrl,
    Invoice,
    InvoiceInfo,
    Name,
    PayInvoicePortalUrl,
    PortalUrl,
    PricingPlanScheduleInfoExpanded,
    PricingPlanSubscription,
    ShippingAddressAddress,
    ShippingAddressRecipient,
    TaxIdentifier,
} from '@solvimon/solvimon-types';

/**
 * The portal object a host passes for a checkout session link; `token` is the handle. Not the
 * types package's `CheckoutSessionPortalUrl`, which is the API's read of the link and has no `token`.
 */
export interface CheckoutSessionPortalObject extends Omit<
    CreatedCheckoutSessionPortalUrl,
    'status' | 'expires_at' | 'url'
> {
    status: CheckoutSessionPortalUrlStatus;
    expires_at?: string;
    url?: string;
}

export type CheckoutSessionFieldDisplay = 'EDITABLE' | 'READ_ONLY' | 'HIDDEN';

export interface CheckoutSessionEffectiveDisplay {
    /** Whether the buyer picks whether they buy as a person or for a company. */
    customer_type: CheckoutSessionFieldDisplay;
    customer_details: CheckoutSessionFieldDisplay;
    shipping_addresses: CheckoutSessionFieldDisplay;
    address: CheckoutSessionFieldDisplay;
    tax_ids: CheckoutSessionFieldDisplay;
    email: CheckoutSessionFieldDisplay;
    custom_fields: CheckoutSessionFieldDisplay;
}

/** A customer the session creates when it completes. */
export interface CheckoutSessionNewCustomer {
    reference: string;
    /** Absent while the buyer has still to pick one; `missing_fields` then lists it. */
    type?: CheckoutSessionNewCustomerType;
    email?: string;
    locale?: string;
    timezone?: string;
    roles?: string[];
    custom_fields?: Record<string, unknown>[];
    individual?: {
        name?: Partial<Pick<Name, 'first_name' | 'last_name' | 'infix'>>;
        residential_address?: Address;
    };
    organization?: {
        legal_name?: string;
        tax_id?: string;
        tax_ids?: TaxIdentifier[];
        registration_number?: string;
        tax_exempt?: boolean;
        tax_exempt_note?: string;
        registered_address?: Address;
        tax_registrations?: Record<string, unknown>[];
    };
}

/** Who the platform added it: only one the buyer added on the checkout page may be removed again. */
export type CheckoutSessionShippingAddressSource = 'PLATFORM' | 'CHECKOUT_PAGE';

/** A shipping address of a session customer; a subscription chooses one by its `reference`. */
export interface CheckoutSessionShippingAddress {
    reference: string;
    description?: string | null;
    recipient?: ShippingAddressRecipient;
    address: ShippingAddressAddress;
    /** Read only. */
    source?: CheckoutSessionShippingAddressSource | null;
}

export interface CheckoutSessionReadableCustomer {
    customer_id?: string;
    customer?: CheckoutSessionNewCustomer;
    /** Another customer of the session by `reference`, or an existing one by `id`. */
    parent_customer?: { id?: string; reference?: string };
    /** At most five. */
    shipping_addresses?: CheckoutSessionShippingAddress[];
    display?: Partial<CheckoutSessionEffectiveDisplay>;
    effective_display?: CheckoutSessionEffectiveDisplay | null;
}

export interface CheckoutSessionMeterBound {
    pricing_item_config_id: string;
    min: { number: string };
    max: { number: string };
}

export interface CheckoutSessionScheduleCustomization {
    pricing_plan_schedule_id: string;
    seats_values?: ConfiguredMeterValue[];
    units?: ConfiguredMeterValue[];
    coupons?: unknown[];
    promotion_codes?: string[];
}

export interface CheckoutSessionSubscription {
    template_pricing_plan_subscription_id: PricingPlanSubscription['id'];
    pricing_plan_subscription: {
        reference: string;
        name?: string;
        customer_id?: string;
        customer_reference?: string;
        variant?: string;
        forward_customer_id?: string;
        forward_customer_reference?: string;
    };
    pricing_plan_schedule_customizations?: CheckoutSessionScheduleCustomization[];
    /** The `reference` of the shipping address, of the subscription's customer, it is shipped to. */
    shipping_address_reference?: string;
    /** Whether the session can only complete once the subscription has a shipping address. */
    shipping_address_required?: boolean;
    options?: {
        edit_seats?: CheckoutSessionMeterBound[];
        edit_units?: CheckoutSessionMeterBound[];
        allow_promotion_codes?: 'NONE' | 'SINGLE';
    };
    starting_values?: {
        pricing_plan_schedule_id: string;
        seats_values?: ConfiguredMeterValue[];
        units?: ConfiguredMeterValue[];
    }[];
    /** Read only: what the subscription will be, resolved from its template and the session. */
    name?: string;
    billing_currency?: string;
    billing_period?: BillingPeriod;
    /** Left out while it still depends on a country the buyer has not entered. */
    billing_entity_id?: BillingEntity['id'];
    /** With `expand[]=ALL` only. */
    billing_entity?: BillingEntity;
    /** Keyed by the ids `starting_values` uses; the version, with the session applied, only expanded. */
    pricing_plan_schedule_infos?: PricingPlanScheduleInfoExpanded[];
}

export interface CheckoutSession {
    status: CheckoutSessionStatus;
    payment_status: 'UNPAID' | 'PAID';
    version: number;
    completed_at?: string;
    success_url?: string;
    cancel_url?: string;
    locale?: string;
    /** Markdown. */
    note?: string;
    display?: Partial<CheckoutSessionEffectiveDisplay>;
    customers: CheckoutSessionReadableCustomer[];
    pricing_plan_subscriptions: CheckoutSessionSubscription[];
    payment?: {
        customer_id?: string;
        customer_reference?: string;
        payment_acceptor_ids?: string[];
        store_payment_method?: boolean;
    };
    result?: unknown;
    /** Paths such as `checkout_session.customers.0.customer.email`; absent when nothing is missing. */
    missing_fields?: string[];
}

/** `GET` and `PATCH {transaction}/portal/portal-urls/{id}`. */
export interface CheckoutSessionPortalUrlResponse {
    object_type: 'PORTAL_URL';
    id: string;
    type: 'CHECKOUT_SESSION';
    status: CheckoutSessionPortalUrlStatus;
    checkout_session: CheckoutSession;
}

export type CheckoutSessionAddressPatch = Partial<Address>;

/** The fields of a shipping address a buyer may send; `reference` is refused. */
export interface CheckoutSessionShippingAddressPatch {
    description?: string | null;
    recipient?: ShippingAddressRecipient;
    address?: ShippingAddressAddress;
}

/**
 * The customer keys a buyer may send: the rest (`reference`, `locale`, …) is refused, and `null`
 * only clears the lists that take it.
 */
export interface CheckoutSessionCustomerPatch {
    /**
     * Only while `customer_type` is editable. The API clears the other type's block, so the session
     * has to be read again after sending it; a block of the new type may ride along, never alone.
     */
    type?: CheckoutSessionNewCustomerType;
    email?: string;
    custom_fields?: Record<string, unknown>[] | null;
    individual?: {
        name?: Partial<Pick<Name, 'first_name' | 'last_name' | 'infix'>>;
        residential_address?: CheckoutSessionAddressPatch;
    };
    organization?: {
        legal_name?: string;
        tax_id?: string;
        tax_ids?: Pick<TaxIdentifier, 'id' | 'type'>[] | null;
        registration_number?: string;
        tax_exempt?: boolean;
        tax_exempt_note?: string;
        registered_address?: CheckoutSessionAddressPatch;
        tax_registrations?: Record<string, unknown>[] | null;
    };
}

export interface CheckoutSessionCustomizationPatch {
    pricing_plan_schedule_id: string;
    seats_values?: ConfiguredMeterValue[];
    units?: ConfiguredMeterValue[];
    promotion_codes?: string[] | null;
}

/** `{}` leaves the customer alone; `shipping_addresses` is positional too, see the edit. */
export interface CheckoutSessionCustomerEntryPatch {
    customer?: CheckoutSessionCustomerPatch;
    /**
     * Entry k edits shipping address k, `{}` leaves it alone, one past the end adds an address and
     * `null` removes one the buyer added.
     */
    shipping_addresses?: (CheckoutSessionShippingAddressPatch | null)[];
}

export interface CheckoutSessionSubscriptionEntryPatch {
    pricing_plan_schedule_customizations?: CheckoutSessionCustomizationPatch[];
    shipping_address_reference?: string;
}

/** Positional: entry i edits entry i, and `{}` leaves it alone. */
export interface CheckoutSessionPatchBody {
    checkout_session: {
        expected_version: number;
        customers?: CheckoutSessionCustomerEntryPatch[];
        pricing_plan_subscriptions?: CheckoutSessionSubscriptionEntryPatch[];
    };
}

/** `POST {transaction}/portal/portal-urls/{id}/preview`. */
export interface CheckoutSessionPreview {
    invoices?: {
        customer_reference: string;
        customer_id?: string;
        invoice: Invoice;
        pricing_plan_subscription_references: string[];
    }[];
    /** Decimal strings such as `"268.00"`. */
    total?: {
        currency: string;
        amount_excl_tax: string;
        tax: string;
        amount_incl_tax: string;
    };
    per_subscription?: {
        pricing_plan_subscription_reference: string;
        invoice_infos: InvoiceInfo[];
    }[];
    checkout_session: { version: number; missing_fields?: string[] };
}

/** Every portal object an element can be given. */
export type PortalObject = PortalUrl | PayInvoicePortalUrl | CheckoutSessionPortalObject;
