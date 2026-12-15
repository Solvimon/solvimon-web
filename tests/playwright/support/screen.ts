import type { Locator, Page } from '@playwright/test';
import { installApiMock, type ApiMock, type EndpointName, type Responder } from './api-mock';
import { anAccessTokenResponse, type Json } from './fixtures';
import type { StripeStubConfig } from './stripe-stub';

/** The screens the test app can mount, as `createScreen` names them. */
export type ScreenId =
    | 'checkout'
    | 'checkout-session'
    | 'customer-overview'
    | 'subscription-management'
    | 'subscription-details'
    | 'pay-invoice'
    | 'payment-methods-management';

export interface ScreenOptions {
    /** `TEST` unless a test is about an environment the SDK has to refuse. */
    environment?: string;
    portalObject?: Json;
    configuration?: Json;
    /** Per-endpoint overrides, applied over whatever defaults the screen's harness declares. */
    mocks?: Partial<Record<EndpointName, Responder>>;
    /** How the stubbed Stripe.js behaves. */
    stripe?: Partial<StripeStubConfig>;
    /** Extra query parameters, for the cases a screen reads one. */
    query?: Record<string, string>;
    /** Seeded before the app boots. */
    sessionStorage?: Record<string, string>;
    /** Events the host cancels, for the flows where that hands the screen back to it. */
    cancelEvents?: string[];
    /** Service base URLs for this instance, in place of the ones its environment names. */
    apiUrls?: Record<string, string>;
    /** Where a gateway returns to, in place of the page the element is on. */
    returnUrl?: string;
    /** Stops a form with no country from looking it up, which calls a third party. */
    disableCountryLookup?: boolean;
}

/** Answered for every screen: each one exchanges the portal token before it does anything else. */
export const sharedMocks: Partial<Record<EndpointName, Responder>> = {
    accessToken: { body: anAccessTokenResponse() },
    refreshToken: { body: anAccessTokenResponse() },
};

/**
 * Installs the mocks, hands the test app its scenario and navigates. The app reads
 * `window.__SOLVIMON_TEST_CONFIG__`, which an init script puts in place before it boots.
 */
export async function mountScreen(
    page: Page,
    screen: ScreenId,
    options: ScreenOptions,
    defaults: Partial<Record<EndpointName, Responder>>,
): Promise<ApiMock> {
    const api = await installApiMock(page, { ...defaults, ...options.mocks });

    if (options.stripe) {
        api.stripe(options.stripe);
    }

    await page.addInitScript(
        (config) => {
            Object.assign(window, { __SOLVIMON_TEST_CONFIG__: config });
        },
        {
            screen,
            // The published environment, so nothing can resolve to internal infrastructure even if
            // a request were ever to escape the mocks.
            environment: options.environment ?? 'TEST',
            locale: 'en-US',
            portalObject: options.portalObject,
            configuration: options.configuration ?? {},
            ...(options.cancelEvents ? { cancelEvents: options.cancelEvents } : {}),
            ...(options.apiUrls ? { apiUrls: options.apiUrls } : {}),
            ...(options.returnUrl ? { returnUrl: options.returnUrl } : {}),
            ...(options.disableCountryLookup ? { disableCountryLookup: true } : {}),
        },
    );

    if (options.sessionStorage) {
        await page.addInitScript((entries: Record<string, string>) => {
            // Init scripts run in every frame, and the SDK's payment iframe is same-origin — seeding
            // there too would write the entries back after the screen has cleared them.
            if (window.top !== window) return;

            Object.entries(entries).forEach(([key, value]) => sessionStorage.setItem(key, value));
        }, options.sessionStorage);
    }

    const query = new URLSearchParams(options.query ?? {}).toString();
    await page.goto(query ? `/?${query}` : '/');

    return api;
}

/**
 * The options the SDK initialised the stubbed Stripe with, in order. `setup_future_usage` among
 * them is what asks Stripe to keep the method for later.
 */
export function stripeElementsOptions(page: Page): Promise<Record<string, unknown>[]> {
    return page.evaluate(() => {
        const recorded: unknown = Reflect.get(window, '__STRIPE_STUB_ELEMENTS__');
        return Array.isArray(recorded) ? recorded : [];
    });
}

/** How often the SDK asked Stripe about an intent it was redirected back from. */
export function stripeRetrievals(page: Page): Promise<number> {
    return page.evaluate(() => {
        const count: unknown = Reflect.get(window, '__STRIPE_STUB_RETRIEVALS__');
        return typeof count === 'number' ? count : 0;
    });
}

/** What the SDK asked the stubbed Stripe to change in place, in order. */
export function stripeElementsUpdates(page: Page): Promise<Record<string, unknown>[]> {
    return page.evaluate(() => {
        const recorded: unknown = Reflect.get(window, '__STRIPE_STUB_UPDATES__');
        return Array.isArray(recorded) ? recorded : [];
    });
}

export interface HostEvents {
    logs: RecordedLog[];
    errors: string[];
    ready: number;
    /** The actions a screen handed back to the host, in order. */
    actions: { action: string; detail: Record<string, unknown> }[];
    /** The events the host cancelled, in order. */
    cancelled: string[];
    /**
     * Rejections the SDK left unhandled. They surface on the host's page, where nothing of the
     * SDK can answer for them, so each one is a defect however harmless the call that left it.
     */
    unhandledRejections: string[];
}

/** The cancellation modal belongs to no one screen: both the details and management screens open it. */
export function subscriptionCancellationModal(page: Page) {
    return {
        error: page.locator('.sv-subscription-cancellation-modal__error'),
    };
}

/**
 * Every log the host received, as `level:code`. Both halves matter — the code is what a host
 * branches on, the level what it alerts on — and polling the list rather than a predicate says
 * what *was* logged when the one expected is missing.
 */
export async function logsReported(page: Page): Promise<string[]> {
    const { logs } = await hostEvents(page);

    return logs.map(({ level, code }) => `${level}:${code}`);
}

/**
 * Every code the host received, whatever level it came at. What a test asserting an *absence*
 * reads: a code that must not be reported must not be reported as a warning either.
 *
 * It is one sample, so an absence it reports is only true of that instant. A test that asserts one
 * needs something before it that says the work is over — the call it was waiting on, or what the
 * screen draws when it is done — or it answers before the log it is looking for could have arrived.
 */
export async function codesReported(page: Page): Promise<string[]> {
    const { logs } = await hostEvents(page);

    return logs.map(({ code }) => code);
}

/**
 * `level:path` for every entry whose context names the call it is about. What a test reads when
 * the code cannot tell two failures apart but the endpoint can — and the level still belongs with
 * it, because the request service reports an expected status with the same context as a warning.
 */
export async function pathsReported(page: Page): Promise<string[]> {
    const { logs } = await hostEvents(page);

    return logs.flatMap(({ level, context }) =>
        typeof context?.path === 'string' ? [`${level}:${context.path}`] : [],
    );
}

/**
 * The context of the first entry reported under `code`, or `undefined` when there is none. What a
 * test reads when the code says what failed and the context says which screen or list it was on.
 */
export async function contextReported(
    page: Page,
    code: string,
): Promise<Record<string, unknown> | undefined> {
    const { logs } = await hostEvents(page);

    return logs.find((log) => log.code === code)?.context;
}

/**
 * What the test app records of each entry the host's `onLog` was handed. The app derives its own
 * copy from `LogEntry`; this one is written out, because the SDK's export map does not resolve
 * from this project's tsconfig. Keep the two in step by hand until it does.
 */
export interface RecordedLog {
    level: string;
    code: string;
    message: string;
    /** What the SDK said about the failure — the path a request failed on, and the like. */
    context?: Record<string, unknown>;
}

/** What the host was told: the log sink it passed, and the events the custom element dispatched. */
export function hostEvents(page: Page): Promise<HostEvents> {
    return page.evaluate((): HostEvents => {
        const events: unknown = Reflect.get(window, '__SOLVIMON_EVENTS__');
        const read = (key: string): unknown =>
            typeof events === 'object' && events !== null ? Reflect.get(events, key) : undefined;

        const logs = read('logs');
        const errors = read('errors');
        const ready = read('ready');
        const actions = read('actions');
        const cancelled = read('cancelled');
        const unhandledRejections = read('unhandledRejections');

        return {
            logs: Array.isArray(logs) ? logs : [],
            errors: Array.isArray(errors) ? errors : [],
            ready: typeof ready === 'number' ? ready : 0,
            actions: Array.isArray(actions) ? actions : [],
            cancelled: Array.isArray(cancelled) ? cancelled : [],
            unhandledRejections: Array.isArray(unhandledRejections) ? unhandledRejections : [],
        };
    });
}

/**
 * solvimon-ui's `Button` drops a click that lands within 500ms of the one before it, so clicks fired
 * back to back never reach the SDK and a test of its own guard against a double submit passes
 * whatever that guard does. Spaced past that window, each click after the first does reach it.
 */
const BUTTON_DOUBLE_CLICK_WINDOW_MS = 500;

export async function clickRepeatedly(button: Locator, times: number): Promise<void> {
    for (let click = 0; click < times; click += 1) {
        if (click > 0) await button.page().waitForTimeout(BUTTON_DOUBLE_CLICK_WINDOW_MS + 100);
        // Forced, so a button the SDK disabled meanwhile is clicked at rather than waited for.
        await button.click({ force: click > 0 });
    }
}
