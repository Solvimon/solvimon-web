import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import type { CustomerPortalScope, CustomerPortalUrl } from '@solvimon/solvimon-types';
import { usePortalScopePolicy } from './PortalScopeProvider.lib';
import Provider from '@/components/providers/Provider/Provider.vue';
import type { ProviderProps } from '@/components/providers/Provider/Provider.types';
import { createCustomerService } from '@/services/customer';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

const { mockGetAuth } = vi.hoisted(() => ({ mockGetAuth: vi.fn() }));

vi.mock('@/components/providers/AuthProvider/AuthProvider.lib', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getAuth: mockGetAuth,
}));

const readOnly: CustomerPortalScope = {
    portal_url: { view: {} },
    customer: { view: {} },
};

const Probe = defineComponent({
    setup() {
        const policy = usePortalScopePolicy();
        return () => h('p', { class: 'probe' }, JSON.stringify(policy?.value ?? null));
    },
});

const withoutScope = (id = 'purl_example'): CustomerPortalUrl => {
    const portalObject = createTestPortalObject('cus_1');
    delete portalObject.customer.scope;
    return { ...portalObject, id };
};

const jsonResponse = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
    });

/** The calls to the Solvimon API; the icon sprite is fetched as well. */
const apiCalls = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>) =>
    fetchMock.mock.calls.filter(([url]) => String(url).includes('/portal/'));

/** Answers the API through `api`, and anything else (the icon sprite) with an empty body. */
const stubFetch = (
    fetchMock: ReturnType<typeof vi.fn<typeof fetch>>,
    api: () => Promise<Response>,
) =>
    fetchMock.mockImplementation((url) =>
        String(url).includes('/portal/') ? api() : Promise.resolve(new Response('')),
    );

const settle = async () => {
    await flushPromises();
    await vi.dynamicImportSettled();
    await flushPromises();
};

const mountWith = async (portalObject: ProviderProps['portalObject'], slot = Probe) => {
    const wrapper = mount(Provider, {
        props: {
            customElementName: 'solvimon-test',
            environment: 'TEST',
            locale: 'en-US',
            portalObject,
            allowedPortalTypes: ['CUSTOMER'],
        },
        slots: {
            default: () => h(slot),
            'portal-unavailable': () => h('p', { class: 'unavailable' }),
        },
    });
    await settle();
    return wrapper;
};

describe('PortalScopeProvider', () => {
    const fetchMock = vi.fn<typeof fetch>();

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        stubFetch(fetchMock, () => Promise.reject(new TypeError('Failed to fetch')));
        mockGetAuth.mockImplementation(() => ({
            accessToken: ref('access-token'),
            getFreshAccessToken: () => Promise.resolve('access-token'),
            renewAccessToken: () => Promise.resolve(undefined),
            status: ref({ state: 'ready' }),
            retry: () => {},
        }));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it('uses the policy the portal object carries, without reading the portal_url', async () => {
        const portalObject = createTestPortalObject('cus_1');
        portalObject.customer.scope = readOnly;

        const wrapper = await mountWith(portalObject);

        expect(JSON.parse(wrapper.find('.probe').text())).toEqual(readOnly);
        expect(apiCalls(fetchMock)).toHaveLength(0);
    });

    it('reads the effective policy of a portal object that carries none, once for every element', async () => {
        const portalObject = withoutScope('purl_shared');
        stubFetch(fetchMock, () =>
            Promise.resolve(jsonResponse(200, { ...portalObject, customer: { scope: readOnly } })),
        );

        const [first, second] = await Promise.all([
            mountWith(portalObject),
            mountWith(portalObject),
        ]);

        expect(JSON.parse(first.find('.probe').text())).toEqual(readOnly);
        expect(JSON.parse(second.find('.probe').text())).toEqual(readOnly);
        expect(apiCalls(fetchMock)).toHaveLength(1);
        expect(String(apiCalls(fetchMock)[0][0])).toContain('/portal/portal-urls/purl_shared');
    });

    it('renders nothing scoped until the policy is read', async () => {
        stubFetch(fetchMock, () => new Promise(() => {}));

        const wrapper = await mountWith(withoutScope('purl_pending'));

        expect(wrapper.find('.probe').exists()).toBe(false);
    });

    it('shows the portal_url as unavailable when it may not read itself', async () => {
        stubFetch(fetchMock, () =>
            Promise.resolve(jsonResponse(403, { code: 'USER_NOT_ALLOWED' })),
        );

        const wrapper = await mountWith(withoutScope('purl_denied'));

        expect(wrapper.find('.probe').exists()).toBe(false);
        expect(wrapper.find('.unavailable').exists()).toBe(true);
    });

    it('treats an answer about another portal_url as unavailable', async () => {
        stubFetch(fetchMock, () =>
            Promise.resolve(
                jsonResponse(200, { ...withoutScope('purl_other'), customer: { scope: readOnly } }),
            ),
        );

        const wrapper = await mountWith(withoutScope('purl_mine'));

        expect(wrapper.find('.probe').exists()).toBe(false);
        expect(wrapper.find('.unavailable').exists()).toBe(true);
    });

    it('offers to try again when the API cannot be reached, and renders once it answers', async () => {
        const portalObject = withoutScope('purl_flaky');
        let reachable = false;
        stubFetch(fetchMock, () =>
            reachable
                ? Promise.resolve(
                      jsonResponse(200, { ...portalObject, customer: { scope: readOnly } }),
                  )
                : Promise.reject(new TypeError('Failed to fetch')),
        );

        const wrapper = await mountWith(portalObject);
        reachable = true;
        await wrapper.find('.sv-portal-unverified__retry').trigger('click');
        await settle();

        expect(JSON.parse(wrapper.find('.probe').text())).toEqual(readOnly);
    });
});

describe('a request the policy does not allow', () => {
    const fetchMock = vi.fn<typeof fetch>();

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        stubFetch(fetchMock, () => Promise.reject(new TypeError('Failed to fetch')));
        mockGetAuth.mockImplementation(() => ({
            accessToken: ref('access-token'),
            getFreshAccessToken: () => Promise.resolve('access-token'),
            renewAccessToken: () => Promise.resolve(undefined),
            status: ref({ state: 'ready' }),
            retry: () => {},
        }));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it('is refused as the API refuses it, without going out', async () => {
        const portalObject = createTestPortalObject('cus_1');
        portalObject.customer.scope = readOnly;
        let outcome: unknown;

        const Editor = defineComponent({
            setup() {
                const { updateCustomer } = createCustomerService();
                updateCustomer('cus_1', { email: 'a@b.c' }).catch((error: unknown) => {
                    outcome = error;
                });
                return () => h('span');
            },
        });

        await mountWith(portalObject, Editor);

        expect(apiCalls(fetchMock)).toHaveLength(0);
        expect(outcome).toMatchObject({ statusCode: 403, errorCode: 'USER_NOT_ALLOWED' });
    });
});
