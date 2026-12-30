import type { Page, Request, Route } from '@playwright/test';
import { TEST_APP_HOST, TEST_APP_PORT, CONSUMER_HOST_PORT } from '../../../global.config';
import { stripeStubScript, type StripeStubConfig } from './stripe-stub';

/**
 * There is no API and no test environment behind this suite, so every request the SDK makes is
 * answered here and then asserted on. With a mocked backend the payload the SDK sends is as much
 * the subject of a test as what the screen renders off the response.
 *
 * Two rules hold it together:
 * 1. Every request is routed. Anything not matched below is recorded as unmatched and aborted, so
 *    a call added to a screen cannot silently escape to a real host — `identity.solvimon.com` and
 *    `api.solvimon.com` are live hosts, and the suite must never be able to reach them. Only the
 *    endpoints the checkout actually reaches are listed: anything else it calls has to show up as
 *    an unmatched call rather than be quietly answered.
 * 2. Responses are declared per test. The defaults are a starting point each test overrides for
 *    the case it is about, never a fixed world all tests read from.
 */

const APP_ORIGIN = `https://${TEST_APP_HOST}:${TEST_APP_PORT}`;
/** The consumer host suite serves its own static page; its assets are the page's, not the API's. */
const CONSUMER_HOST_ORIGIN = `http://127.0.0.1:${CONSUMER_HOST_PORT}`;
const PAGE_ORIGINS = new Set([APP_ORIGIN, CONSUMER_HOST_ORIGIN]);

/** The endpoints the checkout reaches, matched on path so the environment stays out of the specs. */
export const ENDPOINTS = {
    /** `AuthProvider` exchanges the portal token for an access token before anything else runs. */
    accessToken: { method: 'POST', path: '/v1/oauth/token' },
    /** Fired on a 30s interval, so a long test will see it. */
    refreshToken: { method: 'POST', path: '/v1/oauth/refresh-token' },
    customer: { method: 'GET', path: /^\/v1\/portal\/customers\/[^/]+$/ },
    updateCustomer: { method: 'PATCH', path: /^\/v1\/portal\/customers\/[^/]+$/ },
    validateTaxId: { method: 'POST', path: '/v1/portal/customers/validate-tax-id' },
    walletBalances: { method: 'POST', path: /^\/v1\/portal\/customers\/[^/]+\/wallets\/balance$/ },
    subscription: { method: 'GET', path: /^\/v1\/portal\/pricing-plan-subscriptions\/[^/]+$/ },
    subscriptions: { method: 'GET', path: '/v1/portal/pricing-plan-subscriptions' },
    cancelSubscription: {
        method: 'POST',
        path: /^\/v1\/portal\/pricing-plan-subscriptions\/[^/]+\/cancel$/,
    },
    onDemandPricingItems: {
        method: 'GET',
        path: /^\/v1\/portal\/pricing-plan-schedules\/[^/]+\/on-demand-pricing-items$/,
    },
    chargeOnDemandPricingItems: {
        method: 'POST',
        path: /^\/v1\/portal\/pricing-plan-schedules\/[^/]+\/on-demand-pricing-items$/,
    },
    createPricingPlanSchedule: { method: 'POST', path: '/v1/portal/pricing-plan-schedules' },
    setSubscriptionPaymentMethod: {
        method: 'POST',
        path: /^\/v1\/portal\/pricing-plan-subscriptions\/[^/]+\/update-payment-method$/,
    },
    setSubscriptionPaymentAcceptors: {
        method: 'POST',
        path: /^\/v1\/portal\/pricing-plan-subscriptions\/[^/]+\/set-payment-acceptors$/,
    },
    changeSubscriptionPlan: {
        method: 'POST',
        path: /^\/v1\/portal\/pricing-plan-subscriptions\/[^/]+\/change-plan$/,
    },
    pricingPlanGroup: {
        method: 'GET',
        path: /^\/v1\/portal\/pricing-plan-subscriptions\/[^/]+\/pricing-plan-group$/,
    },
    /** A `SIGNED_TOKEN` link exchanges its handle here before anything else runs. */
    portalToken: { method: 'POST', path: '/v1/portal/token' },
    checkoutSession: { method: 'GET', path: /^\/v1\/portal\/portal-urls\/[^/]+$/ },
    updateCheckoutSession: { method: 'PATCH', path: /^\/v1\/portal\/portal-urls\/[^/]+$/ },
    checkoutSessionPreview: {
        method: 'POST',
        path: /^\/v1\/portal\/portal-urls\/[^/]+\/preview$/,
    },
    invoices: { method: 'GET', path: '/v1/portal/invoices' },
    invoice: { method: 'GET', path: /^\/v1\/portal\/invoices\/[^/]+$/ },
    invoicePdf: { method: 'GET', path: /^\/v1\/portal\/invoices\/[^/]+\/pdf$/ },
    invoicePreview: { method: 'POST', path: '/v1/portal/invoices/preview' },
    changePlanInvoicePreview: { method: 'POST', path: '/v1/portal/invoices/change-plan/preview' },
    paymentMethods: { method: 'GET', path: '/v1/portal/payment-methods' },
    paymentAcceptors: { method: 'GET', path: '/v1/portal/payment-acceptors' },
    shippingAddresses: { method: 'GET', path: '/v1/portal/shipping-addresses' },
    createShippingAddress: { method: 'POST', path: '/v1/portal/shipping-addresses' },
    deleteShippingAddress: {
        method: 'POST',
        path: /^\/v1\/portal\/shipping-addresses\/[^/]+\/deprecate$/,
    },
    updatePaymentMethod: { method: 'PATCH', path: /^\/v1\/portal\/payment-methods\/[^/]+$/ },
    tokenizePaymentMethod: { method: 'POST', path: '/v1/portal/payment-methods/tokenize' },
    paymentMethodOptions: { method: 'POST', path: '/v1/portal/payment-method-options' },
    createAutoTopUpConfig: { method: 'POST', path: '/v1/portal/auto-top-up-configs' },
    chargeOnDemandInvoice: {
        method: 'POST',
        path: '/v1/portal/invoices/charge-on-demand-pricing-items',
    },
    payments: { method: 'GET', path: '/v1/portal/payments' },
    authorizePayment: { method: 'POST', path: '/v1/portal/payments/authorize' },
    verifyPaymentDetails: { method: 'POST', path: '/v1/portal/payments/verify-details' },
    /**
     * Where the SDK reports its own errors and warnings. Answered `204` by default for every test,
     * since an element that fails reports on its own and nothing in a test asks it to.
     */
    telemetry: { method: 'POST', path: '/v1/portal/telemetry/solvimon-web' },
    /** Third party: stubbed in place of the real Stripe.js. See `stripe-stub.ts`. */
    stripeScript: { method: 'GET', host: 'js.stripe.com' },
} as const satisfies Record<string, EndpointMatcher>;

interface EndpointMatcher {
    method: string;
    host?: string;
    path?: string | RegExp;
}

export type EndpointName = keyof typeof ENDPOINTS;

/** What a test asserts on after the fact. `body` is the parsed JSON payload, if the call had one. */
export interface RecordedCall {
    /** Position among every recorded call, so a test can assert one preceded another. */
    order: number;
    url: string;
    method: string;
    headers: Record<string, string>;
    body: unknown;
}

export interface MockResponse {
    /** Defaults to 200. */
    status?: number;
    body?: unknown;
    /** Held for this many ms before answering, so pending states can be asserted on. */
    delayMs?: number;
}

/**
 * A single response, one per call in order (the last repeats once the list runs out), or a function
 * of the request for anything those two cannot express.
 */
export type Responder = MockResponse | MockResponse[] | ((request: Request) => MockResponse);

export interface ApiMock {
    /** Answers `endpoint` from here on, replacing whatever was set before. */
    on(endpoint: EndpointName, responder: Responder): ApiMock;
    /** Every call to `endpoint`, in order — so a test can assert it happened once and not twice. */
    calls(endpoint: EndpointName): RecordedCall[];
    /** The most recent call, which is what most assertions read. */
    lastCall(endpoint: EndpointName): RecordedCall | undefined;
    /** Resolves once `endpoint` has been called `count` times. */
    waitForCall(endpoint: EndpointName, count?: number): Promise<RecordedCall>;
    /** Anything the catch-all caught. Asserted empty at the end of every test. */
    unmatchedCalls(): RecordedCall[];
    /** Page navigations away from the test app — where the checkout sends the customer afterwards. */
    navigations(): string[];
    /** How the stubbed Stripe.js behaves. Read when the frame loads the script. */
    stripe(config: Partial<StripeStubConfig>): ApiMock;
}

function endpointNames(): EndpointName[] {
    return Object.keys(ENDPOINTS).filter(isEndpointName);
}

function isEndpointName(name: string): name is EndpointName {
    return name in ENDPOINTS;
}

function matches(matcher: EndpointMatcher, request: Request, url: URL): boolean {
    if (matcher.method !== request.method()) return false;
    if (matcher.host && matcher.host !== url.host) return false;
    if (typeof matcher.path === 'string' && matcher.path !== url.pathname) return false;
    if (matcher.path instanceof RegExp && !matcher.path.test(url.pathname)) return false;

    return true;
}

function resolveResponse(responder: Responder, request: Request, callIndex: number): MockResponse {
    if (typeof responder === 'function') return responder(request);
    if (Array.isArray(responder)) {
        return responder[Math.min(callIndex, responder.length - 1)] ?? {};
    }

    return responder;
}

async function recordOf(request: Request, order: number): Promise<RecordedCall> {
    let body: unknown;
    try {
        body = request.postDataJSON();
    } catch {
        body = request.postData() ?? undefined;
    }

    return {
        order,
        url: request.url(),
        method: request.method(),
        headers: await request.allHeaders(),
        body,
    };
}

/**
 * What identity itself answers with. The token calls are credentialed — they carry the
 * `refresh-token` cookie — and a credentialed request rejects a wildcard in any of these three:
 * the origin has to be named, and `*` in the method and header lists matches a method and a header
 * literally called `*`. A wildcard here fails the calls in the browser rather than in a mock, so
 * the screen never mounts and every test waits out its timeout.
 */
const CORS_HEADERS = {
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'Authorization,Content-Type,X-Client-Version',
};

/**
 * The same headers, naming the page that asked. Two suites drive these mocks from two origins, and
 * the origin cannot be a wildcard for the reason above, so it is echoed rather than hard-coded.
 */
const corsHeadersFor = (request: Request) => ({
    ...CORS_HEADERS,
    'access-control-allow-origin': request.headers().origin ?? APP_ORIGIN,
});

/**
 * Installs the route handlers on `page`. Must run before navigating, because the token exchange
 * starts as soon as the screen mounts.
 */
export async function installApiMock(
    page: Page,
    defaults: Partial<Record<EndpointName, Responder>> = {},
): Promise<ApiMock> {
    const responders = new Map<EndpointName, Responder>();
    // Reporting is on unless a test switches it off, so it is answered unless a test says otherwise.
    responders.set('telemetry', { status: 204 });
    endpointNames().forEach((name) => {
        const responder = defaults[name];
        if (responder) responders.set(name, responder);
    });
    const recorded = new Map<EndpointName, RecordedCall[]>();
    const unmatched: RecordedCall[] = [];
    const navigations: string[] = [];
    let order = 0;
    const waiters: { endpoint: EndpointName; count: number; resolve: (c: RecordedCall) => void }[] =
        [];
    const stripeConfig: StripeStubConfig = {
        confirmationTokenId: 'ctoken_test_default',
        submitError: undefined,
        confirmationTokenError: undefined,
        nextActionError: undefined,
    };

    const record = (endpoint: EndpointName, call: RecordedCall) => {
        const calls = recorded.get(endpoint) ?? [];
        calls.push(call);
        recorded.set(endpoint, calls);

        waiters
            .filter((waiter) => waiter.endpoint === endpoint && waiter.count <= calls.length)
            .forEach((waiter) => {
                waiter.resolve(call);
                waiters.splice(waiters.indexOf(waiter), 1);
            });
    };

    const findEndpoint = (request: Request, url: URL): EndpointName | undefined =>
        endpointNames().find((name) => matches(ENDPOINTS[name], request, url));

    const handle = async (route: Route) => {
        const request = route.request();
        const url = new URL(request.url());

        // The page itself, its modules and its assets are served as usual, whichever page it is.
        if (PAGE_ORIGINS.has(url.origin)) {
            return route.continue();
        }

        // Every mocked host is cross-origin, so the browser preflights the calls that carry an
        // Authorization header. Answered here rather than recorded — it is the browser's request,
        // not the SDK's.
        if (request.method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: corsHeadersFor(request) });
        }

        // The checkout sends the customer on to the merchant's success url when the payment goes
        // through. Answered with a blank page so the navigation completes and can be asserted on,
        // rather than aborted as an escaped request.
        if (request.isNavigationRequest()) {
            navigations.push(request.url());
            return route.fulfill({
                status: 200,
                contentType: 'text/html',
                body: '<!doctype html><title>External page</title>',
            });
        }

        const endpoint = findEndpoint(request, url);

        if (!endpoint) {
            unmatched.push(await recordOf(request, order++));
            return route.abort('failed');
        }

        const callIndex = recorded.get(endpoint)?.length ?? 0;
        record(endpoint, await recordOf(request, order++));

        if (endpoint === 'stripeScript') {
            return route.fulfill({
                status: 200,
                contentType: 'application/javascript',
                headers: corsHeadersFor(request),
                body: stripeStubScript(stripeConfig),
            });
        }

        const responder = responders.get(endpoint);

        if (!responder) {
            // Matched but undeclared: a test reached an endpoint it never said anything about.
            // Answering 501 makes that read as itself rather than as a request that hung.
            return route.fulfill({
                status: 501,
                contentType: 'application/json',
                headers: corsHeadersFor(request),
                body: JSON.stringify({ message: `No mock declared for "${endpoint}"` }),
            });
        }

        const response = resolveResponse(responder, request, callIndex);

        if (response.delayMs) {
            await new Promise((resolve) => setTimeout(resolve, response.delayMs));
        }

        return route.fulfill({
            status: response.status ?? 200,
            contentType: 'application/json',
            headers: corsHeadersFor(request),
            body: JSON.stringify(response.body ?? {}),
        });
    };

    await page.route('**/*', (route) => {
        void handle(route).catch(() => route.abort('failed'));
    });

    const api: ApiMock = {
        on(endpoint, responder) {
            responders.set(endpoint, responder);
            return api;
        },
        calls: (endpoint) => recorded.get(endpoint) ?? [],
        lastCall: (endpoint) => (recorded.get(endpoint) ?? []).at(-1),
        waitForCall(endpoint, count = 1) {
            const calls = recorded.get(endpoint) ?? [];
            if (calls.length >= count) return Promise.resolve(calls[count - 1]!);

            return new Promise((resolve) => waiters.push({ endpoint, count, resolve }));
        },
        unmatchedCalls: () => unmatched,
        navigations: () => navigations,
        stripe(config) {
            Object.assign(stripeConfig, config);
            return api;
        },
    };

    return api;
}
