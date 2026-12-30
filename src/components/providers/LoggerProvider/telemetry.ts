import type { Environment } from '@solvimon/solvimon-types';
import type { LogEntry, LogSink } from './LoggerProvider.types';

/**
 * The SDK reports its own errors and warnings to Solvimon, which forwards them to Sentry, so that a
 * failure in a host's page is visible to us and not only to the host's own `onLog`.
 *
 * This half is loaded by every element — it sits in the shared chunk with the logger — so it holds
 * nothing but the ring buffer and the limits. Shaping, scrubbing and sending live in
 * `telemetryReporter`, which is imported on the first report and not before.
 *
 * Its state is per page rather than per element: two elements on one page share the breadcrumb
 * trail and the cap, which is what the limits are meant to protect our endpoint from.
 */

/** Entries kept as the trail attached to the next report. The endpoint refuses more than 30. */
const BREADCRUMB_LIMIT = 30;
/** Reports one page may send in all, which is also the most the endpoint takes in one request. */
const REPORT_LIMIT = 20;

export interface TelemetryContext {
    enabled: boolean;
    environment?: Environment;
}

/** What `telemetryReporter` is handed: the entry, its environment and the trail behind it. */
export interface PendingReport {
    entry: LogEntry;
    environment: Environment;
    breadcrumbs: LogEntry[];
}

const trail: LogEntry[] = [];
const reported = new Set<string>();
let reports = 0;
let reporter: Promise<typeof import('./telemetryReporter')> | undefined;

/**
 * A host switches reporting off with `telemetry: false`. An HTML attribute arrives as a string, so
 * `telemetry="false"` has to mean the same thing — the switch is always honoured, and the one
 * spelling a plain HTML integration can write must not read as "on".
 */
export function isTelemetryEnabled(telemetry: unknown): boolean {
    return telemetry !== false && telemetry !== 'false';
}

function send(report: PendingReport): void {
    // By level as well as code: `REQUEST_FAILED` is a warning for a failure a screen answered
    // itself and an error for one it could not, and the first must not silence the second.
    const key = `${report.entry.level}:${report.entry.code}`;
    if (reports >= REPORT_LIMIT || reported.has(key)) return;

    reported.add(key);
    reports += 1;

    // Fire and forget, in both directions: a chunk that never loaded and a reporter that threw are
    // both dropped here rather than logged, which would report the failure to report.
    reporter ??= import('./telemetryReporter');
    void reporter.then((module) => module.enqueue(report)).catch(() => {});
}

/**
 * The sink that feeds reporting. It takes every entry, whatever the host's `logLevel`: `warn` and
 * `error` become reports, and the rest are the breadcrumbs that say what led up to one.
 *
 * `context` is read per entry because a host may set `telemetry` after the element has mounted.
 * Nothing is kept from an element whose host opted out — not even as another element's breadcrumb.
 */
export function createTelemetryLogSink(context: () => TelemetryContext): LogSink {
    return (entry) => {
        try {
            const { enabled, environment } = context();
            if (!enabled || !environment) return;

            // Before the entry joins the trail, so a report never carries itself as a breadcrumb.
            if (entry.level === 'warn' || entry.level === 'error') {
                send({ entry, environment, breadcrumbs: [...trail] });
            }

            trail.push(entry);
            if (trail.length > BREADCRUMB_LIMIT) trail.shift();
        } catch {
            // Logging must not fail because reporting did.
        }
    };
}

/** Drops the trail and the limits. Exists for tests, which need a fresh page. */
export function resetTelemetry(): void {
    trail.length = 0;
    reported.clear();
    reports = 0;
    reporter = undefined;
}
