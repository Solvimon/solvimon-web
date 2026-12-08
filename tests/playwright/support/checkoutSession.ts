import type { Page } from '@playwright/test';
import type { ApiMock, EndpointName, Responder } from './api-mock';
import { mountScreen, sharedMocks, type ScreenOptions } from './screen';
import { checkout } from './checkout';
import {
    aCheckoutSession,
    aCheckoutSessionPortalObject,
    aCheckoutSessionPreview,
    aPortalTokenResponse,
    paymentMethodOptions,
    type Json,
    type SessionCustomer,
    type SessionSubscription,
} from './fixtures';

export interface SessionMountOptions extends ScreenOptions {
    /** Overrides the whole session the screen reads; the options below build one instead. */
    session?: Json;
    customers?: SessionCustomer[];
    subscriptions?: SessionSubscription[];
    /** What the buyer still has to fill in before the session may be paid. */
    missingFields?: string[];
    note?: string;
    /** The combined total the preview answers with. */
    total?: string;
    /** Gives every subscription a plan with usage prices on it. */
    usagePrices?: boolean;
    gateways?: ('STRIPE' | 'ADYEN')[];
}

/**
 * A session the buyer can pay, before a test overrides the part it is about. The session and its
 * preview agree on the version, because the screen re-prices whenever the preview falls behind.
 */
function defaultMocks(options: SessionMountOptions): Partial<Record<EndpointName, Responder>> {
    const session =
        options.session ??
        aCheckoutSession({
            ...(options.customers ? { customers: options.customers } : {}),
            ...(options.subscriptions ? { subscriptions: options.subscriptions } : {}),
            ...(options.missingFields ? { missingFields: options.missingFields } : {}),
            ...(options.note ? { note: options.note } : {}),
            ...(options.usagePrices ? { usagePrices: true } : {}),
        });

    return {
        ...sharedMocks,
        // A session link signs in with its handle, not with an identity token.
        portalToken: { body: aPortalTokenResponse() },
        checkoutSession: { body: session },
        updateCheckoutSession: { body: session },
        checkoutSessionPreview: {
            body: aCheckoutSessionPreview({
                ...(options.total ? { total: options.total } : {}),
                ...(options.missingFields ? { missingFields: options.missingFields } : {}),
            }),
        },
        paymentMethodOptions: { body: paymentMethodOptions({ gateways: options.gateways }) },
        geoLocation: { body: { ip: '203.0.113.1', country: 'NL' } },
    };
}

export function mountCheckoutSession(
    page: Page,
    options: SessionMountOptions = {},
): Promise<ApiMock> {
    return mountScreen(
        page,
        'checkout-session',
        { ...options, portalObject: options.portalObject ?? aCheckoutSessionPortalObject() },
        defaultMocks(options),
    );
}

/**
 * The session screen is the checkout screen with another data source behind it, so its parts are
 * the checkout's. Only what a session has of its own is named here.
 */
export function checkoutSession(page: Page) {
    return {
        ...checkout(page),
        /** One per customer the session asks the buyer about, in the session's order. */
        customerForms: page.locator('.sv-checkout__customer-form'),
        /** The screen a link that can no longer be used ends on. */
        ended: page.locator('.sv-checkout-ended'),
    };
}

export { hostEvents } from './screen';
