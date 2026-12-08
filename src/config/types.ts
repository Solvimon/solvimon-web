import type { Environment } from '@solvimon/solvimon-types';

/** The base URL of each Solvimon service the SDK calls, including the `/v1` the paths hang off. */
export interface ServiceApiUrls {
    identity: string;
    config: string;
    transaction: string;
    event: string;
}

export interface Config {
    apiUrls: ServiceApiUrls;
}

/** The environments the published package supports, and the only ones a host may name. */
export type PublicEnvironment = Extract<Environment, 'TEST' | 'LIVE'>;

/** Everything else in the union: development infrastructure, stripped from the published build. */
export type InternalEnvironment = Exclude<Environment, PublicEnvironment>;
