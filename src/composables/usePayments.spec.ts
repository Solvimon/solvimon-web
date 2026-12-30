import type { CustomerPortalScope, Invoice, Payment } from '@solvimon/solvimon-types';
import { ApiStatus } from '@solvimon/solvimon-types';
import { usePayments } from './usePayments';

const mockGetPayments = vi.fn<(invoiceId: Invoice['id']) => Promise<{ data: Payment[] }>>();

vi.mock('@/services/payments', () => ({
    createPaymentsService: vi.fn(() => ({
        getPayments: mockGetPayments,
    })),
}));

const scope = vi.hoisted(() => ({ current: undefined as CustomerPortalScope | undefined }));

vi.mock('@/composables/usePortalScope', async () => {
    const { isGranted } = await import('@/scopes');
    return {
        usePortalScope: () => ({
            isGranted: (check: Parameters<typeof isGranted>[1]) => isGranted(scope.current, check),
        }),
    };
});

describe('usePayments', () => {
    beforeEach(() => {
        mockGetPayments.mockReset();
        scope.current = undefined;
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('fetches payments for the given invoice id and updates state', async () => {
        const invoiceId = 'inv_123' as Invoice['id'];
        const response = [
            {
                id: 'pay_1',
            },
        ] as Payment[];

        mockGetPayments.mockResolvedValue({ data: response });

        const { payments, get, error, apiStatus, isPending } = usePayments();

        expect(payments.value).toBeUndefined();
        expect(error.value).toBeNull();
        expect(apiStatus.value).toBe(ApiStatus.Initial);
        expect(isPending.value).toBe(false);

        const promise = get(invoiceId);

        expect(apiStatus.value).toBe(ApiStatus.Loading);
        expect(isPending.value).toBe(true);

        await promise;

        expect(mockGetPayments).toHaveBeenCalledTimes(1);
        expect(mockGetPayments).toHaveBeenCalledWith(invoiceId);
        expect(payments.value).toStrictEqual(response);
        expect(error.value).toBeNull();
        expect(apiStatus.value).toBe(ApiStatus.Done);
        expect(isPending.value).toBe(false);
    });

    it("asks for nothing the portal_url's scope does not let it list", async () => {
        scope.current = {};
        const { payments, get, error } = usePayments();

        await get('inv_123');

        expect(mockGetPayments).not.toHaveBeenCalled();
        expect(payments.value).toBeUndefined();
        expect(error.value).toBeNull();
    });

    it('sets error state when the payments service fails', async () => {
        const invoiceId = 'inv_123' as Invoice['id'];
        const serviceError = new Error('Network error');

        mockGetPayments.mockRejectedValue(serviceError);

        const { payments, get, error, apiStatus, isPending } = usePayments();

        await expect(get(invoiceId)).rejects.toBeInstanceOf(Error);

        expect(mockGetPayments).toHaveBeenCalledWith(invoiceId);
        expect(payments.value).toBeUndefined();
        expect(error.value).toStrictEqual(serviceError);
        expect(apiStatus.value).toBe(ApiStatus.Failed);
        expect(isPending.value).toBe(false);
    });
});
