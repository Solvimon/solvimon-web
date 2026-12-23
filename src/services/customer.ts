import type {
    Customer,
    TaxIdValidationResult,
    TaxIdentifier,
    CountryCode,
} from '@solvimon/solvimon-types';
import { createRequestService } from './requests';
import { buildUrl } from './requests.lib';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';

interface TaxIdValidationResponse {
    data: TaxIdValidationResult[];
}

interface CheckTaxIDPayload {
    type: 'ORGANIZATION';
    organization: {
        legal_name: string;
        tax_ids: TaxIdentifier[];
        registered_address: {
            country: CountryCode;
        };
    };
}

export interface CustomerService {
    getCustomer: (customerId: Customer['id']) => Promise<Customer>;
    updateCustomer: (customerId: Customer['id'], payload: Partial<Customer>) => Promise<Customer>;
    checkTaxID: (payload: CheckTaxIDPayload) => Promise<TaxIdValidationResponse>;
}

export function createCustomerService(): CustomerService {
    const request = createRequestService();
    const config = useConfig();

    async function getCustomer(customerId: Customer['id']): Promise<Customer> {
        return request<Customer>({
            operation: 'customer.view',
            url: buildUrl(config.apiUrls.config, 'portal', 'customers', customerId),
        });
    }

    async function updateCustomer(customerId: Customer['id'], payload: Partial<Customer>) {
        return request<Customer>({
            operation: 'customer.edit',
            url: buildUrl(config.apiUrls.config, 'portal', 'customers', customerId),
            options: { method: 'PATCH' },
            data: payload,
        });
    }

    function checkTaxID(payload: CheckTaxIDPayload): Promise<TaxIdValidationResponse> {
        // A body of rows, so the request service is the one to say whether they arrived — the
        // outcome of the check is read off `data[0]`.
        return request<TaxIdValidationResult>({
            operation: 'customer.validate_tax_id',
            url: buildUrl(config.apiUrls.config, 'portal', 'customers', 'validate-tax-id'),
            options: { method: 'POST' },
            data: payload,
            isCollection: true,
        });
    }

    return {
        getCustomer,
        updateCustomer,
        checkTaxID,
    };
}
