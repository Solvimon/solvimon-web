/**
 * State a screen keeps for the length of a trip to a payment gateway. A redirect is a full page
 * navigation, so anything the customer had entered or picked is gone when they come back unless it
 * was put somewhere that survives: `sessionStorage`, under a key of the screen's own, scoped to
 * what it is about.
 *
 * What comes back is never trusted. It can be another tab's, a reload's, days old on a machine that
 * was asleep, or edited by hand, so the caller says what a valid value looks like and anything else
 * is dropped rather than restored.
 */

/** Long enough for a bank's app and a 3-D Secure challenge, short enough not to greet a later visit. */
const DEFAULT_MAX_AGE_MS = 60 * 60 * 1000;

type Stored = { savedAt: number; value: unknown };

const isStored = (raw: unknown): raw is Stored => {
    if (typeof raw !== 'object' || raw === null) return false;

    const { savedAt, value }: Record<string, unknown> = { ...raw };
    return typeof savedAt === 'number' && value !== undefined;
};

export interface RedirectState<T> {
    /** Keeps the value for a redirect that may be about to happen. */
    save: (value: T) => void;
    /** The value from before the redirect, at most once; it is cleared whether or not it is used. */
    take: () => T | undefined;
    clear: () => void;
}

export function createRedirectState<T>({
    keyPrefix,
    id,
    isValid,
    maxAgeMs = DEFAULT_MAX_AGE_MS,
    alsoClear = [],
    onSaveFailed,
}: {
    keyPrefix: string;
    /** What the state belongs to, so one subscription's is never read as another's. */
    id: string;
    isValid: (value: unknown) => value is T;
    maxAgeMs?: number;
    /** Keys of earlier versions of this state, cleared along with the current one. */
    alsoClear?: string[];
    /** Storage that refuses a write, for a caller that reports it. */
    onSaveFailed?: (error: unknown) => void;
}): RedirectState<T> {
    const key = `${keyPrefix}${id}`;

    const clear = () => {
        try {
            sessionStorage.removeItem(key);
            alsoClear.forEach((legacyKey) => sessionStorage.removeItem(legacyKey));
        } catch {
            // Storage that cannot be read holds nothing to clear.
        }
    };

    return {
        clear,

        save(value) {
            const stored: Stored = { savedAt: Date.now(), value };

            try {
                sessionStorage.setItem(key, JSON.stringify(stored));
            } catch (error) {
                // Private windows and sandboxed frames refuse to store; the screen works without it.
                onSaveFailed?.(error);
            }
        },

        take() {
            let raw: string | null = null;

            try {
                raw = sessionStorage.getItem(key);
            } catch {
                return undefined;
            }

            clear();
            if (!raw) return undefined;

            let stored: unknown;
            try {
                stored = JSON.parse(raw);
            } catch {
                return undefined;
            }

            if (!isStored(stored)) return undefined;

            const age = Date.now() - stored.savedAt;
            // A value from the future is one a clock change made meaningless, not a fresh one.
            if (age < 0 || age > maxAgeMs) return undefined;

            return isValid(stored.value) ? stored.value : undefined;
        },
    };
}
