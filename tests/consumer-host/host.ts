/**
 * A host that is not us: plain TypeScript, no framework of its own, built by a bundler against the
 * package as `npm pack` produces it. Everything it does, it does through the published entry
 * points — never a path into `dist`, and never anything the workspace has that a consumer lacks.
 */
import { createSolvimonCore, SolvimonTagConflictError } from '@solvimon/solvimon-web/core';
import type { RegisteredScreenId, SolvimonMountResult } from '@solvimon/solvimon-web/core';

interface Scenario {
    name: string;
    portalObject?: Record<string, unknown>;
    tagPrefix?: string;
    /** Events this host takes over, as one with its own routing would. */
    cancelEvents?: string[];
}

interface MountRecord {
    id: string;
    status: string;
    error?: string;
    isTagConflict?: boolean;
}

declare global {
    interface Window {
        __SCENARIO__?: Scenario;
        /** What the suite reads back, so the host side of the contract can be asserted on. */
        __HOST__: {
            events: { name: string; detail: unknown }[];
            logs: { level: string; code: string; message: string }[];
            results: MountRecord[];
            ready: number;
        };
    }
}

const host: Window['__HOST__'] = { events: [], logs: [], results: [], ready: 0 };
window.__HOST__ = host;

const scenario: Scenario = window.__SCENARIO__ ?? { name: 'none' };

const messageOf = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

const record = (id: string, result: SolvimonMountResult) => {
    host.results.push({
        id,
        status: result.status,
        ...(result.status === 'failed'
            ? {
                  error: messageOf(result.error),
                  isTagConflict: result.error instanceof SolvimonTagConflictError,
              }
            : {}),
    });
};

const listen = (container: HTMLElement) => {
    const names = [
        'solvimon-ready',
        'solvimon-error',
        'solvimon-payment-succeeded',
        'solvimon-checkout-session-completed',
    ] as const;

    for (const name of names) {
        container.addEventListener(
            name,
            (event) => {
                if (name === 'solvimon-ready') host.ready += 1;
                // A host that routes for itself stops the SDK navigating away from its page.
                if (scenario.cancelEvents?.includes(name)) event.preventDefault();
                host.events.push({ name, detail: event.detail ?? null });
            },
            true,
        );
    }
};

async function run() {
    if (scenario.name === 'tag-conflict') {
        customElements.define('solvimon-checkout-session', class extends HTMLElement {});
    }

    const first = document.querySelector<HTMLElement>('#first');
    const second = document.querySelector<HTMLElement>('#second');
    if (!first || !second) return;

    listen(first);
    listen(second);

    const solvimon = createSolvimonCore({
        environment: 'TEST',
        locale: 'en-US',
        ...(scenario.tagPrefix ? { tagPrefix: scenario.tagPrefix } : {}),
        // A host that wants to know why something did not work passes this; the suite reads it.
        onLog: ({ level, code, message }) => host.logs.push({ level, code, message }),
    });

    // The portal object is whatever the platform handed this host; its shape is the API's.
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    const portalObject = scenario.portalObject as never;

    if (scenario.name === 'unknown-screen') {
        try {
            // Deliberately not one of the ids: a caller's mistake, which has to surface here
            // rather than as a blank element.
            // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
            const id = 'no-such-screen' as string as RegisteredScreenId;
            solvimon.createScreen(id, { container: first, portalObject });
        } catch (error) {
            host.results.push({ id: 'first', status: 'threw', error: messageOf(error) });
        }
        return;
    }

    const one = solvimon.createScreen('checkout-session', { container: first, portalObject });
    record('first', await one.mounted);

    if (scenario.name === 'two-instances') {
        const two = solvimon.createScreen('checkout-session', { container: second, portalObject });
        record('second', await two.mounted);
    }

    if (scenario.name === 'tag-conflict') {
        // With a prefix of its own it mounts beside whatever owns the canonical tag.
        const prefixed = createSolvimonCore({
            environment: 'TEST',
            locale: 'en-US',
            tagPrefix: 'acme',
        });
        record(
            'prefixed',
            await prefixed.createScreen('checkout-session', { container: second, portalObject })
                .mounted,
        );
    }
}

void run();
