import type { Environment } from '@solvimon/solvimon-types';
import { liveConfig } from './config.live';
import { testConfig } from './config.test';
import type { Config, PublicEnvironment, ServiceApiUrls } from './types';
import { internalEnvironments } from '@/config/internalEnvironments';

/** The service names, so a loop over an override set never drifts from the type. */
const SERVICE_NAMES = [
    'identity',
    'config',
    'transaction',
    'event',
] as const satisfies readonly (keyof ServiceApiUrls)[];

const publicEnvironments: Record<PublicEnvironment, Config> = {
    LIVE: liveConfig,
    TEST: testConfig,
};

/**
 * `internalEnvironments` is empty in the published build, so BETA and DEV resolve to nothing there
 * and are rejected below like any other unknown value.
 */
const environmentConfigs: Partial<Record<Environment, Config>> = {
    ...publicEnvironments,
    ...internalEnvironments,
};

export const isSupportedEnvironment = (environment: string): environment is Environment =>
    Object.hasOwn(environmentConfigs, environment);

/**
 * An absolute `http(s)` URL, which is all a service base may be. A relative or malformed one is
 * refused rather than resolved against the host page: silently calling the host's own origin with a
 * customer's bearer token is the failure this guards against.
 */
const readServiceUrl = (service: string, value: string): string => {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error(`The Solvimon ${service} API URL must be an absolute URL, got "${value}".`);
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error(
            `The Solvimon ${service} API URL must be http or https, got "${url.protocol}".`,
        );
    }

    // Normalised, so that two spellings of one URL are one session rather than two sign-ins, and
    // without the trailing slash that would double up against the segments every caller appends.
    return url.toString().replace(/\/+$/, '');
};

/**
 * The overrides that name a service, checked; `undefined` leaves the environment's own URL.
 *
 * Anything that is not a set of service names is refused rather than ignored. A host writes these
 * to send SDK traffic somewhere of its own, so quietly falling back to Solvimon's URLs — which is
 * what a JSON string from an HTML attribute, or a misspelled service, would otherwise do — would
 * send a customer's bearer token to an API the host believes it has routed away from.
 */
const readApiUrls = (overrides: Partial<ServiceApiUrls>): Partial<ServiceApiUrls> => {
    if (typeof overrides !== 'object' || overrides === null || Array.isArray(overrides)) {
        throw new Error(
            `The Solvimon API URLs must be an object of service names, got ${typeof overrides}.`,
        );
    }

    const isService = (key: string): key is keyof ServiceApiUrls =>
        SERVICE_NAMES.some((service) => service === key);
    const unknown = Object.keys(overrides).filter((key) => !isService(key));
    if (unknown.length) {
        throw new Error(
            `Unknown Solvimon API URL ${unknown.length > 1 ? 'services' : 'service'} ${unknown
                .map((key) => `"${key}"`)
                .join(', ')}. Supported services are ${SERVICE_NAMES.join(', ')}.`,
        );
    }

    return Object.fromEntries(
        SERVICE_NAMES.flatMap((service) => {
            const value = overrides[service];
            return value === undefined ? [] : [[service, readServiceUrl(service, value)]];
        }),
    );
};

/**
 * The environment's configuration, with any service base URL the host set for this instance alone.
 * An override is opt-in and per instance, so two elements on one page may call different services.
 */
export const getConfig = (
    environment: Environment,
    apiUrls?: Partial<ServiceApiUrls>,
): Config & { environment: Environment } => {
    const config = environmentConfigs[environment];

    // A custom element takes its attributes as strings, so no type stops a host writing
    // `environment="DEV"` against the published package. Refused outright rather than resolved to a
    // default: silently pointing a misconfigured integration at the wrong environment is worse for
    // a billing SDK than failing where the cause is still visible.
    if (!config) {
        throw new Error(
            `Unknown Solvimon environment "${environment}". Supported environments are ${Object.keys(
                environmentConfigs,
            )
                .sort()
                .join(', ')}.`,
        );
    }

    return {
        environment,
        ...config,
        apiUrls: { ...config.apiUrls, ...(apiUrls ? readApiUrls(apiUrls) : {}) },
    };
};
