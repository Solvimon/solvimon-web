import { DEFAULT_PAYMENT_METHOD_FIRST, usePaymentMethods } from './usePaymentMethods';
import { providerMockLogger } from '@/test-utils/providerMock';

const { mockGetPaymentMethods } = vi.hoisted(() => ({ mockGetPaymentMethods: vi.fn() }));

vi.mock('@/services/paymentMethods', () => ({
    createPaymentMethodsService: () => ({ getPaymentMethods: mockGetPaymentMethods }),
}));

vi.mock('@/components/providers/LoggerProvider/composables/useLogger', async () => {
    const { providerMockLogger } = await import('@/test-utils/providerMock');
    return { useLogger: () => providerMockLogger };
});

const page = (data: unknown[]) => ({ data, pagination: { total_pages: 1, page: 1 } });

describe('usePaymentMethods', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetPaymentMethods.mockResolvedValue(page([]));
    });

    it('asks for the methods in the order the API keeps them by default', async () => {
        await usePaymentMethods({ customerId: 'cust_1' }).fetchAll();

        expect(mockGetPaymentMethods).toHaveBeenCalledWith({
            customerId: 'cust_1',
            pagination: { page: 1, pageSize: 15 },
        });
    });

    it('asks the API to put the default method first', async () => {
        await usePaymentMethods({
            customerId: 'cust_1',
            order: DEFAULT_PAYMENT_METHOD_FIRST,
        }).fetchAll();

        expect(mockGetPaymentMethods).toHaveBeenCalledWith({
            customerId: 'cust_1',
            pagination: { page: 1, pageSize: 15, orderBy: 'default', orderDirection: 'desc' },
        });
    });

    // The list keeps its own rejection, so the load resolves and nothing above it would report.
    it('names a failed load for the host, with the customer it is about', async () => {
        const failure = new Error('Boom');
        mockGetPaymentMethods.mockRejectedValue(failure);

        await usePaymentMethods({ customerId: 'cust_1' }).fetchAll();

        expect(providerMockLogger.error).toHaveBeenCalledWith(
            'PAYMENT_METHODS_LOAD_FAILED',
            'Failed to load the stored payment methods',
            { customerId: 'cust_1' },
            failure,
        );
    });

    it('says nothing about a load that worked', async () => {
        await usePaymentMethods({ customerId: 'cust_1' }).fetchInitial();

        expect(providerMockLogger.error).not.toHaveBeenCalled();
    });
});
