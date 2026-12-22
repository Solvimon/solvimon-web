import type { Customer } from '@solvimon/solvimon-types';
import type { ApiError } from './apiError';
import type { PortalScopeAction } from '@/scopes/portalScope.types';

export type GetDefaultHeaders = (params: {
    headers?: Record<string, string | null>;
    accessToken?: string;
}) => Record<string, string>;

export type RequestOptions = {
    headers?: Record<string, string | null>;
    method?: 'GET' | 'POST' | 'PATCH';
    /** Statuses the caller handles itself. Still rejected; only the log entry drops to `warn`. */
    expectedStatusCodes?: number[];
    /** Like `expectedStatusCodes`, for failures the status alone does not tell apart. */
    isExpectedError?: (error: ApiError) => boolean;
    /**
     * Every failure of this call, for a block that renders its own message and keeps the failure
     * from the rest of the screen. Unlike the two above it covers a call that never reached the
     * API, since the block says the same thing either way.
     */
    isExpectedFailure?: boolean;
};

export type QueryParamValue = string | number | boolean | null | undefined | (string | number)[];

export type QueryParams = Record<string, QueryParamValue>;

/** A page of one customer's resources. */
export interface CustomerCollectionPayload {
    customerId: Customer['id'];
    pagination: {
        page?: number;
        pageSize?: number;
        orderBy?: string;
        orderDirection?: 'asc' | 'desc';
    };
    query?: Record<string, string | number | null | undefined>;
}

interface BaseRequestParams {
    url: string;
    query?: QueryParams;
    data?: object;
    options?: RequestOptions;
    /**
     * The scope action the API route checks. Given, a request the portal_url's scope does not allow
     * is refused here, before it goes out.
     */
    operation?: PortalScopeAction;
}

export interface SingleRequestParams extends BaseRequestParams {
    isCollection?: undefined;
}

export interface CollectionRequestParams extends BaseRequestParams {
    isCollection: true;
}

export type RequestParams = SingleRequestParams | CollectionRequestParams;
