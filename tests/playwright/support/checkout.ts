import type { Page } from '@playwright/test';
import type { ApiMock, EndpointName, Responder } from './api-mock';
import { mountScreen, sharedMocks, type ScreenOptions } from './screen';
import {
    anInvoicePreview,
    aPortalObject,
    aSubscription,
    billingPeriodKey,
    MONTHLY,
    paymentMethodOptions,
    type BillingPeriod,
    type Json,
} from './fixtures';

/**
 * What a working checkout answers with, before a test overrides the part it is about. The amounts
 * are per billing period, so a plan with more than one is priced differently for each without the
 * test having to hand-write a responder.
 */
const DEFAULT_PERIOD_TOTALS: Record<string, string> = {
    [billingPeriodKey(MONTHLY)]: '20.00',
    'YEAR:1': '200.00',
};

export interface MountOptions extends ScreenOptions {
    configuration?: {
        email?: string;
        countryCode?: string;
        enabledPricingIds?: string[];
        couponCode?: string;
    };
    /** Overrides the subscription the screen loads; defaults to a plain monthly plan. */
    subscription?: Json;
    /** Total per billing period key (`MONTH:1`), for the preview the default responder returns. */
    periodTotals?: Record<string, string>;
    /** The plan bills a trial first — the screen then reads `first_invoice` as the trial invoice. */
    trial?: boolean;
    /** Answers the preview with a usage-based invoice. */
    usageBased?: boolean;
    gateways?: ('STRIPE' | 'ADYEN')[];
    /** Mounts the checkout for a shipped order, as the portal setting does. */
    useShippingAddresses?: boolean;
}

/** The billing period a preview request is asking about, which decides what it is answered with. */
function requestedBillingPeriod(body: unknown): BillingPeriod | undefined {
    if (typeof body !== 'object' || body === null) return undefined;

    const customizations = Reflect.get(body, 'pricing_plan_schedule_customizations');
    if (!Array.isArray(customizations)) return undefined;

    for (const customization of customizations) {
        const period = Reflect.get(Object(customization), 'billing_period');
        if (period) return period;
    }

    return undefined;
}

function defaultMocks(options: MountOptions): Partial<Record<EndpointName, Responder>> {
    const periodTotals = { ...DEFAULT_PERIOD_TOTALS, ...options.periodTotals };
    const subscription = options.subscription ?? aSubscription();

    return {
        ...sharedMocks,
        subscription: { body: subscription },
        invoicePreview: (request) => {
            const period = requestedBillingPeriod(request.postDataJSON());
            const total =
                (period && periodTotals[billingPeriodKey(period)]) ?? periodTotals['MONTH:1'];

            return {
                body: anInvoicePreview({
                    total,
                    billingPeriod: period ?? MONTHLY,
                    usageBased: options.usageBased,
                    ...(options.trial ? { trialTotal: '0.00' } : {}),
                }),
            };
        },
        paymentMethodOptions: { body: paymentMethodOptions({ gateways: options.gateways }) },
        geoLocation: { body: { ip: '203.0.113.1', country: 'NL' } },
    };
}

export function mountCheckout(page: Page, options: MountOptions = {}): Promise<ApiMock> {
    return mountScreen(
        page,
        'checkout',
        {
            ...options,
            portalObject:
                options.portalObject ??
                aPortalObject({ useShippingAddresses: options.useShippingAddresses }),
        },
        defaultMocks(options),
    );
}

/** The parts of the screen the specs reach for, named once so a class change lands in one place. */
export function checkout(page: Page) {
    return {
        screen: page.locator('.sv-checkout'),
        unavailable: page.locator('.sv-checkout--error'),
        paid: page.locator('.sv-checkout--paid'),
        title: page.locator('.sv-checkout__title'),
        orderSummary: page.locator('.sv-checkout__order-summary'),
        /** The collapsed summary the screen puts above the form when it renders narrow. */
        narrowOrderSummary: page.locator('.sv-checkout__mobile-order-summary'),
        completedCard: page.locator('.sv-checkout__completed-payment'),
        planCustomization: page.locator('.sv-checkout__plan-customization'),
        seats: page.locator('.sv-plan-customization__seats input[type="number"]').first(),
        form: page.locator('.sv-checkout__customer-form'),
        /** The toggle's own input is visually hidden, so the label is what a customer clicks. */
        companyPurchase: page.getByText('I am purchasing on behalf of a company'),
        email: page.locator('input[name="email"]'),
        country: page.locator('input[name="country"]'),
        legalName: page.locator('input[name="legal_name"]'),
        vatNumber: page.locator('input[name="vat_number"]'),
        addressLine1: page.locator('input[name="address_line_1"]'),
        postalCode: page.locator('input[name="postal_code"]'),
        city: page.locator('input[name="city"]'),
        state: page.locator('input[name="state"]'),
        shippingAddress: page.locator('.sv-checkout__shipping-address'),
        shippingLastName: page.locator('input[name="shipping_last_name"]'),
        shippingAddressLine1: page.locator('input[name="shipping_address_line_1"]'),
        shippingPostalCode: page.locator('input[name="shipping_postal_code"]'),
        shippingCity: page.locator('input[name="shipping_city"]'),
        shippingPhoneNumber: page.locator('input[name="shipping_phone_number"]'),
        /** The phone field as a whole, which shows its error below the inputs. */
        shippingPhoneField: page.locator('.sv-checkout__shipping-phone-number'),
        billingAddress: page.locator('.sv-checkout__billing-address'),
        /** The checkbox's own input is visually hidden, so the label is what a customer clicks. */
        billingSameAsShipping: page.getByText('Billing address is the same as shipping address'),
        paymentMethods: page.locator('.sv-checkout__payment-methods'),
        paymentForm: page.locator('.sv-checkout__payment-form'),
        paymentMethodsEmpty: page.locator('.sv-checkout__payment-methods-empty'),
        paymentMethodsError: page.locator('.sv-checkout__payment-methods-error'),
        paymentMethodsRetry: page.locator('.sv-checkout__payment-methods-retry'),
        promotionCode: page.locator('.sv-checkout__promotion-code'),
        promotionError: page.locator('.sv-checkout__promotion-error'),
        /** What the VAT number check says, above the pay button it holds up. */
        taxIdError: page.locator('.sv-checkout__tax-id-error'),
        submit: page.locator('.sv-checkout__submit'),
        /** The stubbed Stripe payment element, which lives in the SDK's own iframe. */
        stripeElement: page
            .frameLocator('iframe')
            .locator('[data-testid="stripe-payment-element"]'),
        stripeCardNumber: page.frameLocator('iframe').getByTestId('stripe-card-number'),
    };
}

export {
    hostEvents,
    stripeElementsOptions,
    stripeElementsUpdates,
    logsReported,
    codesReported,
} from './screen';
