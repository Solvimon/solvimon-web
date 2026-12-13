import { inject, type InjectionKey, type Ref } from 'vue';
import { isApiError } from '@/services/apiError';
import { getPortalUrlScope, type PortalScopePolicy } from '@/scopes/portalScopeGrants';
import type { PortalObject } from '@/types/checkoutSession';

/**
 * The policy of the element's portal_url. `undefined` for a portal type without one, whose requests
 * the API alone checks.
 */
export const PORTAL_SCOPE_INJECTION_KEY: InjectionKey<
    Readonly<Ref<PortalScopePolicy | undefined>>
> = Symbol('portalScope');

export type PortalScopeState =
    | { state: 'loading' }
    | { state: 'ready'; policy: PortalScopePolicy | undefined }
    /** The portal_url may not read itself (`portal_url.view`), or the API no longer has it. */
    | { state: 'denied' }
    /** The API could not be reached or did not answer; trying again may help. */
    | { state: 'unavailable' };

/** The portal types whose policy the SDK applies. */
const SCOPED_TYPES: ReadonlySet<PortalObject['type']> = new Set(['CUSTOMER']);

export const isScopedPortal = (portalObject: PortalObject): boolean =>
    SCOPED_TYPES.has(portalObject.type);

// One read per portal_url and API: a policy cannot change after creation, so every element on the
// page can share it for as long as one of them is mounted.
const policyReads = new Map<string, Promise<PortalScopePolicy>>();
const readers = new Map<string, number>();

export const getPolicyReadKey = (portalUrlId: string, transactionApiUrl: string): string =>
    [transactionApiUrl, portalUrlId].join('\u0000');

/**
 * The effective policy of the portal_url, read from the API once per key. A failed read is not
 * kept, so the next element (or a retry) asks again.
 */
export function readPortalScope(
    key: string,
    fetchPortalUrl: () => Promise<unknown>,
): Promise<PortalScopePolicy> {
    let read = policyReads.get(key);
    if (!read) {
        read = fetchPortalUrl().then((portalUrl) => {
            // A portal_url of a scoped type always answers with its effective policy; one without
            // is a response the SDK cannot read, and grants nothing.
            return getPortalUrlScope(portalUrl) ?? {};
        });
        policyReads.set(key, read);
        read.catch(() => policyReads.delete(key));
    }
    return read;
}

export function acquirePortalScope(key: string): void {
    readers.set(key, (readers.get(key) ?? 0) + 1);
}

/** Forgets a read once no element uses it, so a later mount sees a revoked or ended portal_url. */
export function releasePortalScope(key: string): void {
    const remaining = (readers.get(key) ?? 1) - 1;
    if (remaining > 0) {
        readers.set(key, remaining);
        return;
    }
    readers.delete(key);
    policyReads.delete(key);
}

/** The API answered with another portal_url than the one the element was given. */
export class PortalUrlMismatchError extends Error {
    constructor() {
        super('The portal_url read does not match the portal object');
        this.name = 'PortalUrlMismatchError';
    }
}

/** How a failed policy read ends: the API refused it, or it may work later. */
export function toFailedState(error: unknown): PortalScopeState {
    if (error instanceof PortalUrlMismatchError) return { state: 'denied' };
    const status = isApiError(error) ? error.statusCode : undefined;
    return status === 403 || status === 404 || status === 410
        ? { state: 'denied' }
        : { state: 'unavailable' };
}

/** The element's policy, or `undefined` outside a PortalScopeProvider or for an unscoped type. */
export function usePortalScopePolicy(): Readonly<Ref<PortalScopePolicy | undefined>> | undefined {
    return inject(PORTAL_SCOPE_INJECTION_KEY, undefined);
}
