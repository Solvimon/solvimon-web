import type {
    CustomerPortalScope,
    PaymentAcceptor,
    PaymentAcceptorEditableField,
} from '@solvimon/solvimon-types';
import { usePaymentAcceptorMenuItems } from './usePaymentAcceptorMenuItems';

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock();
});

const scope = vi.hoisted(() => ({ current: undefined as CustomerPortalScope | undefined }));

vi.mock('@/composables/usePortalScope', async () => {
    const { isGranted } = await import('@/scopes');
    return {
        usePortalScope: () => ({
            isGranted: (check: Parameters<typeof isGranted>[1]) => isGranted(scope.current, check),
        }),
    };
});

const acceptor = { id: 'pacc_1' } as unknown as PaymentAcceptor;

const labelsFor = (current: CustomerPortalScope | undefined) => {
    scope.current = current;
    const { getMenuItems } = usePaymentAcceptorMenuItems({ onEdit: vi.fn(), onDelete: vi.fn() });
    return getMenuItems(acceptor).map((item) =>
        typeof item === 'object' && 'label' in item ? item.label : item,
    );
};

const editing = (...fields: PaymentAcceptorEditableField[]): CustomerPortalScope => ({
    payment_acceptor: { edit: { fields } },
});

describe('usePaymentAcceptorMenuItems', () => {
    it('offers editing and deleting without a scope, or with every field they send', () => {
        expect(labelsFor(undefined)).toEqual(['Edit', 'Delete']);
        expect(labelsFor(editing('name', 'type', 'bank_account', 'status'))).toEqual([
            'Edit',
            'Delete',
        ]);
    });

    it('offers only what the granted fields cover', () => {
        expect(labelsFor(editing('status'))).toEqual(['Delete']);
        expect(labelsFor(editing('name', 'type', 'bank_account'))).toEqual(['Edit']);
        expect(labelsFor(editing('name'))).toEqual([]);
    });

    it('does not take the delete grant for the edit that deleting sends', () => {
        expect(labelsFor({ payment_acceptor: { delete: {} } })).toEqual([]);
    });
});
