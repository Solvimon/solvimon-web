import type { Mock } from 'vitest';
import { version } from '../../package.json';
import { createRequestService } from './requests';
import { Headers as HeadersConst } from './requests.lib';
import { ApiError } from './apiError';
import { isReported } from '@/utils/error';

const CLIENT_VERSION = `solvimon-web-v${version}`;

const CALLED_URL = 'https://domain.com/test';
const TOKEN = 'some-token-123';
const loggerError = vi.fn();
const loggerWarn = vi.fn();

const authState = {
    accessToken: { value: TOKEN },
    getFreshAccessToken: vi.fn(() => Promise.resolve(authState.accessToken.value)),
    renewAccessToken: vi.fn<(rejected: string | undefined) => Promise<string | undefined>>(() =>
        Promise.resolve(undefined),
    ),
};
vi.mock('@/components/providers/AuthProvider', () => ({
    useAuth: vi.fn(() => authState),
}));
const mockIsRequestGranted = vi.fn(() => true);
vi.mock('@/composables/usePortalScope', () => ({
    usePortalScope: () => ({ isRequestGranted: mockIsRequestGranted }),
}));
vi.mock('@/components/providers/LoggerProvider/composables/useLogger', () => ({
    useLogger: () => ({
        debug: vi.fn(),
        info: vi.fn(),
        warn: loggerWarn,
        error: loggerError,
        capture: vi.fn(),
    }),
}));

describe('createRequestService', () => {
    let mockFetch: Mock;

    beforeEach(() => {
        mockFetch = vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: () => ({}),
                headers: new Headers({ 'Content-Type': 'application/json' }),
            }),
        );
        global.fetch = mockFetch;
    });

    afterEach(() => {
        loggerWarn.mockClear();
        loggerError.mockClear();
        authState.accessToken.value = TOKEN;
        authState.getFreshAccessToken.mockClear();
        authState.renewAccessToken.mockReset();
        authState.renewAccessToken.mockResolvedValue(undefined);
    });

    describe('headers', () => {
        const request = createRequestService();

        it('sends default headers when there are no overrides', async () => {
            const request = createRequestService({ enableAccessCheck: false });
            await request({ url: CALLED_URL });

            expect(mockFetch).toHaveBeenCalledWith(
                CALLED_URL,
                expect.objectContaining({
                    method: 'GET',
                    headers: {
                        [HeadersConst.CONTENT_TYPE]: 'application/json',
                        [HeadersConst.X_CLIENT_VERSION]: CLIENT_VERSION,
                    },
                }),
            );
        });

        it('includes Authorization header when enableAccessToken is true', async () => {
            const request = createRequestService({ enableAccessCheck: true });
            await request({ url: CALLED_URL });

            expect(mockFetch).toHaveBeenCalledWith(
                CALLED_URL,
                expect.objectContaining({
                    method: 'GET',
                    headers: {
                        [HeadersConst.CONTENT_TYPE]: 'application/json',
                        [HeadersConst.AUTHORIZATION]: `Bearer ${TOKEN}`,
                        [HeadersConst.X_CLIENT_VERSION]: CLIENT_VERSION,
                    },
                }),
            );
        });

        it('merges additional headers when overrides are provided', async () => {
            const CUSTOM_HEADERS = {
                'custom-header-one': 'some value',
                'custom-header-two': 'another value',
            };

            await request({
                url: CALLED_URL,
                options: {
                    headers: CUSTOM_HEADERS,
                },
            });

            expect(mockFetch).toHaveBeenCalledWith(
                CALLED_URL,
                expect.objectContaining({
                    method: 'GET',
                    headers: {
                        [HeadersConst.CONTENT_TYPE]: 'application/json',
                        [HeadersConst.AUTHORIZATION]: `Bearer ${TOKEN}`,
                        [HeadersConst.X_CLIENT_VERSION]: CLIENT_VERSION,
                        ...CUSTOM_HEADERS,
                    },
                }),
            );
        });

        it('overrides existing headers with provided values', async () => {
            const request = createRequestService({ enableAccessCheck: false });
            const CUSTOM_HEADERS = {
                [HeadersConst.CONTENT_TYPE]: 'text/plain',
            };

            await request({
                url: CALLED_URL,
                options: {
                    headers: CUSTOM_HEADERS,
                },
            });

            expect(mockFetch).toHaveBeenCalledWith(
                CALLED_URL,
                expect.objectContaining({
                    method: 'GET',
                    headers: {
                        [HeadersConst.CONTENT_TYPE]: 'text/plain',
                        [HeadersConst.X_CLIENT_VERSION]: CLIENT_VERSION,
                    },
                }),
            );
        });

        it('removes headers when value is explicitly set to null', async () => {
            const request = createRequestService({ enableAccessCheck: false });
            const CUSTOM_HEADERS = {
                [HeadersConst.CONTENT_TYPE]: null,
            };

            await request({
                url: CALLED_URL,
                options: {
                    headers: CUSTOM_HEADERS,
                },
            });

            expect(mockFetch).toHaveBeenCalledWith(
                CALLED_URL,
                expect.objectContaining({
                    method: 'GET',
                    headers: {
                        [HeadersConst.X_CLIENT_VERSION]: CLIENT_VERSION,
                    },
                }),
            );
        });
    });
    it('Applies query params', async () => {
        const request = createRequestService();

        const queryParams = {
            param1: 'value1',
            param2: 'value2',
        };

        await request({
            url: CALLED_URL,
            query: queryParams,
        });

        expect(mockFetch).toHaveBeenCalledWith(
            `${CALLED_URL}?param1=value1&param2=value2`,
            expect.anything(),
        );
    });
    it('Expands array query params and leaves out empty ones', async () => {
        const request = createRequestService();

        await request({
            url: CALLED_URL,
            query: {
                expand: ['ALL'],
                statuses: ['ACTIVE', 'DRAFT'],
                customer_id: 'cust_1',
                page: 1,
                missing: undefined,
                cleared: null,
            },
        });

        expect(mockFetch).toHaveBeenCalledWith(
            `${CALLED_URL}?expand%5B%5D=ALL&statuses%5B%5D=ACTIVE&statuses%5B%5D=DRAFT&customer_id=cust_1&page=1`,
            expect.anything(),
        );
    });
    it('marks a request the scope refuses as reported, and does not send it', async () => {
        mockIsRequestGranted.mockReturnValueOnce(false);
        const request = createRequestService();

        const error: unknown = await request({
            url: CALLED_URL,
            operation: 'payment.view_list',
        }).catch((refusal: unknown) => refusal);

        expect(error).toMatchObject({ statusCode: 403, errorCode: 'USER_NOT_ALLOWED' });
        expect(isReported(error)).toBe(true);
        expect(mockFetch).not.toHaveBeenCalled();
        expect(loggerWarn).toHaveBeenCalledWith(
            'PORTAL_SCOPE_DENIED',
            expect.any(String),
            expect.objectContaining({ operation: 'payment.view_list' }),
        );
        expect(loggerError).not.toHaveBeenCalled();
    });

    it('reports a failed request under its own code, with the error itself', async () => {
        const request = createRequestService();
        const errorResponse = new TypeError('Failed to fetch');
        mockFetch.mockRejectedValueOnce(errorResponse);

        await expect(request({ url: CALLED_URL })).rejects.toThrow(errorResponse);
        expect(loggerError).toHaveBeenCalledWith(
            'REQUEST_FAILED',
            'Request did not reach the API',
            expect.objectContaining({ path: '/test', method: 'GET' }),
            errorResponse,
        );
    });

    it('reports the path only, never the query string a customer appears in', async () => {
        const request = createRequestService();
        mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

        await expect(
            request({ url: CALLED_URL, query: { email: 'someone@example.com' } }),
        ).rejects.toThrow();

        const [, , context] = loggerError.mock.calls[0] as [string, string, { path: string }];
        expect(context.path).toBe('/test');
        expect(JSON.stringify(context)).not.toContain('someone@example.com');
    });
    it('sends the token current at request time, not the one captured at construction', async () => {
        const REFRESHED = 'refreshed-token-456';
        const request = createRequestService({ enableAccessCheck: true });

        await request({ url: CALLED_URL });

        expect(mockFetch).toHaveBeenLastCalledWith(
            CALLED_URL,
            expect.objectContaining({
                headers: expect.objectContaining({
                    [HeadersConst.AUTHORIZATION]: `Bearer ${TOKEN}`,
                }),
            }),
        );

        // What the background refresh does to the shared ref, mid-session.
        authState.accessToken.value = REFRESHED;
        await request({ url: CALLED_URL });

        expect(mockFetch).toHaveBeenLastCalledWith(
            CALLED_URL,
            expect.objectContaining({
                headers: expect.objectContaining({
                    [HeadersConst.AUTHORIZATION]: `Bearer ${REFRESHED}`,
                }),
            }),
        );
    });

    describe('error responses', () => {
        const jsonErrorResponse = (
            status: number,
            body: unknown,
            requestId = 'req_123',
        ): Partial<Response> => ({
            ok: false,
            status,
            json: () => Promise.resolve(body),
            headers: new Headers({
                'Content-Type': 'application/json',
                [HeadersConst.X_REQUEST_ID]: requestId,
            }),
        });

        it('hands the caller a failure it has already reported, however it failed', async () => {
            const request = createRequestService();

            mockFetch.mockResolvedValueOnce(jsonErrorResponse(500, { message: 'Boom' }));
            await expect(request({ url: CALLED_URL }).catch(isReported)).resolves.toBe(true);

            // Not every failure is a status: a call that never reached the API is reported too.
            mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
            await expect(request({ url: CALLED_URL }).catch(isReported)).resolves.toBe(true);
        });

        it('rejects with the message and field the API sent', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonErrorResponse(422, {
                    message: 'VAT number is invalid',
                    field: 'vat_number',
                }),
            );

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                name: 'ApiError',
                hasError: true,
                statusCode: 422,
                message: 'VAT number is invalid',
                requestId: 'req_123',
                field: 'vat_number',
            });
        });

        it('rejects with the resource the API said the error is about', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonErrorResponse(422, {
                    message: 'Payment failed for invoice',
                    resource_type: 'PAYMENT',
                    resource_id: 'inv_1',
                }),
            );

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                statusCode: 422,
                resourceType: 'PAYMENT',
                resourceId: 'inv_1',
            });
        });

        it('rejects with a real Error, so a reporter can title and group it', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(422, { message: 'Nope' }));

            const rejection: unknown = await request({ url: CALLED_URL }).catch(
                (error: unknown) => error,
            );

            expect(rejection).toBeInstanceOf(ApiError);
            expect(rejection).toBeInstanceOf(Error);
            expect((rejection as Error).stack).toBeTruthy();
        });

        it('carries the request id into the log, which is the join to the backend', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(500, { message: 'Server error' }));

            await expect(request({ url: CALLED_URL })).rejects.toThrow();

            expect(loggerError).toHaveBeenCalledWith(
                'REQUEST_FAILED',
                'Request failed',
                expect.objectContaining({ statusCode: 500, requestId: 'req_123' }),
                expect.any(ApiError),
            );
        });

        it('groups by endpoint and status rather than by customer', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(500, {}));

            await expect(request({ url: CALLED_URL })).rejects.toThrow();

            const [, , context] = loggerError.mock.calls[0] as [
                string,
                string,
                { fingerprint: string[] },
            ];
            expect(context.fingerprint).toEqual(['REQUEST_FAILED', 'GET', '/test', '500']);
        });

        it('groups the requests for different resources of one endpoint together', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(404, {}));

            await expect(
                request({
                    url: 'https://api.test/v1/portal/invoices/invo_CwDE5i0vwh6mRsDTju1w/pdf',
                }),
            ).rejects.toThrow();

            const [, , context] = loggerError.mock.calls[0] as [
                string,
                string,
                { path: string; fingerprint: string[] },
            ];
            expect(context.fingerprint).toEqual([
                'REQUEST_FAILED',
                'GET',
                '/v1/portal/invoices/:id/pdf',
                '404',
            ]);
            expect(context.path).toBe('/v1/portal/invoices/invo_CwDE5i0vwh6mRsDTju1w/pdf');
        });

        it('groups every forbidden call of one screen into a single issue', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(403, {}));
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(403, {}));

            await expect(request({ url: 'https://api.test/v1/portal/invoices' })).rejects.toThrow();
            await expect(
                request({ url: 'https://api.test/v1/portal/payment-methods' }),
            ).rejects.toThrow();

            const fingerprints = loggerError.mock.calls.map(
                ([, , context]) => (context as { fingerprint: string[] }).fingerprint,
            );
            expect(fingerprints).toEqual([['REQUEST_FORBIDDEN'], ['REQUEST_FORBIDDEN']]);

            const [, , context] = loggerError.mock.calls[0] as [string, string, { path: string }];
            expect(context.path).toBe('/v1/portal/invoices');
        });

        it('groups every call a lapsed session fails into a single issue', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(401, {}));
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(401, {}));

            await expect(request({ url: 'https://api.test/v1/portal/invoices' })).rejects.toThrow();
            await expect(
                request({ url: 'https://api.test/v1/portal/payment-methods' }),
            ).rejects.toThrow();

            const fingerprints = loggerError.mock.calls.map(
                ([, , context]) => (context as { fingerprint: string[] }).fingerprint,
            );
            expect(fingerprints).toEqual([['REQUEST_UNAUTHORIZED'], ['REQUEST_UNAUTHORIZED']]);
        });

        it('groups every call a dropped connection fails into one warning', async () => {
            const request = createRequestService();
            mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
            mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

            await expect(
                request({ url: 'https://api.test/v1/portal/payment-acceptors' }),
            ).rejects.toThrow();
            await expect(request({ url: 'https://api.test/v1/portal/invoices' })).rejects.toThrow();

            const contexts = loggerError.mock.calls.map(
                ([, , context]) => context as { fingerprint: string[]; path: string },
            );
            expect(contexts.map(({ fingerprint }) => fingerprint)).toEqual([
                ['REQUEST_UNREACHABLE'],
                ['REQUEST_UNREACHABLE'],
            ]);
            expect(contexts[0]?.path).toBe('/v1/portal/payment-acceptors');
        });

        it('keeps a failure that is not the fetch itself on its own endpoint', async () => {
            const request = createRequestService();
            mockFetch.mockRejectedValueOnce(new Error('could not build the request'));

            await expect(request({ url: CALLED_URL })).rejects.toThrow();

            const [, message, context] = loggerError.mock.calls[0] as [
                string,
                string,
                { fingerprint: string[] },
            ];
            expect(message).toBe('Request failed');
            expect(context.fingerprint).toEqual(['REQUEST_FAILED', 'GET', '/test', 'undefined']);
        });

        it('drops to a warning for a status the caller said it expects', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(401, {}));

            await expect(
                request({ url: CALLED_URL, options: { expectedStatusCodes: [401] } }),
            ).rejects.toThrow();

            expect(loggerError).not.toHaveBeenCalled();
            expect(loggerWarn).toHaveBeenCalledWith(
                'REQUEST_FAILED',
                'Request failed with an expected status',
                expect.objectContaining({
                    statusCode: 401,
                    // Kept apart from the issue for the sessions that really were refused.
                    fingerprint: ['REQUEST_FAILED', 'GET', '/test', '401'],
                }),
                expect.any(ApiError),
            );
        });

        it('drops to a warning for a block that answers every failure of its own call', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(500, {}));

            await expect(
                request({ url: CALLED_URL, options: { isExpectedFailure: true } }),
            ).rejects.toThrow();

            expect(loggerError).not.toHaveBeenCalled();
            expect(loggerWarn).toHaveBeenCalledWith(
                'REQUEST_FAILED',
                'Request failed, and the block that asked for it says so',
                expect.objectContaining({ statusCode: 500 }),
                expect.any(ApiError),
            );
        });

        // The block says the same thing whether the API refused or never answered, so the status
        // the other two options key on is not there to read.
        it('drops to a warning for such a block even when the call never reached the API', async () => {
            const request = createRequestService();
            mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

            await expect(
                request({ url: CALLED_URL, options: { isExpectedFailure: true } }),
            ).rejects.toThrow();

            expect(loggerError).not.toHaveBeenCalled();
            expect(loggerWarn).toHaveBeenCalledWith(
                'REQUEST_FAILED',
                'Request failed, and the block that asked for it says so',
                expect.objectContaining({ path: '/test' }),
                expect.any(TypeError),
            );
        });

        it('drops to a warning for an error the caller said it expects', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonErrorResponse(404, { resource_type: 'PROMOTION_CODE', resource_id: 'promo' }),
            );

            await expect(
                request({
                    url: CALLED_URL,
                    options: {
                        isExpectedError: (error) => error.resourceType === 'PROMOTION_CODE',
                    },
                }),
            ).rejects.toThrow();

            expect(loggerError).not.toHaveBeenCalled();
            expect(loggerWarn).toHaveBeenCalledWith(
                'REQUEST_FAILED',
                'Request failed with an expected status',
                expect.objectContaining({ statusCode: 404 }),
                expect.any(ApiError),
            );
        });

        it('still reports an error the caller does not expect', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonErrorResponse(404, { resource_type: 'CUSTOMER', resource_id: 'cust_1' }),
            );

            await expect(
                request({
                    url: CALLED_URL,
                    options: {
                        isExpectedError: (error) => error.resourceType === 'PROMOTION_CODE',
                    },
                }),
            ).rejects.toThrow();

            expect(loggerError).toHaveBeenCalled();
        });

        it('still reports a status the caller did not expect', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(500, {}));

            await expect(
                request({ url: CALLED_URL, options: { expectedStatusCodes: [401] } }),
            ).rejects.toThrow();

            expect(loggerError).toHaveBeenCalled();
        });

        it('does not report an API error as a parse failure', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(500, { message: 'Server error' }));

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                statusCode: 500,
                message: 'Server error',
            });
            expect(loggerError).not.toHaveBeenCalledWith(
                'REQUEST_PARSE_FAILED',
                expect.anything(),
                expect.anything(),
                expect.anything(),
            );
        });

        it('rejects with a parse failure when the body is not valid JSON', async () => {
            const request = createRequestService();
            const parseError = new SyntaxError('Unexpected token < in JSON at position 0');
            mockFetch.mockResolvedValueOnce({
                ok: false,
                status: 502,
                json: () => Promise.reject(parseError),
                headers: new Headers({
                    'Content-Type': 'application/json',
                    [HeadersConst.X_REQUEST_ID]: 'req_456',
                }),
            });

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                name: 'ApiError',
                hasError: true,
                statusCode: 502,
                requestId: 'req_456',
            });
            expect(loggerError).toHaveBeenCalledOnce();
            expect(loggerError).toHaveBeenCalledWith(
                'REQUEST_PARSE_FAILED',
                'Failed to parse JSON response',
                expect.objectContaining({
                    path: '/test',
                    method: 'GET',
                    statusCode: 502,
                    requestId: 'req_456',
                    fingerprint: ['REQUEST_PARSE_FAILED', 'GET', '/test', '502'],
                }),
                parseError,
            );
        });

        it('rejects with the error code and the outcome of a closed checkout session', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonErrorResponse(410, {
                    type: 'INVALID_REQUEST',
                    code: 'CHECKOUT_SESSION_CLOSED',
                    message: 'checkout session is closed',
                    checkout_session: { status: 'COMPLETED' },
                }),
            );

            const error = await request({ url: CALLED_URL }).catch((e: unknown) => e);

            expect(error).toMatchObject({
                statusCode: 410,
                errorCode: 'CHECKOUT_SESSION_CLOSED',
                checkoutSessionStatus: 'COMPLETED',
            });
            // `code` is what payment handlers branch on; an API code must not land there.
            expect(error).not.toHaveProperty('code');
        });

        it('reads only string fields from an error body', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonErrorResponse(422, { message: { nested: true }, field: 'email' }),
            );

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                message: 'Request failed with status 422',
                field: 'email',
            });
        });

        it('falls back to the status when the error body names no message', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonErrorResponse(404, {}));

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                hasError: true,
                statusCode: 404,
                message: 'Request failed with status 404',
                requestId: 'req_123',
            });
            expect(loggerError).not.toHaveBeenCalledWith(
                'REQUEST_PARSE_FAILED',
                expect.anything(),
                expect.anything(),
                expect.anything(),
            );
        });

        it('rejects when an error status arrives as an HTML page', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce({
                ok: false,
                status: 500,
                text: () => Promise.resolve('<html>Internal Server Error</html>'),
                headers: new Headers({
                    'Content-Type': 'text/html; charset=utf-8',
                    [HeadersConst.X_REQUEST_ID]: 'req_789',
                }),
            });

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                hasError: true,
                statusCode: 500,
                requestId: 'req_789',
            });
        });

        it('rejects instead of handing back an error response as a PDF', async () => {
            const request = createRequestService();
            const blob = vi.fn();
            mockFetch.mockResolvedValueOnce({
                ok: false,
                status: 403,
                blob,
                headers: new Headers({
                    'Content-Type': 'application/pdf',
                    [HeadersConst.X_REQUEST_ID]: 'req_pdf',
                }),
            });

            await expect(request({ url: CALLED_URL })).rejects.toMatchObject({
                hasError: true,
                statusCode: 403,
                requestId: 'req_pdf',
            });
            expect(blob).not.toHaveBeenCalled();
        });
    });

    describe('collection responses', () => {
        const okResponse = (body: unknown, contentType = 'application/json') => ({
            ok: true,
            status: 200,
            json: () => Promise.resolve(body),
            text: () => Promise.resolve('<html>Gateway</html>'),
            headers: new Headers({
                'Content-Type': contentType,
                [HeadersConst.X_REQUEST_ID]: 'req_789',
            }),
        });

        it('hands back the page when the body carries rows', async () => {
            const request = createRequestService();
            const page = { data: [{ id: 'inv_1' }], page: 1, limit: 10, links: { current: '/x' } };
            mockFetch.mockResolvedValueOnce(okResponse(page));

            await expect(request({ url: CALLED_URL, isCollection: true })).resolves.toEqual(page);
            expect(loggerError).not.toHaveBeenCalled();
        });

        // A customer who simply has some invoices must not be told the load failed.
        it('takes a page of rows that carries no links, which is still a page of rows', async () => {
            const request = createRequestService();
            const page = { data: [{ id: 'inv_1' }], page: 1, limit: 10 };
            mockFetch.mockResolvedValueOnce(okResponse(page));

            await expect(request({ url: CALLED_URL, isCollection: true })).resolves.toEqual(page);
        });

        it('rejects a 200 whose body is not a page of rows, under the status the API sent', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(okResponse({ message: 'Something else entirely' }));

            await expect(request({ url: CALLED_URL, isCollection: true })).rejects.toMatchObject({
                name: 'ApiError',
                hasError: true,
                statusCode: 200,
                requestId: 'req_789',
                message: 'Something else entirely',
            });
            expect(loggerError).toHaveBeenCalledWith(
                'REQUEST_FAILED',
                'Request failed',
                expect.objectContaining({
                    path: '/test',
                    requestId: 'req_789',
                    fingerprint: ['REQUEST_FAILED', 'GET', '/test', '200'],
                }),
                expect.any(ApiError),
            );
        });

        it('rejects rows that are not rows', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(okResponse({ data: null, links: {} }));

            await expect(request({ url: CALLED_URL, isCollection: true })).rejects.toMatchObject({
                name: 'ApiError',
                message: 'The API answered a list with something that is not one',
            });
        });

        it('rejects a list that did not come back as JSON at all', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(okResponse(undefined, 'text/html'));

            await expect(request({ url: CALLED_URL, isCollection: true })).rejects.toMatchObject({
                name: 'ApiError',
                statusCode: 200,
            });
        });

        it('reports the failure itself, so the list above it does not report it twice', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(okResponse({ message: 'Gateway' }));

            await expect(
                request({ url: CALLED_URL, isCollection: true }).catch(isReported),
            ).resolves.toBe(true);
        });

        it('leaves a single resource alone, which is not asked to be a page of rows', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(okResponse({ id: 'cus_1' }));

            await expect(request({ url: CALLED_URL })).resolves.toEqual({ id: 'cus_1' });
        });
    });

    describe('content types', () => {
        const jsonResponse = (body: unknown, contentType: string) => ({
            ok: true,
            status: 200,
            json: () => Promise.resolve(body),
            headers: new Headers({ 'Content-Type': contentType }),
        });

        it('parses a JSON body sent with a charset parameter', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(
                jsonResponse({ id: 'inv_1' }, 'application/json; charset=utf-8'),
            );

            await expect(request({ url: CALLED_URL })).resolves.toEqual({ id: 'inv_1' });
        });

        it('matches the media type regardless of casing', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce(jsonResponse({ id: 'inv_2' }, 'Application/JSON'));

            await expect(request({ url: CALLED_URL })).resolves.toEqual({ id: 'inv_2' });
        });

        it('returns the body as text when the response is genuinely not JSON', async () => {
            const request = createRequestService();
            mockFetch.mockResolvedValueOnce({
                ok: true,
                status: 200,
                text: () => Promise.resolve('plain body'),
                headers: new Headers({ 'Content-Type': 'text/plain' }),
            });

            await expect(request({ url: CALLED_URL })).resolves.toBe('plain body');
        });

        it('returns a blob for a successful PDF response', async () => {
            const request = createRequestService();
            const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
            mockFetch.mockResolvedValueOnce({
                ok: true,
                status: 200,
                blob: () => Promise.resolve(pdf),
                headers: new Headers({ 'Content-Type': 'application/pdf' }),
            });

            await expect(request({ url: CALLED_URL })).resolves.toBe(pdf);
        });
    });

    describe('access token', () => {
        const RENEWED = 'renewed-token-789';
        const unauthorized = () =>
            Promise.resolve({
                ok: false,
                status: 401,
                json: () => ({ message: 'Unauthorized' }),
                headers: new Headers({ 'Content-Type': 'application/json' }),
            });
        const bearers = () =>
            mockFetch.mock.calls.map(
                ([, init]) => (init as RequestInit & { headers: Record<string, string> }).headers,
            );

        it('waits for a fresh token before sending', async () => {
            authState.getFreshAccessToken.mockResolvedValueOnce(RENEWED);
            await createRequestService()({ url: CALLED_URL });

            expect(bearers()[0][HeadersConst.AUTHORIZATION]).toBe(`Bearer ${RENEWED}`);
        });

        it('retries once with a renewed token after a 401', async () => {
            mockFetch.mockImplementationOnce(unauthorized);
            authState.renewAccessToken.mockResolvedValueOnce(RENEWED);

            await expect(createRequestService()({ url: CALLED_URL })).resolves.toEqual({});

            expect(authState.renewAccessToken).toHaveBeenCalledWith(TOKEN);
            expect(bearers().map((h) => h[HeadersConst.AUTHORIZATION])).toEqual([
                `Bearer ${TOKEN}`,
                `Bearer ${RENEWED}`,
            ]);
            expect(loggerError).not.toHaveBeenCalled();
        });

        it('rejects with the 401 when no renewed token is to be had', async () => {
            mockFetch.mockImplementation(unauthorized);

            await expect(createRequestService()({ url: CALLED_URL })).rejects.toMatchObject({
                statusCode: 401,
            });
            expect(mockFetch).toHaveBeenCalledTimes(1);
        });

        it('does not retry a second time when the renewed token is rejected too', async () => {
            mockFetch.mockImplementation(unauthorized);
            authState.renewAccessToken.mockResolvedValue(RENEWED);

            await expect(createRequestService()({ url: CALLED_URL })).rejects.toMatchObject({
                statusCode: 401,
            });
            expect(mockFetch).toHaveBeenCalledTimes(2);
            expect(authState.renewAccessToken).toHaveBeenCalledTimes(1);
        });

        it('leaves a 401 alone on calls that carry no access token', async () => {
            mockFetch.mockImplementation(unauthorized);

            await expect(
                createRequestService({ enableAccessCheck: false })({ url: CALLED_URL }),
            ).rejects.toMatchObject({ statusCode: 401 });
            expect(mockFetch).toHaveBeenCalledTimes(1);
            expect(authState.renewAccessToken).not.toHaveBeenCalled();
        });
    });

    describe('credentials', () => {
        it('omits credentials by default', async () => {
            const request = createRequestService();
            await request({ url: CALLED_URL });

            expect(mockFetch).toHaveBeenCalledWith(
                CALLED_URL,
                expect.objectContaining({ credentials: 'omit' }),
            );
        });

        it.each([
            'https://identity.test/oauth/token',
            'https://identity.test/v1/oauth/refresh-token',
        ])(
            'sends them to the refresh-cookie endpoint %s when the service asks for it',
            async (url) => {
                const request = createRequestService({
                    enableAccessCheck: false,
                    includeRefreshCookie: true,
                });
                await request({ url });

                expect(mockFetch).toHaveBeenCalledWith(
                    url,
                    expect.objectContaining({ credentials: 'include' }),
                );
            },
        );

        it.each([
            CALLED_URL,
            'https://identity.test/oauth/token/../../portal/customers',
            'https://identity.test/oauth/tokens',
            'https://identity.test/oauth/token%2F..%2Fportal',
            'https://identity.test/portal/oauth/token-exchange',
        ])('omits them from %s even when the service asks for them', async (url) => {
            const request = createRequestService({
                enableAccessCheck: false,
                includeRefreshCookie: true,
            });
            await request({ url });

            expect(mockFetch.mock.calls[0][1].credentials).toBe('omit');
        });

        it('omits them however a caller passes them in the request options', async () => {
            const request = createRequestService();
            await request({
                url: 'https://identity.test/oauth/token',
                // @ts-expect-error credentials are not a request option
                options: { credentials: 'include' },
            });

            expect(mockFetch).toHaveBeenCalledWith(
                'https://identity.test/oauth/token',
                expect.objectContaining({ credentials: 'omit' }),
            );
        });
    });
});
