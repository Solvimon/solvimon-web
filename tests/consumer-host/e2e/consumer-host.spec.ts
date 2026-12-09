import { test, expect, type Page } from '@playwright/test';
import { installApiMock, type ApiMock } from '../../playwright/support/api-mock';
import { sharedMocks } from '../../playwright/support/screen';
import {
    aCheckoutSession,
    aCheckoutSessionPortalObject,
    aCheckoutSessionPreview,
    aPortalTokenResponse,
    paymentMethodOptions,
    CHECKOUT_SESSION_PORTAL_URL_ID,
    type Json,
} from '../../playwright/support/fixtures';

/**
 * What a host that is not us gets. The page is plain TypeScript with no framework of its own,
 * built by a bundler against the package as `npm pack` produces it — so the entry points, the
 * `exports` map, the peer dependency and the styling all have to hold up without the workspace.
 *
 * Every finding of the 1.0 epic was invisible to CI because the only browser fixture was our own
 * Vue app linked to the workspace. These are the scenarios that would have caught them.
 */

interface Scenario {
    name: string;
    portalObject?: Json;
    tagPrefix?: string;
    cancelEvents?: string[];
}

interface HostState {
    events: { name: string; detail: unknown }[];
    results: { id: string; status: string; error?: string; isTagConflict?: boolean }[];
    ready: number;
}

const sessionMocks = (session: Json = aCheckoutSession()) => ({
    ...sharedMocks,
    portalToken: { body: aPortalTokenResponse() },
    checkoutSession: { body: session },
    updateCheckoutSession: { body: session },
    checkoutSessionPreview: { body: aCheckoutSessionPreview() },
    paymentMethodOptions: { body: paymentMethodOptions() },
    geoLocation: { body: { ip: '203.0.113.1', country: 'NL' } },
});

async function open(page: Page, scenario: Scenario, mocks = sessionMocks()): Promise<ApiMock> {
    const api = await installApiMock(page, mocks);
    await page.addInitScript((value) => {
        Object.assign(window, { __SCENARIO__: value });
    }, scenario);
    await page.goto('/index.html');
    return api;
}

const hostState = (page: Page): Promise<HostState> =>
    page.evaluate(() => {
        const state: unknown = Reflect.get(window, '__HOST__');
        const read = (key: string): unknown =>
            typeof state === 'object' && state !== null ? Reflect.get(state, key) : undefined;
        const events = read('events');
        const results = read('results');
        const ready = read('ready');
        return {
            events: Array.isArray(events) ? events : [],
            results: Array.isArray(results) ? results : [],
            ready: typeof ready === 'number' ? ready : 0,
        } as HostState;
    });

test.describe('A host that is not us', () => {
    let api: ApiMock;

    test.afterEach(() => {
        expect(api?.unmatchedCalls() ?? []).toEqual([]);
    });

    test('mounts a checkout session from the packed package and reports it attached', async ({
        page,
    }) => {
        api = await open(page, {
            name: 'session',
            portalObject: aCheckoutSessionPortalObject(),
        });

        await expect
            .poll(() => hostState(page).then(({ results }) => results))
            .toEqual([{ id: 'first', status: 'attached' }]);

        // `attached` says the element is in the container, not that its data is in — so the
        // screen saying it is ready is what proves the package works end to end for a host.
        await expect.poll(() => hostState(page).then(({ ready }) => ready)).toBe(1);

        const read = api.lastCall('checkoutSession');
        expect(read?.url).toContain(CHECKOUT_SESSION_PORTAL_URL_ID);
        expect(api.calls('checkoutSessionPreview').length).toBeGreaterThan(0);
    });

    test('is told of a session already complete, and can keep the customer on its page', async ({
        page,
    }) => {
        api = await open(
            page,
            {
                name: 'session',
                portalObject: aCheckoutSessionPortalObject(),
                cancelEvents: ['solvimon-checkout-session-completed'],
            },
            sessionMocks(aCheckoutSession({ sessionStatus: 'COMPLETED', paymentStatus: 'PAID' })),
        );

        // Told, rather than left with a blank element on a page it is sent away from.
        await expect
            .poll(() => hostState(page).then(({ events }) => events.map(({ name }) => name)))
            .toContain('solvimon-checkout-session-completed');
        // Cancelled, so the host keeps its page: the event is only worth having if this holds.
        expect(api.navigations()).toEqual([]);
    });

    test('hears an unknown screen id at the call site, not as a blank page', async ({ page }) => {
        api = await open(page, {
            name: 'unknown-screen',
            portalObject: aCheckoutSessionPortalObject(),
        });

        await expect
            .poll(() => hostState(page).then(({ results }) => results))
            .toMatchObject([{ id: 'first', status: 'threw' }]);
    });

    test('mounts two instances on one page, each with its own element', async ({ page }) => {
        api = await open(page, {
            name: 'two-instances',
            portalObject: aCheckoutSessionPortalObject(),
        });

        await expect
            .poll(() => hostState(page).then(({ results }) => results.map(({ status }) => status)))
            .toEqual(['attached', 'attached']);

        // One tag, defined once, and an element of it in each container.
        await expect(page.locator('#first > solvimon-checkout-session')).toHaveCount(1);
        await expect(page.locator('#second > solvimon-checkout-session')).toHaveCount(1);
    });

    test('refuses a tag another script owns, and takes a prefix of its own instead', async ({
        page,
    }) => {
        api = await open(page, {
            name: 'tag-conflict',
            portalObject: aCheckoutSessionPortalObject(),
        });

        await expect
            .poll(() => hostState(page).then(({ results }) => results.map(({ id }) => id)))
            .toEqual(['first', 'prefixed']);

        const { results } = await hostState(page);
        // Another script owns `solvimon-checkout-session` here. The SDK says so, rather than
        // mounting that script's element and leaving the host to wonder whose checkout it has.
        expect(results[0]).toMatchObject({ status: 'failed', isTagConflict: true });
        // With tags of its own it mounts beside whatever took the canonical one.
        expect(results[1]).toMatchObject({ status: 'attached' });
        await expect(page.locator('#second > acme-checkout-session')).toHaveCount(1);
    });

    test('keeps the sv- styling hooks a host writes CSS against', async ({ page }) => {
        api = await open(page, {
            name: 'session',
            portalObject: aCheckoutSessionPortalObject(),
        });

        // Inside the shadow root, which is where a host's `::part`-free CSS cannot reach — so these
        // class names are the contract, and the package has to keep shipping them.
        const screen = page.locator('solvimon-checkout-session .sv-checkout');
        await expect(screen).toBeVisible();
        await expect(page.locator('solvimon-checkout-session .sv-checkout__submit')).toBeVisible();
    });
});
