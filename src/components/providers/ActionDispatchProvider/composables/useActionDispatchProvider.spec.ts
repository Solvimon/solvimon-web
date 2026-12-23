import { mount } from '@vue/test-utils';
import { computed, defineComponent, h } from 'vue';
import type { CustomerPortalScope } from '@solvimon/solvimon-types';
import { useActionDispatchProvider } from './useActionDispatchProvider';
import { ACTION_DISPATCHER_PROVIDER_INJECTION_KEY } from '@/components/providers/ActionDispatchProvider/ActionDispatchProvider.lib';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';
import { LOGGER_PROVIDER_INJECTION_KEY } from '@/components/providers/LoggerProvider/LoggerProvider.lib';

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), capture: vi.fn() };

const setup = (scope: CustomerPortalScope | undefined) => {
    const dispatch = vi.fn();
    const portalObject = createTestPortalObject();
    portalObject.customer.scope = scope;
    let result!: ReturnType<typeof useActionDispatchProvider>;
    mount(
        defineComponent({
            setup() {
                result = useActionDispatchProvider();
                return () => h('span');
            },
        }),
        {
            global: {
                provide: {
                    [ACTION_DISPATCHER_PROVIDER_INJECTION_KEY as symbol]: dispatch,
                    [PORTAL_INJECTION_KEY as symbol]: computed(() => portalObject),
                    [LOGGER_PROVIDER_INJECTION_KEY as symbol]: logger,
                },
            },
        },
    );
    return { dispatch, ...result };
};

describe('useActionDispatchProvider', () => {
    afterEach(() => vi.clearAllMocks());

    it('asks the host for an action whose destination the scope allows', () => {
        const { dispatch, dispatchAction, canRequestAction } = setup({
            invoice: { view: {} },
        });

        expect(canRequestAction('view-invoice')).toBe(true);
        dispatchAction({ action: 'view-invoice', data: { invoiceId: 'invo_1' } });
        expect(dispatch).toHaveBeenCalledWith({
            action: 'view-invoice',
            data: { invoiceId: 'invo_1' },
        });
    });

    it('does not ask the host for one the scope does not allow, and says why', () => {
        const { dispatch, dispatchAction, canRequestAction } = setup({
            invoice: { view: {} },
        });

        expect(canRequestAction('pay-invoice')).toBe(false);
        dispatchAction({ action: 'pay-invoice', data: { invoiceId: 'invo_1' } });
        expect(dispatch).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith('PORTAL_SCOPE_DENIED', expect.any(String), {
            action: 'pay-invoice',
        });
    });

    it('leaves an element without a scope to the API', () => {
        const { dispatch, dispatchAction } = setup(undefined);

        dispatchAction({ action: 'edit-billing-information' });
        expect(dispatch).toHaveBeenCalled();
    });
});
