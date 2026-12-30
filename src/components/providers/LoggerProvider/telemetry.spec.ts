import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { LogEntry, LogLevel } from './LoggerProvider.types';
import { createTelemetryLogSink, isTelemetryEnabled, resetTelemetry } from './telemetry';
import type { PendingReport } from './telemetry';

const enqueue = vi.fn<(report: PendingReport) => void>();
vi.mock('./telemetryReporter', () => ({ enqueue: (report: PendingReport) => enqueue(report) }));

function anEntry(level: LogLevel, code: string, context?: Record<string, unknown>): LogEntry {
    return {
        schemaVersion: 1,
        level,
        code,
        message: `${code} happened`,
        timestamp: '2026-12-30T10:00:00.000Z',
        reference: 'SV-7F3K2A9Q',
        ...(context ? { context } : {}),
    };
}

/** The sink hands the reporter its work through a dynamic import, which settles a microtask later. */
async function reports(): Promise<PendingReport[]> {
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalled());
    return enqueue.mock.calls.map(([report]) => report);
}

describe('telemetry log sink', () => {
    beforeEach(() => {
        resetTelemetry();
        enqueue.mockClear();
    });

    const sink = createTelemetryLogSink(() => ({ enabled: true, environment: 'TEST' }));

    it('reports warnings and errors', async () => {
        sink(anEntry('error', 'PAYMENT_AUTHORIZATION_FAILED'));
        sink(anEntry('warn', 'PROMOTION_CODE_REJECTED'));

        await vi.waitFor(() => expect(enqueue).toHaveBeenCalledTimes(2));
    });

    it('reports nothing for info and debug entries', async () => {
        sink(anEntry('info', 'SCREEN_SHOWN'));
        sink(anEntry('debug', 'STEP_ENTERED'));
        sink(anEntry('error', 'REQUEST_FAILED'));

        expect(await reports()).toHaveLength(1);
    });

    it('reports one code once, however often it happens', async () => {
        sink(anEntry('error', 'REQUEST_FAILED'));
        sink(anEntry('error', 'REQUEST_FAILED'));
        sink(anEntry('error', 'INVOICE_PREVIEW_FAILED'));

        const sent = await reports();
        expect(sent.map(({ entry }) => entry.code)).toEqual([
            'REQUEST_FAILED',
            'INVOICE_PREVIEW_FAILED',
        ]);
    });

    it('reports a code again when it comes back at another level', async () => {
        // `REQUEST_FAILED` is a warning for a failure a screen answered itself and an error for
        // one it could not. The handled one must not silence the real one.
        sink(anEntry('warn', 'REQUEST_FAILED'));
        sink(anEntry('error', 'REQUEST_FAILED'));

        const sent = await reports();
        expect(sent.map(({ entry }) => entry.level)).toEqual(['warn', 'error']);
    });

    it('stops at twenty reports from one page', async () => {
        for (let index = 0; index < 25; index += 1) {
            sink(anEntry('error', `CODE_${index}`));
        }

        await vi.waitFor(() => expect(enqueue).toHaveBeenCalledTimes(20));
        expect(enqueue).toHaveBeenCalledTimes(20);
    });

    it('carries the entries before it as breadcrumbs, whatever their level', async () => {
        sink(anEntry('debug', 'STEP_ENTERED'));
        sink(anEntry('info', 'SCREEN_SHOWN'));
        sink(anEntry('error', 'REQUEST_FAILED'));

        const [report] = await reports();
        expect(report?.breadcrumbs.map(({ code }) => code)).toEqual([
            'STEP_ENTERED',
            'SCREEN_SHOWN',
        ]);
    });

    it('keeps the last thirty breadcrumbs, oldest first', async () => {
        for (let index = 0; index < 35; index += 1) {
            sink(anEntry('info', `STEP_${index}`));
        }
        sink(anEntry('error', 'REQUEST_FAILED'));

        const [report] = await reports();
        expect(report?.breadcrumbs).toHaveLength(30);
        expect(report?.breadcrumbs.at(0)?.code).toBe('STEP_5');
        expect(report?.breadcrumbs.at(-1)?.code).toBe('STEP_34');
    });

    it('sends nothing at all when the host switched reporting off', async () => {
        const off = createTelemetryLogSink(() => ({ enabled: false, environment: 'TEST' }));
        off(anEntry('info', 'SCREEN_SHOWN'));
        off(anEntry('error', 'REQUEST_FAILED'));

        // Not even as another element's trail: an entry from an element that opted out is not kept.
        sink(anEntry('error', 'INVOICE_PREVIEW_FAILED'));

        const [report] = await reports();
        expect(report?.entry.code).toBe('INVOICE_PREVIEW_FAILED');
        expect(report?.breadcrumbs).toEqual([]);
    });

    it('sends nothing until an element names an environment', async () => {
        const unconfigured = createTelemetryLogSink(() => ({ enabled: true }));
        unconfigured(anEntry('error', 'REQUEST_FAILED'));
        sink(anEntry('error', 'INVOICE_PREVIEW_FAILED'));

        expect((await reports()).map(({ entry }) => entry.code)).toEqual([
            'INVOICE_PREVIEW_FAILED',
        ]);
    });

    it('is on unless it is switched off, including from an attribute that is a string', () => {
        expect(isTelemetryEnabled(undefined)).toBe(true);
        expect(isTelemetryEnabled(true)).toBe(true);
        expect(isTelemetryEnabled(false)).toBe(false);
        expect(isTelemetryEnabled('false')).toBe(false);
    });
});
