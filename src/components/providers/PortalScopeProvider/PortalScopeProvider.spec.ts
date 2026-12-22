import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import type { CustomerPortalScope, CustomerPortalUrl } from '@solvimon/solvimon-types';
import { usePortalScope } from '@/composables/usePortalScope';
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
        const { isGranted } = usePortalScope();
        return () =>
            h(
                'p',
                { class: 'probe' },
                JSON.stringify({
                    viewCustomer: isGranted({ action: 'customer.view' }),
                    listInvoices: isGranted({ action: 'invoice.view_list' }),
                }),
            );
    },
});

const withoutScope = (id = 'purl_example'): CustomerPortalUrl => {
    const portalObject = createTestPortalObject('cus_1');
    delete portalObject.customer.scope;
    return { ...portalObject, id };
};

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

    it('uses the scope the portal object carries, without reading the portal_url', async () => {
        const portalObject = createTestPortalObject('cus_1');
        portalObject.customer.scope = readOnly;

        const wrapper = await mountWith(portalObject);

        expect(JSON.parse(wrapper.find('.probe').text())).toEqual({
            viewCustomer: true,
            listInvoices: false,
        });
        expect(apiCalls(fetchMock)).toHaveLength(0);
    });

    it('checks nothing for a portal object without a scope, and reads nothing', async () => {
        const wrapper = await mountWith(withoutScope('purl_unscoped'));

        expect(JSON.parse(wrapper.find('.probe').text())).toEqual({
            viewCustomer: true,
            listInvoices: true,
        });
        expect(apiCalls(fetchMock)).toHaveLength(0);
    });

    it('shows the portal as unavailable when the scope does not meet what the element needs', async () => {
        const portalObject = createTestPortalObject('cus_1');
        portalObject.customer.scope = readOnly;

        const wrapper = mount(Provider, {
            props: {
                customElementName: 'solvimon-test',
                environment: 'TEST',
                locale: 'en-US',
                portalObject,
                allowedPortalTypes: ['CUSTOMER'],
                requiredScope: { action: 'invoice.view_list' },
            },
            slots: {
                default: () => h(Probe),
                'portal-unavailable': () => h('p', { class: 'unavailable' }),
            },
        });
        await settle();

        expect(wrapper.find('.probe').exists()).toBe(false);
        expect(wrapper.find('.unavailable').exists()).toBe(true);
    });
});

describe('a request the scope does not allow', () => {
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
