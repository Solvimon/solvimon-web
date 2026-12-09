import type { HostPageContract } from './ConfigProvider.types';

/**
 * Where a gateway returns the customer to, as the element will hand it to the gateway.
 *
 * A relative value is resolved against the page, which is what a host writing `/checkout/done`
 * means. Anything that is no URL at all is refused here rather than where it is used: there it
 * would throw inside a payment already under way, leaving the form stuck with nothing said.
 */
export function readReturnUrl(returnUrl: string | undefined): string | undefined {
    if (returnUrl === undefined) return undefined;

    let url: URL;
    try {
        url = new URL(returnUrl, window.location.href);
    } catch {
        throw new Error(`The Solvimon returnUrl must be a URL, got "${returnUrl}".`);
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error(`The Solvimon returnUrl must be http or https, got "${url.protocol}".`);
    }

    return url.toString();
}

/** What the element may do to the page it is on, as its host allows. */
export const readHostPage = (props: {
    returnUrl?: string;
    disableCountryLookup?: boolean;
}): HostPageContract => ({
    returnUrl: readReturnUrl(props.returnUrl),
    guessCountry: !props.disableCountryLookup,
});
