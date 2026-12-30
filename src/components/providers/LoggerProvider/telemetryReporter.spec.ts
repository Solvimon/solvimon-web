import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { version } from '../../../../package.json';
import type { LogEntry, LogLevel } from './LoggerProvider.types';
import type { PendingReport } from './telemetry';

const ENDPOINT = 'https://test.api.solvimon.com/v1/portal/telemetry/solvimon-web';

const beacon = vi.fn<(url: string, body: string) => boolean>();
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

/** What was sent, parsed back out of the beacon's body. */
function sentBody(call = 0): Record<string, any> {
    return JSON.parse(beacon.mock.calls[call]?.[1] ?? '{}');
}

describe('telemetry reporter', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        beacon.mockReset().mockReturnValue(true);
        fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
        Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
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

        expect(beacon).not.toHaveBeenCalled();
        vi.runAllTimers();

        expect(beacon).toHaveBeenCalledTimes(1);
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

        expect(beacon.mock.calls[0]?.[0]).toBe(ENDPOINT);
    });

    it('sends a batch per environment when two elements name different ones', async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));
        enqueue({ ...aReport(anEntry('error', 'INVOICE_PREVIEW_FAILED')), environment: 'LIVE' });
        vi.runAllTimers();

        expect(beacon.mock.calls.map(([url]) => url)).toEqual([
            ENDPOINT,
            'https://api.solvimon.com/v1/portal/telemetry/solvimon-web',
        ]);
    });

    it('sends nothing for an environment it has no API host for', async () => {
        const { enqueue } = await loadReporter();
        enqueue({
            ...aReport(anEntry('error', 'REQUEST_FAILED')),
            environment: 'STAGING' as never,
        });
        vi.runAllTimers();

        expect(beacon).not.toHaveBeenCalled();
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

    it('sends what is waiting when the customer leaves the page', async () => {
        const { enqueue } = await loadReporter();
        enqueue(aReport(anEntry('error', 'REQUEST_FAILED')));

        window.dispatchEvent(new Event('pagehide'));

        expect(beacon).toHaveBeenCalledTimes(1);
        // The timer that was already running must not send the same batch again.
        vi.runAllTimers();
        expect(beacon).toHaveBeenCalledTimes(1);
    });

    it('falls back to fetch when the browser refuses the beacon', async () => {
        beacon.mockReturnValue(false);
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
        beacon.mockImplementation(() => {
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
        expect(JSON.stringify(body).length).toBeLessThanOrEqual(64 * 1024);
        expect(body.reports).toHaveLength(20);
        expect(body.reports[0].breadcrumbs).toBeUndefined();
    });
});
