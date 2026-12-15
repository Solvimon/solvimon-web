import { ensureCustomElementDefined } from './registry.ce';
import type {
    CoreConfiguration,
    RegisteredComponentId,
    RegisteredScreenId,
    SolvimonMountConfig,
    SolvimonMountInstance,
    SolvimonMountResult,
} from './types';
import type { SolvimonEventListeners } from './events.types';
import type { LogSink } from '@/components/providers/LoggerProvider/LoggerProvider.types';
import { getSessionReference } from '@/utils/sessionReference';

type ElementProps = Record<string, unknown>;

function resolveContainer(container: Element | string): Element {
    if (typeof container === 'string') {
        const el = document.querySelector(container);
        if (!el) {
            throw new Error(`Solvimon: container not found for selector "${container}"`);
        }

        return el;
    }

    return container;
}

function setElementProps(element: HTMLElement, props: ElementProps): void {
    const definedProps: ElementProps = {};

    for (const [key, value] of Object.entries(props)) {
        if (value === undefined) continue;
        definedProps[key] = value;
    }

    Object.assign(element, definedProps);
}

/**
 * Reports a failed entry load to a host that passed `onLog`. One that did not learns of it through
 * the mount result instead, so the rejection is never left to surface as an unhandled one.
 *
 * Under a code of its own, not the `INITIAL_DATA_LOAD_FAILED` a mounted screen reports: a chunk
 * that never downloaded is the host's network or its asset hosting, while a screen whose data
 * failed is an API call. They are triaged by different people, and the host branches on the code.
 */
function reportLoadFailure(
    id: string,
    type: 'component' | 'screen',
    error: unknown,
    onLog?: LogSink,
): void {
    onLog?.({
        schemaVersion: 1,
        level: 'error',
        code: 'ENTRY_LOAD_FAILED',
        message: `Solvimon: failed to load the "${id}" ${type}`,
        timestamp: new Date().toISOString(),
        // The same reference the logger inside the tree uses, so a load failure and whatever the
        // customer did next are one session rather than two unconnected reports.
        reference: getSessionReference(),
        context: { id, type },
        error,
    });
}

function mountSolvimonElement(
    container: Element | string,
    id: RegisteredComponentId | RegisteredScreenId,
    type: 'component' | 'screen',
    props: ElementProps,
    on: SolvimonEventListeners = {},
    onLog?: LogSink,
    tagPrefix?: string,
): SolvimonMountInstance {
    // Both resolved before the entry loads, so a bad container or an unknown id still throws at the
    // call site rather than inside a promise the caller never sees.
    const parent = resolveContainer(container);
    const definition = ensureCustomElementDefined(id, type, tagPrefix);

    let element: HTMLElement | undefined;
    let unmounted = false;
    // A container that was in the page and no longer is was taken away under the mount; one that
    // was detached from the start is a host building its subtree offline, which still mounts.
    const wasConnected = parent.isConnected;

    /**
     * The same failure whichever side of the mount it came from. The retry is made once and kept:
     * a host that offers it on a button would otherwise mount a second element into the container
     * on a second press, with no handle to take the first one back out.
     */
    const failedWith = (error: unknown): SolvimonMountResult => {
        let retried: SolvimonMountInstance | undefined;

        return {
            status: 'failed',
            error,
            retry: () =>
                (retried ??= mountSolvimonElement(
                    container,
                    id,
                    type,
                    props,
                    on,
                    onLog,
                    tagPrefix,
                )),
        };
    };

    // The entry arrives over the network, so the element is appended once it does. `unmount` stays
    // synchronous, and calling it before the entry lands cancels the mount.
    const mounted = definition.then<SolvimonMountResult, SolvimonMountResult>(
        (tagName) => {
            if (unmounted || (wasConnected && !parent.isConnected)) {
                return { status: 'cancelled' };
            }

            // The host's own properties and listeners go on here, and either can throw: a setter
            // of its own, or a listener that is not one. Thrown from inside the promise it would
            // reject `mounted`, which is the unhandled rejection this result exists to replace.
            try {
                element = document.createElement(tagName);
                setElementProps(element, props);
                // Before the append, so even an event dispatched as the element connects is heard.
                for (const [name, listener] of Object.entries(on)) {
                    // `Object.entries` loses which listener belongs to which event; `on` is typed by name.
                    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
                    element.addEventListener(name, listener as EventListener);
                }
                parent.appendChild(element);
            } catch (error: unknown) {
                element?.remove();
                element = undefined;
                reportLoadFailure(id, type, error, onLog);

                return failedWith(error);
            }

            return { status: 'attached', element };
        },
        (error: unknown) => {
            reportLoadFailure(id, type, error, onLog);

            return failedWith(error);
        },
    );

    return {
        mounted,
        unmount() {
            unmounted = true;
            element?.remove();
            element = undefined;
        },
    };
}

export function createSolvimonCore<TConfig extends SolvimonMountConfig>(
    config: TConfig,
): CoreConfiguration<TConfig>;
// A JavaScript host can still leave the configuration out. Its element then reports the missing
// environment, as an element does, rather than this throwing on `undefined`.
// eslint-disable-next-line @typescript-eslint/consistent-type-assertions
export function createSolvimonCore(config = {} as SolvimonMountConfig): CoreConfiguration {
    const { tagPrefix: _tagPrefix, ...elementConfig } = config;
    const mount =
        (type: 'component' | 'screen') =>
        (
            id: RegisteredComponentId | RegisteredScreenId,
            {
                container,
                on,
                ...props
            }: { container: Element | string; on?: SolvimonEventListeners },
        ) =>
            mountSolvimonElement(
                container,
                id,
                type,
                // `tagPrefix` configures the registry, not the element, so it is not set on it.
                { ...elementConfig, ...props },
                on,
                config.onLog,
                config.tagPrefix,
            );

    return { config, createComponent: mount('component'), createScreen: mount('screen') };
}
