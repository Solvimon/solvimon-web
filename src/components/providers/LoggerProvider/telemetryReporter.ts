import type { Environment } from '@solvimon/solvimon-types';
import { version } from '../../../../package.json';
import type { PendingReport } from './telemetry';
import type { LogEntry, LogLevel } from './LoggerProvider.types';
import { getConfig } from '@/config/lib';

/**
 * Shapes, scrubs and sends what `telemetry` collected. Imported on the first report, so a page
 * whose elements never fail downloads none of it.
 *
 * Not built on `createRequestService`: this is the one call the SDK makes with no session and no
 * bearer token — failures before and during sign-in are exactly what it exists to report — and
 * nothing waits on its answer.
 */

/** Long enough to gather the burst a failing screen produces, short enough to arrive. */
const FLUSH_DELAY_MS = 1000;
/** What the endpoint accepts in one request. A batch that cannot be made to fit is shed below. */
const BODY_LIMIT_BYTES = 64 * 1024;
const MESSAGE_LIMIT = 500;
/** Deep enough for any context the SDK logs, and under the nesting the endpoint refuses. */
const CONTEXT_DEPTH = 5;

const REDACTED = '[redacted]';

/**
 * A first pass at anything that should never leave the browser. The backend scrubs again, so this
 * is the layer that keeps a value out of the request rather than the last line of defence: an API
 * error message can echo what a customer typed, which is why there are two.
 *
 * The stack is scrubbed with everything else: a stack's first line is `name: message`, so an API
 * message that echoed a customer's input would leave in the trace after being taken out of
 * `message`. What it costs is a mangled frame wherever a bundler emitted a 32-character name.
 */
const EMAIL = /[^\s@<>()[\]]+@[^\s@<>()[\],]+\.[A-Za-z]{2,}/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
/** A run this long is a token, a handle or a key rather than prose. The endpoint cuts them too. */
const OPAQUE = /[A-Za-z0-9_-]{32,}/g;

interface Breadcrumb {
    category: string;
    level: LogLevel;
    timestamp: string;
    message?: string;
    data?: Record<string, unknown>;
}

interface Report {
    level: LogLevel;
    code: string;
    message: string;
    timestamp: string;
    reference: string;
    component_name?: string;
    request_id?: string;
    context?: Record<string, unknown>;
    error?: { name?: string; message?: string; stack?: string };
    breadcrumbs?: Breadcrumb[];
}

const pending: { environment: Environment; report: Report }[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function scrubText(value: string): string {
    return value.replace(EMAIL, REDACTED).replace(JWT, REDACTED).replace(OPAQUE, REDACTED);
}

function cut(value: string): string {
    return value.length > MESSAGE_LIMIT ? `${value.slice(0, MESSAGE_LIMIT - 1)}…` : value;
}

/** Scrubbed, JSON-safe and bounded in depth. Anything else a context holds is left out. */
function scrubValue(value: unknown, depth: number): unknown {
    if (typeof value === 'string') return cut(scrubText(value));
    if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
    if (depth >= CONTEXT_DEPTH) return undefined;
    if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
    if (typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value).flatMap(([key, item]) => {
                const scrubbed = scrubValue(item, depth + 1);
                return scrubbed === undefined ? [] : [[key, scrubbed]];
            }),
        );
    }

    return undefined;
}

function scrubContext(context: Record<string, unknown>): Record<string, unknown> | undefined {
    const scrubbed = Object.fromEntries(
        Object.entries(context).flatMap(([key, value]) => {
            const item = scrubValue(value, 1);
            return item === undefined ? [] : [[key, item]];
        }),
    );

    return Object.keys(scrubbed).length ? scrubbed : undefined;
}

/**
 * What the SDK did just before the report. An API call reads as the call it was, because that is
 * the breadcrumb that explains the failure after it; everything else reads as its code.
 */
function toBreadcrumb(entry: LogEntry): Breadcrumb {
    const { path, method, statusCode, requestId } = entry.context ?? {};
    const isRequest = typeof path === 'string' && typeof method === 'string';

    const data = isRequest
        ? {
              ...(typeof statusCode === 'number' ? { status: statusCode } : {}),
              ...(typeof requestId === 'string' ? { request_id: requestId } : {}),
          }
        : undefined;

    return {
        category: isRequest ? 'http' : 'sdk',
        level: entry.level,
        timestamp: entry.timestamp,
        message: cut(
            scrubText(
                isRequest
                    ? `${method} ${path}${typeof statusCode === 'number' ? ` → ${statusCode}` : ''}`
                    : `${entry.code}: ${entry.message}`,
            ),
        ),
        ...(data && Object.keys(data).length ? { data } : {}),
    };
}

function toReport({ entry, breadcrumbs }: PendingReport): Report {
    // Lifted out of the context: the endpoint turns these into Sentry tags of their own, and a tag
    // is what support searches by. It leaves them unscrubbed, which a long id in a message is not.
    const { componentName, requestId, ...context } = entry.context ?? {};
    // The endpoint groups by `code` and `component_name` and has no field for this, so the SDK's
    // own grouping key travels as context: it is what tells one failing endpoint from another.
    const scrubbedContext = scrubContext(
        entry.fingerprint ? { ...context, fingerprint: entry.fingerprint } : context,
    );

    return {
        level: entry.level,
        code: entry.code,
        message: cut(scrubText(entry.message)),
        timestamp: entry.timestamp,
        reference: entry.reference,
        ...(typeof componentName === 'string' ? { component_name: componentName } : {}),
        ...(typeof requestId === 'string' ? { request_id: requestId } : {}),
        ...(scrubbedContext ? { context: scrubbedContext } : {}),
        ...(entry.errorSerialized
            ? {
                  error: {
                      ...(entry.errorSerialized.name ? { name: entry.errorSerialized.name } : {}),
                      ...(entry.errorSerialized.message
                          ? { message: cut(scrubText(entry.errorSerialized.message)) }
                          : {}),
                      ...(entry.errorSerialized.stack
                          ? { stack: scrubText(entry.errorSerialized.stack) }
                          : {}),
                  },
              }
            : {}),
        ...(breadcrumbs.length ? { breadcrumbs: breadcrumbs.map(toBreadcrumb) } : {}),
    };
}

/**
 * `https://api.solvimon.com/v1/portal/telemetry/solvimon-web` and its TEST sibling. The endpoint
 * takes `TEST` and `LIVE` and refuses anything else, so an element on an environment of ours that
 * is not published reports nothing rather than posting a batch to be rejected.
 */
function endpointFor(environment: Environment): string | undefined {
    if (environment !== 'TEST' && environment !== 'LIVE') return undefined;

    try {
        return `${getConfig(environment).apiUrls.transaction}/portal/telemetry/solvimon-web`;
    } catch {
        return undefined;
    }
}

/** What the endpoint measures: bytes on the wire, which a string's length is not once it has a `→`. */
function byteLength(payload: string): number {
    return new TextEncoder().encode(payload).length;
}

function bodyFor(environment: Environment, reports: Report[]): string {
    return JSON.stringify({
        sdk_version: version,
        environment,
        user_agent: navigator.userAgent,
        reports,
    });
}

/**
 * The endpoint refuses a body over 64 kB outright, so an oversized batch sheds what matters least
 * — the trails first, then the contexts, then whole reports — rather than being sent to be
 * rejected.
 */
function fit(environment: Environment, reports: Report[]): Report[] {
    let batch = reports;
    const over = () => byteLength(bodyFor(environment, batch)) > BODY_LIMIT_BYTES;

    if (over()) batch = batch.map(({ breadcrumbs: _b, ...report }) => report);
    if (over()) batch = batch.map(({ context: _c, ...report }) => report);
    while (batch.length && over()) batch = batch.slice(0, -1);

    return batch;
}

function send(environment: Environment, reports: Report[]): void {
    const url = endpointFor(environment);
    const batch = fit(environment, reports);
    if (!url || !batch.length) return;

    const payload = bodyFor(environment, batch);

    try {
        // `navigator.sendBeacon` would be the obvious transport, but a beacon is sent with the
        // credentials mode set to `include` and no caller can change that, while every request
        // this SDK makes but the identity token pair omits them. `keepalive` buys the same
        // outlives-the-page behaviour; where a browser does not have it the flush on
        // `visibilitychange` has usually already sent the batch.
        //
        // `text/plain` keeps the call a simple request, so there is no preflight, and the endpoint
        // answers 415 to a request with no content type at all.
        void fetch(url, {
            method: 'POST',
            body: payload,
            headers: { 'Content-Type': 'text/plain' },
            keepalive: true,
            credentials: 'omit',
        }).catch(() => {});
    } catch {
        // A blocked endpoint, an offline customer or a refused beacon. Reporting is never the
        // failure a customer is shown, and a retry here would be a second one.
    }
}

function flush(): void {
    if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
    }

    const batch = pending.splice(0, pending.length);
    if (!batch.length) return;

    // Two elements on one page may name different environments, and each is a Sentry environment
    // and an endpoint of its own.
    const environments = [...new Set(batch.map(({ environment }) => environment))];
    for (const environment of environments) {
        send(
            environment,
            batch.filter((item) => item.environment === environment).map(({ report }) => report),
        );
    }
}

/**
 * A batch left in the timer when the customer leaves would never be sent, and the failure that
 * made them leave is the one worth having.
 */
function listen(): void {
    if (listening) return;
    listening = true;

    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush();
    });
}

export function enqueue(report: PendingReport): void {
    pending.push({ environment: report.environment, report: toReport(report) });
    listen();
    // Not reset per report: the delay gathers the burst rather than waiting out its end.
    timer ??= setTimeout(flush, FLUSH_DELAY_MS);
}

/** Sends whatever is waiting and forgets the page. Exists for tests. */
export function flushTelemetry(): void {
    flush();
}
