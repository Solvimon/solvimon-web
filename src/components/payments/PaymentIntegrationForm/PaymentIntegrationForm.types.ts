import type {
    Address,
    Amount,
    AuthorizePaymentInitPricingPlanSubscriptionContext,
    AuthorizePaymentPayload,
    Customer,
    Name,
    Invoice,
    PaymentGatewayVariant,
    PaymentMethodOptionResponseEntry,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';
import type { SdkError } from '@/types/errors';

export interface ChargeOnDemandAuthorizationContext {
    type: 'CHARGE_ON_DEMAND';
    charge_on_demand: {
        pricing_plan_schedule_id: string;
        pricing_items: Array<{ pricing_item_id: string }>;
    };
}

/** Not in `@solvimon/solvimon-types` yet. */
export interface ShippingAddressDetails {
    reference: string;
    recipient: {
        type: Customer['type'];
        individual?: { name: Name };
        organization?: { company_name: string; attention_name?: string };
        phone_number: string;
        email: string;
    };
    address: Address;
}

export interface CheckoutAuthorizationContext extends AuthorizePaymentInitPricingPlanSubscriptionContext {
    init_pricing_plan_subscription: AuthorizePaymentInitPricingPlanSubscriptionContext['init_pricing_plan_subscription'] & {
        shipping_address_details?: ShippingAddressDetails;
    };
}

/**
 * Not in `@solvimon/solvimon-types` yet. The session decides the payer, the amount and the payment
 * method; `version` is the one the price on screen was previewed at.
 */
export interface CheckoutSessionAuthorizationContext {
    type: 'CHECKOUT_SESSION';
    checkout_session: { portal_url_id: string; version: number };
}

export type PaymentAuthorizationContext =
    | AuthorizePaymentPayload['context']
    | CheckoutAuthorizationContext
    | ChargeOnDemandAuthorizationContext
    | CheckoutSessionAuthorizationContext;

interface BasePaymentIntegrationFormProps {
    paymentMethodOptions: PaymentMethodOptionsResponse;
    countryCode: string;
    invoiceId?: Invoice['id'];
    variant: 'AUTHORIZE' | 'TOKENIZE';
    amount: Amount;
    selectedOption?: string;
    /**
     * Whether the gateway form opens on its first method, which also selects it. Off where
     * something else on screen is already the customer's choice.
     *
     * @default true
     */
    openFirstPaymentMethod?: boolean;
    email?: string;
    name?: string;
    validateOnSubmit?: () => Promise<boolean>;
    context?: PaymentAuthorizationContext;
    forceStorePaymentMethod?: boolean;
    storePaymentMethod?: boolean;
    /**
     * Whether the screen sends the customer somewhere else once the payment goes through, so the
     * success card can say so. Only the screen knows: the same form ends a checkout that redirects
     * to the merchant and an invoice payment that stays where it is.
     */
    redirectsOnSuccess?: boolean;
    /**
     * Legal name of the party collecting the money, named in the SEPA mandate. Only the screen
     * knows it — it comes off the invoice when paying one and off the subscription in checkout —
     * and the mandate falls back to unnamed wording without it.
     */
    billingEntityName?: string;
    /**
     * Whether a payment that did not start in one of these forms is on its way — an express wallet
     * sheet the screen mounts beside them. Only the screen sees both, and these forms take a
     * payment without being asked, so they are held off until it is over.
     */
    paymentInFlightElsewhere?: boolean;
}

export interface AuthorizePaymentIntegrationFormProps extends BasePaymentIntegrationFormProps {
    customerId?: Customer['id'];
    variant: 'AUTHORIZE';
    context: PaymentAuthorizationContext;
}

export interface TokenizePaymentIntegrationFormProps extends BasePaymentIntegrationFormProps {
    customerId: Customer['id'];
    variant: 'TOKENIZE';
}

export type PaymentIntegrationFormProps =
    | AuthorizePaymentIntegrationFormProps
    | TokenizePaymentIntegrationFormProps;

export type SelectedPaymentMethod = {
    paymentGatewayVariant: PaymentGatewayVariant;
    paymentMethodType: string;
    /** Selected by the form itself while it renders, rather than by the customer. */
    isAutomatic?: boolean;
};

export interface PaymentIntegrationFormEmits {
    /**
     * Emitted when a payment method is selected.
     */
    (e: 'select', payload: SelectedPaymentMethod): void;
    /**
     * Emitted when a payment fails.
     */
    (e: 'payment-failed', error: SdkError): void;
    /**
     * Emitted when a payment is successful.
     */
    (e: 'payment-success'): void;
    /**
     * Emitted when a submit is not sent. `NO_PAYMENT_METHOD` means no payment method is open in
     * the form, so there are no fields of its own to mark.
     */
    (e: 'invalid', reason?: 'NO_PAYMENT_METHOD'): void;
    /**
     * Emitted when a payment is sent, including one the form started itself: Enter in a card field
     * or a wallet's own button. The screen waits on it as on one its own button sent.
     */
    (e: 'submitting'): void;
    /**
     * Emitted when the gateway hands the customer a step to complete inside the form, such as a 3DS
     * challenge. The payment is still on its way, but the form has to stay within reach.
     */
    (e: 'action-required'): void;
    /**
     * Emitted when the payment integration form is ready and the payment integration form is initialized.
     */
    (e: 'ready'): void;
}

/** What every gateway-specific form is handed for the one option it renders. */
export interface PaymentIntegrationVariantProps {
    countryCode: string;
    customerId?: Customer['id'];
    invoiceId?: Invoice['id'];
    paymentMethodOptionResponseEntry: PaymentMethodOptionResponseEntry;
    variant: 'TOKENIZE' | 'AUTHORIZE';
    selected: boolean;
    amount: Amount;
    validateOnSubmit?: () => Promise<boolean>;
    /**
     * Whether this form may take a payment right now, for the one path that takes one without a
     * validation to hold it off first: confirming a gateway redirect the customer came back from.
     * `false` means another payment is already on its way and this one must not be sent, since
     * nothing would be left to report its outcome to.
     */
    canTakePayment?: () => boolean;
    context?: PaymentAuthorizationContext;
    forceStorePaymentMethod?: boolean;
    storePaymentMethod?: boolean;
    redirectsOnSuccess?: boolean;
    /** Named in the SEPA mandate. See the note on the same prop in the base props. */
    billingEntityName?: string;
    /** Opens no method by itself, so the form selects nothing until the customer does. */
    collapsed?: boolean;
}

export type PaymentIntegrationVariantEmits = PaymentIntegrationFormEmits;
