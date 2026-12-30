<script setup lang="ts">
import { createSolvimonCore } from '@solvimon/solvimon-web/core';
import type {
    Environment,
    LogEntry,
    RegisteredComponentId,
    RegisteredScreenId,
} from '@solvimon/solvimon-web/core';
import { onMounted, onUnmounted, ref } from 'vue';

/**
 * What a Playwright test hands the app through `window.__SOLVIMON_TEST_CONFIG__`, set by an init
 * script so it is in place before the app boots. Without one the app keeps its original behaviour:
 * the DEV portal object below, steered by `?email=` and `?country=`.
 */
interface TestConfig {
    screen?: RegisteredScreenId;
    /** Mounts this component instead of a screen. */
    component?: RegisteredComponentId;
    environment?: string;
    locale?: string;
    portalObject?: Record<string, unknown>;
    configuration?: Record<string, unknown>;
    /** Events the host cancels, to drive the flows a host takes over from the SDK. */
    cancelEvents?: string[];
    /** Service base URLs for this instance, as a host that routes SDK traffic itself passes them. */
    apiUrls?: Record<string, string>;
    /** What the element may do to the page it is on, as a host sets it. */
    returnUrl?: string;
    /** Whether the SDK reports its own errors and warnings to Solvimon. */
    telemetry?: boolean;
}

/** What the tests read back, so the host side of the contract can be asserted on too. */
interface RecordedEvents {
    logs: Pick<LogEntry, 'level' | 'code' | 'message' | 'context'>[];
    errors: string[];
    ready: number;
    /** The actions a screen hands back to the host, which is where those flows end. */
    actions: { action: string; detail: Record<string, unknown> }[];
    /** The events the host cancelled, in order, as `cancelEvents` asked. */
    cancelled: string[];
    /** Rejections the SDK left unhandled, which reach the host's page rather than its `onLog`. */
    unhandledRejections: string[];
}

declare global {
    interface Window {
        __SOLVIMON_TEST_CONFIG__?: TestConfig;
        __SOLVIMON_EVENTS__?: RecordedEvents;
    }
}

const screenContainer = ref<HTMLDivElement | null>(null);

const events: RecordedEvents = {
    logs: [],
    errors: [],
    ready: 0,
    actions: [],
    cancelled: [],
    unhandledRejections: [],
};
window.__SOLVIMON_EVENTS__ = events;

window.addEventListener('unhandledrejection', (event) => {
    const { reason } = event;
    events.unhandledRejections.push(reason instanceof Error ? reason.message : String(reason));
});

const testConfig = window.__SOLVIMON_TEST_CONFIG__;

const getQueryParam = (name: string) =>
    new URLSearchParams(window.location.search).get(name) ?? undefined;

const DEFAULT_PORTAL_OBJECT = {
    object_type: 'PORTAL_URL',
    id: 'purl_PwDmbS0v5xMRnNCvrp14',
    type: 'INIT_PRICING_PLAN_SUBSCRIPTION',
    pricing_plan_id: 'ppl_example',
    token: 'WkM0ZHh1czVrTnBUWEhDbW9BQ3hJSmVMTHJONFFaNHEucHVybF9Qd0RtYlMwdjV4TVJuTkN2cnAxNA==',
    status: 'PUBLISHED',
};

const portalObject = testConfig?.portalObject ?? DEFAULT_PORTAL_OBJECT;

const configuration = testConfig?.configuration ?? {
    email: getQueryParam('email'),
    countryCode: getQueryParam('country'),
};

const handleLog = (entry: LogEntry) => {
    events.logs.push({
        level: entry.level,
        code: entry.code,
        message: entry.message,
        context: entry.context,
    });

    if (entry.level === 'error') {
        console.error(entry.code, entry.message, ...(entry.context ? [entry.context] : []));
    }
};

const solvimon = createSolvimonCore({
    // Only reached when the app is opened by hand: every Playwright test names TEST, which the
    // published build the suite runs against keeps. DEV resolves in `npm run build:internal`.
    // The published `Environment` is `TEST | LIVE`, so naming an internal one needs a cast.
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    environment: (testConfig?.environment ?? 'DEV') as unknown as Environment,
    ...(testConfig?.apiUrls ? { apiUrls: testConfig.apiUrls } : {}),
    ...(testConfig?.returnUrl ? { returnUrl: testConfig.returnUrl } : {}),
    locale: testConfig?.locale ?? 'en-US',
    ...(testConfig?.telemetry === undefined ? {} : { telemetry: testConfig.telemetry }),
    logLevel: 'info',
    onLog: handleLog,
});

let unmountScreen: (() => void) | null = null;

/**
 * `solvimon-ready` and `solvimon-error` are dispatched on the custom element, which the SDK appends asynchronously.
 * Listening on the container in the capture phase catches them either way: capture reaches an
 * ancestor even for events that do not bubble.
 */
const getErrorMessage = (event: Event): string => {
    if (!('detail' in event)) return 'unknown error';

    // `solvimon-error` carries the Error with its code, element and reference.
    const { detail } = event;
    const error =
        typeof detail === 'object' && detail !== null && 'error' in detail
            ? detail.error
            : undefined;
    return error instanceof Error ? error.message : 'unknown error';
};

const getActionDetail = (event: Event): { action: string; detail: Record<string, unknown> } => {
    if (!('detail' in event)) return { action: 'unknown', detail: {} };

    const detail = event.detail;
    if (typeof detail === 'object' && detail !== null && 'action' in detail) {
        const { action, ...rest } = detail;
        return { action: String(action), detail: rest };
    }

    return { action: 'unknown', detail: {} };
};

const recordScreenEvents = (container: HTMLElement) => {
    container.addEventListener('solvimon-ready', () => (events.ready += 1), true);
    container.addEventListener(
        'solvimon-action-request',
        (event) => events.actions.push(getActionDetail(event)),
        true,
    );
    container.addEventListener(
        'solvimon-error',
        (event) => events.errors.push(getErrorMessage(event)),
        true,
    );

    // A host that takes a flow over: only an event the SDK made cancelable can actually be stopped.
    for (const name of testConfig?.cancelEvents ?? []) {
        container.addEventListener(
            name,
            (event) => {
                event.preventDefault();
                events.cancelled.push(name);
            },
            true,
        );
    }
};

onMounted(() => {
    if (!screenContainer.value) return;

    recordScreenEvents(screenContainer.value);

    if (testConfig?.component) {
        unmountScreen = solvimon.createComponent(testConfig.component, {
            container: screenContainer.value,
            // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
            portalObject: portalObject as never,
            // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
            configuration: testConfig.configuration as never,
        }).unmount;
        return;
    }

    unmountScreen = solvimon.createScreen(testConfig?.screen ?? 'checkout', {
        container: screenContainer.value,
        // Neither the portal object's type nor a screen's configuration is known to consumers that
        // cannot install the types package, and this app mounts whichever screen a test names.
        // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
        portalObject: portalObject as never,
        // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
        configuration: configuration as never,
    }).unmount;
});

onUnmounted(() => {
    unmountScreen?.();
});
</script>

<template>
    <div class="app">
        <h1>Solvimon Test App</h1>
        <div ref="screenContainer" class="screen-root" />
    </div>
</template>

<style scoped>
.app {
    padding: 2rem;
    max-width: 1200px;
    margin: 0 auto;
}

h1 {
    margin-bottom: 2rem;
}

.screen-root {
    min-height: 320px;
}
</style>
