import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { version } from '../../../../package.json';
import type { LogEntry, LogLevel } from './LoggerProvider.types';
import type { PendingReport } from './telemetry';

const ENDPOINT = 'https://test.api.solvimon.com/v1/portal/telemetry/solvimon-web';

const fetchMock = vi.fn<typeof fetch>();

/** A fresh module per test: the batch it is holding and its listeners are per page. */
async function loadReporter() {
    vi.resetModules();
    return import('./telemetryReporter');
}

function anEntry(level: LogLevel, code: string, overrides: Partial<LogEntry> = {}): LogEntry {
    return {
        schemaVersion: 1,
        level,
        code,
        message: `${code} happened`,
        timestamp: '2026-12-30T10:00:00.000Z',
        reference: 'SV-7F3K2A9Q',
        ...overrides,
    };
}

function aReport(entry: LogEntry, breadcrumbs: LogEntry[] = []): PendingReport {
    return { entry, environment: 'TEST', breadcrumbs };
}

/** What was sent, as it went on the wire. */
function sentPayload(call = 0): string {
    const body = fetchMock.mock.calls[call]?.[1]?.body;
    return typeof body === 'string' ? body : '';
}

function sentBody(call = 0): Record<string, any> {
    return JSON.parse(sentPayload(call) || '{}');
}

function sentUrls(): unknown[] {
    return fetchMock.mock.calls.map(([url]) => url);
}

describe('telemetry reporter', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('sends one batch for the reports that arrived together', async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));
        enqueue(aReport(anEntry('warn', 'PROMOTION_CODE_REJECTED')));

        expect(fetchMock).not.toHaveBeenCalled();
        vi.runAllTimers();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const body = sentBody();
        expect(body.sdk_version).toBe(version);
        expect(body.environment).toBe('TEST');
        expect(body.user_agent).toBe(navigator.userAgent);
        expect(body.reports.map((report: { code: string }) => report.code)).toEqual([
            'REQUEST_FAILED',
            'PROMOTION_CODE_REJECTED',
        ]);
    });

    it('posts to the telemetry endpoint of the environment the element names', async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));
        vi.runAllTimers();

        expect(sentUrls()).toEqual([ENDPOINT]);
    });

    it('sends a batch per environment when two elements name different ones', async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));
        enqueue({ ...aReport(anEntry('error', 'INVOICE_PREVIEW_FAILED')), environment: 'LIVE' });
        vi.runAllTimers();

        expect(sentUrls()).toEqual([
            ENDPOINT,
            'https://api.solvimon.com/v1/portal/telemetry/solvimon-web',
        ]);
    });

    it('sends nothing for an environment the endpoint does not take', async () => {
        const { enqueue } = await loadReporter();
        // The endpoint accepts `TEST` and `LIVE` only, and an element on one of ours that is not
        // published would have its whole batch refused.
        enqueue({ ...aReport(anEntry('error', 'REQUEST_FAILED')), environment: 'BETA' });
        vi.runAllTimers();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('lifts the component and the request id out of the context, where they become tags', async () => {
        const { enqueue } = await loadReporter();
        enqueue(
            aReport(
                anEntry('error', 'REQUEST_FAILED', {
                    context: {
                        componentName: 'solvimon-checkout',
                        requestId: 'req-1',
                        statusCode: 500,
                    },
                }),
            ),
        );
        vi.runAllTimers();

        const [report] = sentBody().reports;
        expect(report.component_name).toBe('solvimon-checkout');
        expect(report.request_id).toBe('req-1');
        expect(report.context).toEqual({ statusCode: 500 });
    });

    it('describes an API call as the call it was, and anything else by its code', async () => {
        const { enqueue } = await loadReporter();
        enqueue(
            aReport(anEntry('error', 'REQUEST_FAILED'), [
                anEntry('info', 'SCREEN_SHOWN'),
                anEntry('warn', 'REQUEST_FAILED', {
                    context: {
                        path: '/v1/portal/payments/authorize',
                        method: 'POST',
                        statusCode: 402,
                        requestId: 'req-1',
                    },
                }),
            ]),
        );
        vi.runAllTimers();

        const [report] = sentBody().reports;
        expect(report.breadcrumbs).toEqual([
            {
                category: 'sdk',
                level: 'info',
                timestamp: '2026-12-30T10:00:00.000Z',
                message: 'SCREEN_SHOWN: SCREEN_SHOWN happened',
            },
            {
                category: 'http',
                level: 'warn',
                timestamp: '2026-12-30T10:00:00.000Z',
                message: 'POST /v1/portal/payments/authorize → 402',
                data: { status: 402, request_id: 'req-1' },
            },
        ]);
    });

    it('takes email addresses, tokens and long identifiers out of what it sends', async () => {
        const { enqueue } = await loadReporter();
        enqueue(
            aReport(
                anEntry('error', 'INVALID_EMAIL', {
                    message: 'Rejected buyer@acme.com',
                    context: {
                        handle: 'WkM0ZHh1czVrTnBUWEhDbW9BQ3hJSmVMTHJONFFaNHEucHVybA',
                        nested: { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl' },
                    },
                    errorSerialized: { name: 'ApiError', message: 'no account for buyer@acme.com' },
                }),
            ),
        );
        vi.runAllTimers();

        const [report] = sentBody().reports;
        expect(report.message).toBe('Rejected [redacted]');
        expect(report.error.message).toBe('no account for [redacted]');
        expect(report.context).toEqual({
            handle: '[redacted]',
            nested: { token: '[redacted]' },
        });
    });

    it('scrubs the stack too, where an error message turns up again', async () => {
        const { enqueue } = await loadReporter();
        enqueue(
            aReport(
                anEntry('error', 'REQUEST_FAILED', {
                    errorSerialized: {
                        name: 'ApiError',
                        message: 'no account for buyer@acme.com',
                        stack: 'ApiError: no account for buyer@acme.com\n    at request (sdk.mjs:1)',
                    },
                }),
            ),
        );
        vi.runAllTimers();

        const [report] = sentBody().reports;
        expect(report.error.stack).toBe(
            'ApiError: no account for [redacted]\n    at request (sdk.mjs:1)',
        );
    });

    it("carries the entry's own grouping key, which the report has no field for", async () => {
        const { enqueue } = await loadReporter();
        enqueue(
            aReport(
                anEntry('error', 'REQUEST_FAILED', {
                    fingerprint: ['REQUEST_FAILED', 'GET', '/v1/portal/invoices/:id', '500'],
                    context: { statusCode: 500 },
                }),
            ),
        );
        vi.runAllTimers();

        const [report] = sentBody().reports;
        expect(report.context).toEqual({
            statusCode: 500,
            fingerprint: ['REQUEST_FAILED', 'GET', '/v1/portal/invoices/:id', '500'],
        });
    });

    it('measures the body in bytes, not in characters', async () => {
        const { enqueue } = await loadReporter();
        // Three bytes per character: a batch that fits as a string and would not on the wire.
        const wide = '→'.repeat(400);
        for (let index = 0; index < 20; index += 1) {
            enqueue(
                aReport(
                    anEntry('error', `CODE_${index}`, { message: wide }),
                    Array.from({ length: 30 }, (_, step) =>
                        anEntry('info', `STEP_${step}`, { message: wide }),
                    ),
                ),
            );
        }
        vi.runAllTimers();

        expect(new TextEncoder().encode(sentPayload()).length).toBeLessThanOrEqual(64 * 1024);
    });

    it('sends what is waiting when the customer leaves the page', async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));

        window.dispatchEvent(new Event('pagehide'));

        expect(fetchMock).toHaveBeenCalledTimes(1);
        // The timer that was already running must not send the same batch again.
        vi.runAllTimers();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("sends without the customer's credentials, and outlives the page", async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));
        vi.runAllTimers();

        expect(fetchMock).toHaveBeenCalledWith(
            ENDPOINT,
            expect.objectContaining({
                method: 'POST',
                keepalive: true,
                credentials: 'omit',
                headers: { 'Content-Type': 'text/plain' },
            }),
        );
    });

    it('swallows a send that fails, so reporting never becomes the failure', async () => {
        fetchMock.mockImplementation(() => {
            throw new Error('blocked');
        });
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));

        expect(() => vi.runAllTimers()).not.toThrow();
    });

    it('sheds the trails rather than send a body the endpoint would refuse', async () => {
        const { enqueue } = await loadReporter();
        const longMessage = 'x'.repeat(400);
        const breadcrumbs = Array.from({ length: 30 }, (_, index) =>
            anEntry('info', `STEP_${index}`, { message: longMessage }),
        );
        for (let index = 0; index < 20; index += 1) {
            enqueue(aReport(anEntry('error', `CODE_${index}`), breadcrumbs));
        }
        vi.runAllTimers();

        const body = sentBody();
        expect(new TextEncoder().encode(sentPayload()).length).toBeLessThanOrEqual(64 * 1024);
        expect(body.reports).toHaveLength(20);
        expect(body.reports[0].breadcrumbs).toBeUndefined();
    });
});
