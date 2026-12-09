import type { Environment } from '@solvimon/solvimon-types';
import type { getConfig } from '@/config/lib';
import type { ServiceApiUrls } from '@/config/types';

export interface ConfigProviderProps {
    /**
     * The solvimon environment to be used
     */
    environment: Environment;
    /**
     * Base URLs for the Solvimon services this element calls, each replacing the one its
     * `environment` would use. For hosts that route SDK traffic themselves — a proxy, or an
     * environment of their own — so they need not replace `window.fetch` for the whole page. It
     * applies to this element alone, and a service left out keeps the environment's own URL.
     */
    apiUrls?: Partial<ServiceApiUrls>;
    /**
     * Where a payment gateway sends the customer back to, in place of the page the element is on.
     * The SDK adds its own query parameters to it and takes them off again once it has read them.
     */
    returnUrl?: string;
    /**
     * Stops a form with no country set from looking the customer's up, which calls
     * `api.country.is`. An absent boolean attribute is `false`, so this is phrased as the thing
     * being switched off: the default has to be what the SDK already did.
     * @default false
     */
    disableCountryLookup?: boolean;
}

export type Config = ReturnType<typeof getConfig>;

/** What an element may do to the page it is on, as its host allows. */
export interface HostPageContract {
    returnUrl?: string;
    guessCountry: boolean;
}
