import type { Customer } from '@solvimon/solvimon-types';
import { ref } from 'vue';
import { createCustomerService } from '@/services/customer';
import { useService } from '@/composables/useService';
import { usePortalScopes } from '@/composables/usePortalScopes';

export function useCustomer({ customerId }: { customerId: Customer['id'] }) {
    const { getCustomer, updateCustomer } = createCustomerService();

    const customer = ref<Customer>();
    const isAllowed = usePortalScopes().isGranted({ action: 'customer.view' });

    const { data: _getData, ...get } = useService({
        service: async () => {
            // Without `customer.view` the customer stays unknown and its parts are left out.
            if (!isAllowed) return undefined;
            const result = await getCustomer(customerId);
            customer.value = result;
            return result;
        },
    });

    const { data: _updateData, ...update } = useService({
        service: async (payload: Partial<Customer>) => {
            const result = await updateCustomer(customerId, payload);
            customer.value = result;
            return result;
        },
    });

    return { customer, get, update, isAllowed };
}
