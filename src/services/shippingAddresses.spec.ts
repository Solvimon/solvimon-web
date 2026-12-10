import { createShippingAddressesService } from './shippingAddresses';
import type { CreateShippingAddressPayload } from '@/types/shippingAddress';

const { mockRequest } = vi.hoisted(() => ({ mockRequest: vi.fn() }));

vi.mock('./requests', () => ({
    createRequestService: () => mockRequest,
}));

vi.mock('@/components/providers/ConfigProvider/composables/useConfig', () => ({
    useConfig: () => ({ apiUrls: { config: 'https://api.test' } }),
}));

describe('shipping addresses service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRequest.mockResolvedValue({ id: 'shad_1' });
    });

    it('edits an address in place, sending only the fields an edit may change', async () => {
        const payload = {
            customer_id: 'cust_1',
            status: 'ACTIVE',
            is_default: true,
            reference: 'ref_1',
            description: null,
            recipient: {
                type: 'ORGANIZATION',
                organization: { company_name: 'Acme', attention_name: null },
            },
            address: { line1: 'Damrak 1', line2: null, country: 'NL' },
        } as unknown as CreateShippingAddressPayload;
        const { updateShippingAddress } = createShippingAddressesService();
        await updateShippingAddress({ shippingAddressId: 'shad_1', payload });

        expect(mockRequest).toHaveBeenCalledWith({
            url: 'https://api.test/portal/shipping-addresses/shad_1',
            data: {
                reference: 'ref_1',
                description: null,
                recipient: {
                    type: 'ORGANIZATION',
                    organization: { company_name: 'Acme', attention_name: null },
                },
                address: { line1: 'Damrak 1', line2: null, country: 'NL' },
            },
            options: { method: 'PATCH' },
        });
        const [{ data }] = mockRequest.mock.calls[0];
        expect(Object.keys(data)).toEqual(['reference', 'description', 'recipient', 'address']);
    });

    it('leaves fields out of an edit that the payload does not set', async () => {
        const { updateShippingAddress } = createShippingAddressesService();
        await updateShippingAddress({
            shippingAddressId: 'shad_1',
            payload: { reference: 'ref_1' },
        });

        expect(mockRequest.mock.calls[0][0].data).toStrictEqual({ reference: 'ref_1' });
    });

    it('creates an address with its customer', async () => {
        const payload = {
            customer_id: 'cust_1',
            reference: 'ref_1',
            status: 'ACTIVE',
        } as unknown as CreateShippingAddressPayload;
        const { createShippingAddress } = createShippingAddressesService();
        await createShippingAddress(payload);

        expect(mockRequest).toHaveBeenCalledWith({
            url: 'https://api.test/portal/shipping-addresses',
            data: payload,
            options: { method: 'POST' },
        });
    });
});
