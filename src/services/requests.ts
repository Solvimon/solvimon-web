import type { ApiSuccessCollectionResponse } from '@solvimon/solvimon-types';
import { appendQueryParams } from '@solvimon/solvimon-ui';
import { version } from '../../package.json';
import { ApiError } from './apiError';
import type {
    CollectionRequestParams,
    RequestOptions,
    RequestParams,
    SingleRequestParams,
    GetDefaultHeaders,
} from './requests.types';
import { markReported } from '@/utils/error';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import type { Logger } from '@/components/providers/LoggerProvider/LoggerProvider.types';
import { getMediaType, Headers, isRefreshCookieEndpoint, MediaType } from '@/services/requests.lib';
import { useAuth } from '@/components/providers/AuthProvider';
import { usePortalScope } from '@/composables/usePortalScopes';
import { isRequestGranted } from '@/scopes/portalScope';

const ERROR_BODY_KEYS = ['message', 'field', 'resource_type', 'resource_id', 'code'] as const;

type ErrorBody = Partial<
    Record<(typeof ERROR_BODY_KEYS)[number] | 'checkout_session_status', string>
>;

/** The fields an API error body carries, each only when it is a string. */
function readErrorBody(json: unknown): ErrorBody {
    if (typeof json !== 'object' || json === null) return {};

    const body: ErrorBody = {};
    for (const key of ERROR_BODY_KEYS) {
        const value: unknown = Reflect.get(json, key);
        if (typeof value === 'string') body[key] = value;
    }

    // A 410 for a closed portal link says how its checkout session ended.
    const checkoutSession: unknown = Reflect.get(json, 'checkout_session');
    if (typeof checkoutSession === 'object' && checkoutSession !== null) {
        const status: unknown = Reflect.get(checkoutSession, 'status');
        if (typeof status === 'string') body.checkout_session_status = status;
    }

    return body;
}

/**
 * What a page has to carry to be the page of rows the `isCollection` overload promises. `links` is
 * not asked for — the type says it is always sent, callers read it as `links?.next` anyway, and a
 * page without it is still a page of rows. A `data` that is absent or not an array is not.
 */
function isCollectionBody(json: unknown): boolean {
    return typeof json === 'object' && json !== null && Array.isArray(Reflect.get(json, 'data'));
}

/**
 * The statuses that refuse the session rather than the call: the API answers them for everything a
 * link asks, so one screen would file an issue per endpoint for a single condition. They group by
 * status alone.
 */
const SESSION_REFUSED_FINGERPRINTS: Record<number, string> = {
    401: 'REQUEST_UNAUTHORIZED',
    403: 'REQUEST_FORBIDDEN',
};

const defaultOptions: RequestOptions = {
    method: 'GET',
};

/**
 * `includeRefreshCookie` is for the identity token service alone: the refresh token lives in an
 * `HttpOnly` cookie, which `omit` neither stores from the response nor sends back. It only takes
 * effect on the two endpoints that read that cookie; every other request omits credentials.
 */
export function createRequestService({
    enableAccessCheck = true,
    includeRefreshCookie = false,
    logger = useLogger(),
}: { enableAccessCheck?: boolean; includeRefreshCookie?: boolean; logger?: Logger } = {}) {
    // Resolved here because inject() is only valid during setup, but read per request: the token
    // is refreshed in the background, and a value captured now would never be replaced.
    const auth = enableAccessCheck ? useAuth() : undefined;
    // Without a scope (the token service, a portal object without one) only the API checks.
    const scope = enableAccessCheck ? usePortalScope() : undefined;

    const getDefaultHeaders: GetDefaultHeaders = ({ headers: overrides = {}, accessToken }) => {
        const headers = {
            [Headers.CONTENT_TYPE]: 'application/json',
            [Headers.X_CLIENT_VERSION]: `solvimon-web-v${version}`,
            ...(auth ? { [Headers.AUTHORIZATION]: `Bearer ${accessToken}` } : {}),
        };

        if (overrides) {
            Object.entries(overrides).forEach(([key, value]) => {
                if (value === null) {
                    delete headers[key];
                } else {
                    headers[key] = value;
                }
            });
        }

        return headers;
    };

    /** The one entry a failed request produces; callers add their own code on top. */
    function reportFailure(
        url: URL,
        options: RequestOptions,
        error: unknown,
        parseError?: unknown,
    ) {
        const statusCode = error instanceof ApiError ? error.statusCode : undefined;
        const isExpected =
            !!options.isExpectedFailure ||
            (!!statusCode && !!options.expectedStatusCodes?.includes(statusCode)) ||
            (error instanceof ApiError && !!options.isExpectedError?.(error));

        // A status the caller expects is its own business and keeps its endpoint, and a body that
        // failed to parse keeps the parse failure's own grouping. The path stays in the context,
        // and the screen still reports its own failure as the error to act on.
        const sessionRefusedFingerprint =
            statusCode && !parseError && !isExpected
                ? SESSION_REFUSED_FINGERPRINTS[statusCode]
                : undefined;

        // What `fetch` itself rejects with when no response came back: the connection dropped, the
        // customer went offline, or the page navigated away mid-request. One dropped connection
        // fails every call a screen has open, so these group as one issue rather than one per
        // endpoint. Anything else thrown on the way out keeps its own grouping, since a header or
        // a body this layer could not build is a fault of its own, not an unreachable API.
        const isUnreachable =
            !statusCode &&
            !parseError &&
            error instanceof Error &&
            (error instanceof TypeError || error.name === 'AbortError');

        const context = {
            // Path only: a query string carries customer data.
            path: url.pathname,
            method: options.method,
            ...(statusCode ? { statusCode } : {}),
            ...(error instanceof ApiError && error.requestId ? { requestId: error.requestId } : {}),
            fingerprint: sessionRefusedFingerprint
                ? [sessionRefusedFingerprint]
                : isUnreachable
                  ? ['REQUEST_UNREACHABLE']
                  : [
                        parseError ? 'REQUEST_PARSE_FAILED' : 'REQUEST_FAILED',
                        options.method ?? 'GET',
                        // One issue per endpoint, not per invoice or subscription in its path.
                        url.pathname.replace(/\/[a-z]{4}_[A-Za-z0-9]+(?=\/|$)/g, '/:id'),
                        `${statusCode}`,
                    ],
        };

        if (parseError) {
            logger.error(
                'REQUEST_PARSE_FAILED',
                'Failed to parse JSON response',
                context,
                parseError,
            );
            return;
        }

        // Two messages, because the block answering for itself is not the same condition as a
        // status the caller named, and the one it is cannot be told from the other at a glance.
        if (options.isExpectedFailure) {
            logger.warn(
                'REQUEST_FAILED',
                'Request failed, and the block that asked for it says so',
                context,
                error,
            );
            return;
        }

        if (isExpected) {
            logger.warn('REQUEST_FAILED', 'Request failed with an expected status', context, error);
            return;
        }

        // Still an error: a component that only lists (invoices, subscriptions) keeps its loader's
        // rejection to itself, so for those this is the only report a total outage makes. A screen
        // that reports the failure under its own code adds to this one rather than replacing it:
        // one entry says the call failed, the other says what it cost.
        if (isUnreachable) {
            logger.error('REQUEST_FAILED', 'Request did not reach the API', context, error);
            return;
        }

        logger.error('REQUEST_FAILED', 'Request failed', context, error);
    }

    async function request<T>(params: SingleRequestParams): Promise<T>;
    async function request<T>(
        params: CollectionRequestParams,
    ): Promise<ApiSuccessCollectionResponse<T>>;
    async function request<T>({
        url,
        data = undefined,
        options: rawOptions,
        query,
        operation,
        isCollection,
    }: RequestParams): Promise<T | ApiSuccessCollectionResponse<T> | Blob | string | undefined> {
        const options = { ...defaultOptions, ...rawOptions };
        let parseError: unknown;

        const fullUrl = new URL(url);
        appendQueryParams(fullUrl, query ?? {});

        if (operation && !isRequestGranted(scope?.(), operation, { query, body: data })) {
            // Answered as the API would, so every caller handles it the way it handles the API's
            // own refusal; nothing went out, so it is no failure to report as one.
            logger.warn('PORTAL_SCOPE_DENIED', 'The portal_url scope does not allow this request', {
                path: fullUrl.pathname,
                method: options.method,
                operation,
            });
            throw new ApiError({
                statusCode: 403,
                errorCode: 'USER_NOT_ALLOWED',
                message: `The portal_url scope does not allow ${operation}`,
            });
        }
        const credentials: RequestCredentials =
            includeRefreshCookie && isRefreshCookieEndpoint(fullUrl) ? 'include' : 'omit';

        const send = (accessToken?: string) =>
            fetch(fullUrl.toString(), {
                method: options.method,
                headers: getDefaultHeaders({ headers: options.headers, accessToken }),
                credentials,
                body: data ? JSON.stringify(data) : undefined,
            });

        try {
            const accessToken = await auth?.getFreshAccessToken();
            let response = await send(accessToken);

            // The token can lapse between the expiry check and the server reading it; one retry
            // with a renewed token, and the 401 stands when there is none.
            if (auth && response.status === 401) {
                const renewed = await auth.renewAccessToken(accessToken);
                if (renewed) response = await send(renewed);
            }

            const mediaType = getMediaType(response.headers.get(Headers.CONTENT_TYPE));
            const isJson = mediaType === MediaType.JSON;

            let json: T | undefined;

            // Parsed before the status is checked, because an error body is where the message and
            // the field it belongs to come from.
            if (isJson) {
                try {
                    json = await response.json();
                } catch (error) {
                    parseError = error;

                    throw new ApiError({
                        statusCode: response.status,
                        message: 'Failed to parse JSON response',
                        requestId: response.headers.get(Headers.X_REQUEST_ID),
                    });
                }
            }

            // Checked once, for every content type: a PDF endpoint answering with an HTML error
            // page has to reject, not resolve with the page as if it were the file.
            if (!response.ok) {
                const body = readErrorBody(json);

                throw new ApiError({
                    statusCode: response.status,
                    message: body.message,
                    requestId: response.headers.get(Headers.X_REQUEST_ID),
                    field: body.field,
                    resourceType: body.resource_type,
                    resourceId: body.resource_id,
                    errorCode: body.code,
                    checkoutSessionStatus: body.checkout_session_status,
                });
            }

            // Checked here rather than by each caller: this is the layer that promised a page of
            // rows, and the only one holding the endpoint and the request id to say which call
            // broke it. A 200 that is not a page — an edge or proxy page, a changed body shape —
            // is a failed load, not an empty list for a customer who has invoices.
            if (isCollection && !isCollectionBody(json)) {
                throw new ApiError({
                    // The status the API really sent. A body that cannot be read does not make the
                    // call a 5xx, and `isOutcomeUnknownAfterError` already reads a 2xx this way.
                    statusCode: response.status,
                    message:
                        readErrorBody(json).message ??
                        'The API answered a list with something that is not one',
                    requestId: response.headers.get(Headers.X_REQUEST_ID),
                });
            }

            if (mediaType === MediaType.PDF) {
                return response.blob();
            }

            if (!isJson) {
                return response.text();
            }

            return json;
        } catch (error) {
            reportFailure(fullUrl, options, error, parseError);
            return Promise.reject(markReported(error));
        }
    }

    return request;
}
