/**
 * What the customer had chosen on the manage-subscription screen before a payment gateway took
 * them away. Adding a method can redirect, and a redirect is a full page navigation, so the screen
 * remounts with everything back on what the subscription says. The choice is kept in
 * `sessionStorage` for the length of that trip and taken back once on the way in.
 */

const KEY_PREFIX = 'solvimon_subscription_management_redirect_selection:';

/** Long enough for a bank's app and a 3-D Secure challenge, short enough not to greet a later visit. */
const MAX_AGE_MS = 60 * 60 * 1000;

export interface SubscriptionSelection {
    /** The plan the customer had picked, which may be the one they are already on. */
    pricingPlanId?: string;
    /** Every pricing the form had enabled, including those of groups it is not changing. */
    enabledPricingIds: string[];
}

type StoredSelection = SubscriptionSelection & { savedAt: number };

const keyFor = (subscriptionId: string) => `${KEY_PREFIX}${subscriptionId}`;

const isStoredSelection = (value: unknown): value is StoredSelection => {
    if (typeof value !== 'object' || value === null) return false;

    const { savedAt, enabledPricingIds, pricingPlanId }: Record<string, unknown> = { ...value };

    return (
        typeof savedAt === 'number' &&
        Array.isArray(enabledPricingIds) &&
        enabledPricingIds.every((id) => typeof id === 'string') &&
        (typeof pricingPlanId === 'string' || pricingPlanId === undefined)
    );
};

export function clearSavedSelection(subscriptionId: string): void {
    try {
        sessionStorage.removeItem(keyFor(subscriptionId));
    } catch {
        // Storage that cannot be read holds nothing to clear.
    }
}

/**
 * Keeps the choice for a redirect that may be about to happen. A selection that cannot be stored
 * is simply not restored: the customer picks again, which is what happens today.
 */
export function saveSelection(subscriptionId: string, selection: SubscriptionSelection): void {
    const stored: StoredSelection = { ...selection, savedAt: Date.now() };

    try {
        sessionStorage.setItem(keyFor(subscriptionId), JSON.stringify(stored));
    } catch {
        // Private windows and sandboxed frames refuse to store; the screen works without it.
    }
}

/**
 * The choice from before the redirect, at most once. Anything unreadable, misshapen or older than
 * `MAX_AGE_MS` is dropped rather than restored, and what it names is checked against what the
 * subscription offers by the caller — this only says what was saved, not that it still exists.
 */
export function takeSavedSelection(subscriptionId: string): SubscriptionSelection | undefined {
    let raw: string | null = null;

    try {
        raw = sessionStorage.getItem(keyFor(subscriptionId));
    } catch {
        return undefined;
    }

    clearSavedSelection(subscriptionId);
    if (!raw) return undefined;

    let saved: unknown;
    try {
        saved = JSON.parse(raw);
    } catch {
        return undefined;
    }

    if (!isStoredSelection(saved)) return undefined;

    const age = Date.now() - saved.savedAt;
    if (age < 0 || age > MAX_AGE_MS) return undefined;

    return { pricingPlanId: saved.pricingPlanId, enabledPricingIds: saved.enabledPricingIds };
}
