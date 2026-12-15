import { defineComponent, h, nextTick } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { recoverable, useLoadInitialData } from './useLoadInitialData';
import { providerMockLogger } from '@/test-utils/providerMock';
import { ApiError } from '@/services/apiError';
import { markReported } from '@/utils/error';

vi.mock('@/components/providers/LoggerProvider/composables/useLogger', async () => {
    const { providerMockLogger } = await import('@/test-utils/providerMock');
    return { useLogger: () => providerMockLogger };
});

const mountWith = (...services: Promise<unknown>[]) =>
    mount(
        defineComponent({
            setup: () => useLoadInitialData('subscription-details', ...services),
            render: () => h('div'),
        }),
    );

describe('useLoadInitialData', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns isLoading ref initially true', () => {
        const service = vi.fn().mockResolvedValue(undefined);
        const Wrapper = defineComponent({
            setup() {
                return useLoadInitialData('pay-invoice', service());
            },
            render: () => h('div'),
        });
        const wrapper = mount(Wrapper);
        expect(wrapper.vm.isLoading).toBe(true);
    });

    it('sets isLoading to false after all services resolve on mount', async () => {
        const Wrapper = defineComponent({
            setup() {
                return useLoadInitialData('pay-invoice', Promise.resolve());
            },
            render: () => h('div'),
        });
        const wrapper = mount(Wrapper);

        await nextTick();
        await Promise.resolve();
        await nextTick();

        expect(wrapper.vm.isLoading).toBe(false);
    });

    it('waits for multiple services before setting isLoading to false', async () => {
        let resolveFirst: () => void;
        let resolveSecond: () => void;
        const first = new Promise<void>((r) => {
            resolveFirst = r;
        });
        const second = new Promise<void>((r) => {
            resolveSecond = r;
        });

        const Wrapper = defineComponent({
            setup() {
                return useLoadInitialData('pay-invoice', first, second);
            },
            render: () => h('div'),
        });
        const wrapper = mount(Wrapper);

        await nextTick();
        expect(wrapper.vm.isLoading).toBe(true);

        resolveFirst!();
        await nextTick();
        await Promise.resolve();
        expect(wrapper.vm.isLoading).toBe(true);

        resolveSecond!();
        await nextTick();
        await Promise.resolve();
        await nextTick();

        expect(wrapper.vm.isLoading).toBe(false);
    });

    it('reports a failed service to the host and stops loading', async () => {
        const failure = new Error('Request failed with status 500');

        const wrapper = mountWith(Promise.reject(failure));
        await flushPromises();

        expect(wrapper.vm.isLoading).toBe(false);
        expect(providerMockLogger.error).toHaveBeenCalledWith(
            'INITIAL_DATA_LOAD_FAILED',
            'Failed to load initial data',
            { id: 'subscription-details' },
            failure,
        );
    });

    // Whichever call rejects first decides the report, and a screen hands this four at once.
    it('names the call that failed, so two failed screens do not read alike', async () => {
        const failure = markReported(
            new ApiError({ statusCode: 404, message: 'Not found', requestId: 'req_1' }),
        );

        mountWith(Promise.resolve(), Promise.reject(failure));
        await flushPromises();

        expect(providerMockLogger.error).toHaveBeenCalledWith(
            'INITIAL_DATA_LOAD_FAILED',
            'Failed to load initial data',
            { id: 'subscription-details', statusCode: 404, requestId: 'req_1' },
            failure,
        );
    });

    it.each([
        ['a status the API answered with', new ApiError({ statusCode: 500, message: 'Boom' })],
        ['a call that never reached the API', new TypeError('Failed to fetch')],
    ])('says nothing to the host when a recoverable call fails on %s', async (_, failure) => {
        const wrapper = mountWith(recoverable(Promise.reject(markReported(failure))));
        await flushPromises();

        expect(wrapper.vm.isLoading).toBe(false);
        expect(providerMockLogger.error).not.toHaveBeenCalled();
    });

    it('reports a recoverable service that fails for a reason no call reported', async () => {
        // What a mapper throws after the request came back: nothing has told the host about it.
        const failure = new Error('Expected collection response.');

        const wrapper = mountWith(recoverable(Promise.reject(failure)));
        await flushPromises();

        expect(wrapper.vm.isLoading).toBe(false);
        expect(providerMockLogger.error).toHaveBeenCalledWith(
            'INITIAL_DATA_LOAD_FAILED',
            'Failed to load initial data',
            { id: 'subscription-details' },
            failure,
        );
    });

    it('still waits for a recoverable service before it stops loading', async () => {
        let fail: (reason: Error) => void;
        const pending = new Promise<void>((_, reject) => {
            fail = reject;
        });

        const wrapper = mountWith(recoverable(pending));
        await flushPromises();
        expect(wrapper.vm.isLoading).toBe(true);

        fail!(markReported(new ApiError({ statusCode: 500, message: 'Boom' })));
        await flushPromises();

        expect(wrapper.vm.isLoading).toBe(false);
    });

    it('sets isLoading to false when no services are passed', async () => {
        const Wrapper = defineComponent({
            setup() {
                return useLoadInitialData('pay-invoice');
            },
            render: () => h('div'),
        });
        const wrapper = mount(Wrapper);

        await nextTick();
        await Promise.resolve();
        await nextTick();

        expect(wrapper.vm.isLoading).toBe(false);
    });
});
