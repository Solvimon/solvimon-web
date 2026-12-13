import type { CustomerPortalUrl, PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import { createRequestService } from './requests';
import { buildUrl } from './requests.lib';
import { useConfig } from '@/components/providers/ConfigProvider/composables/useConfig';

/** A portal_url of a type whose scope the SDK applies. */
export type PortalUrlRead = CustomerPortalUrl | PayInvoicePortalUrl;

export function createPortalUrlsService() {
    const config = useConfig();
    const request = createRequestService();

    return {
        /**
         * GET /v1/portal/portal-urls/{id} — the portal_url with its effective scope, resolved by the
         * API for portal_urls created before scopes were stored. Needs `portal_url.view` itself, so
         * a 403 means the portal_url cannot bootstrap an element, not that the call failed.
         */
        getPortalUrl(id: string): Promise<PortalUrlRead> {
            return request<PortalUrlRead>({
                url: buildUrl(config.apiUrls.transaction, 'portal', 'portal-urls', id),
                options: { expectedStatusCodes: [403, 404, 410] },
            });
        },
    };
}
