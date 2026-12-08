import type { Page, Request } from '@playwright/test';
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
    /** Gives every subscription a plan with usage prices on it. */
    usagePrices?: boolean;
    gateways?: ('STRIPE' | 'ADYEN')[];
}

/** Reads a value the mock holds as JSON, without claiming to know more about it than that. */
function record(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null
        ? Object.fromEntries(Object.entries(value))
        : {};
}

function list(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.map(record) : [];
}

const sessionOf = (portalUrl: Record<string, unknown>) => record(portalUrl.checkout_session);

const without = (source: Record<string, unknown>, ...keys: string[]) =>
    Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)));

/**
 * The API fills in a subscription's plan and billing entity only for `expand[]=ALL`, so neither is
 * answered without it. The screen asks expanded; a change that stopped would leave every plan
 * missing, which is what this makes a test notice.
 */
function readSession(session: Json, request: Request): Json {
    if (new URL(request.url()).searchParams.has('expand[]')) return session;

    const checkoutSession = sessionOf(session);

    return {
        ...session,
        checkout_session: {
            ...checkoutSession,
            pricing_plan_subscriptions: list(checkoutSession.pricing_plan_subscriptions).map(
                (subscription) =>
                    without(subscription, 'pricing_plan_schedule_infos', 'billing_entity'),
            ),
        },
    };
}

/**
 * A PATCH answers with the session the edit was applied to, one version on. Answering with the
 * session as it was would quietly undo what the buyer typed, and nothing would ever exercise the
 * version handshake the session is built on.
 */
function savedSession(session: Json, request: Request): Json {
    let body: unknown;
    try {
        body = request.postDataJSON();
    } catch {
        body = undefined;
    }

    const checkoutSession = sessionOf(session);
    const edits = list(sessionOf(record(body)).customers);

    const merge = (customer: Record<string, unknown>, index: number) => {
        const edit = record(record(edits[index]).customer);
        if (Object.keys(edit).length === 0) return customer;

        const current = record(customer.customer);
        const organization = record(edit.organization);

        return {
            ...customer,
            customer: {
                ...current,
                ...edit,
                ...(Object.keys(organization).length > 0
                    ? { organization: { ...record(current.organization), ...organization } }
                    : {}),
            },
        };
    };

    return {
        ...session,
        checkout_session: {
            ...checkoutSession,
            version: Number(checkoutSession.version ?? 1) + 1,
            customers: list(checkoutSession.customers).map(merge),
        },
    };
}

/**
 * A session the buyer can pay, before a test overrides the part it is about. The session and its
 * preview agree on which subscriptions are being bought, so the order summary adds up.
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
        checkoutSession: (request) => ({ body: readSession(session, request) }),
        updateCheckoutSession: (request) => ({ body: savedSession(session, request) }),
        checkoutSessionPreview: {
            body: aCheckoutSessionPreview({
                ...(options.missingFields ? { missingFields: options.missingFields } : {}),
                ...(options.customers
                    ? { customerReferences: options.customers.map(({ reference }) => reference) }
                    : {}),
                ...(options.subscriptions
                    ? { subscriptionReferences: options.subscriptions.map((s) => s.reference) }
                    : {}),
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
export { stripeRetrievals } from './screen';

export function checkoutSession(page: Page) {
    return {
        ...checkout(page),
        /** The screen a link that can no longer be used ends on. */
        ended: page.locator('.sv-checkout-ended'),
        /** The order summary's breakdown per customer, which only a session has. */
        summarySections: page.locator('.sv-order-summary__section'),
    };
}
