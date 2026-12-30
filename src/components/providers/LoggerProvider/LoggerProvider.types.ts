export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type SerializedError =
    | { name?: string; message?: string; stack?: string; cause?: unknown }
    | undefined;

export type LogEntry = {
    /**
     * The shape of this entry. Bumped when a field changes meaning or goes away, so a consumer can
     * guard against a version they were not written for rather than reading a field that moved.
     */
    schemaVersion: 1;
    /** How severe the SDK considers it. Entries below `LoggerProvider`'s `logLevel` never arrive. */
    level: LogLevel;
    /**
     * What happened, as a stable identifier. Filter and branch on this rather than on `message`:
     * codes are part of the SDK's contract and are listed in the README, messages are not and are
     * reworded freely. A `string` is accepted alongside the known codes because `debug` and `info`
     * entries carry ad-hoc ones. `string & Record<never, never>` keeps that from swallowing the
     * known codes, so an editor still offers them.
     */
    code: ErrorCode | WarnCode | (string & Record<never, never>);
    /** A human-readable line for a person reading logs. Not stable — never match on it. */
    message: string;
    /** When the entry was created, as an ISO 8601 string. */
    timestamp: string;
    /**
     * Identifies the customer's visit, and is the identifier the SDK shows them when a payment
     * fails. Every entry from one session carries the same value, so a reference a customer quotes
     * leads to the whole sequence that led up to the failure rather than a single line of it.
     *
     * It survives the 3DS round trip and a reload, and is meaningless outside this browser session:
     * it names no customer and no account. Forward it to your reporter as a searchable tag.
     */
    reference: string;
    /**
     * Whatever the call site thought was worth knowing, plus the `componentName`, `environment` and
     * `url` every entry is enriched with. The URL is origin and path only — the query string is
     * left off because it tends to carry customer data. Never contains tokens or credentials.
     */
    context?: Record<string, unknown>;
    /**
     * How the entry should be grouped where a consumer aggregates them — Sentry's `fingerprint`, or
     * whatever theirs calls it. Set it when the `code` alone would collapse unrelated incidents
     * into one issue, or split one across many. Passed as a `fingerprint` key on the log context.
     */
    fingerprint?: string[];
    /**
     * The thrown value behind the entry, untouched — usually an `Error`, but the SDK passes on
     * whatever it caught. Not JSON-safe: serializing it directly tends to yield `{}`, so use
     * `errorSerialized` for anything that leaves the browser.
     */
    error?: unknown;
    /** The same failure flattened to plain fields, for sending onwards or writing down. */
    errorSerialized?: SerializedError;
};

export type LogSink = (entry: LogEntry) => void;

export type Logger = {
    debug: (code: string, message: string, context?: Record<string, unknown>) => void;
    info: (code: string, message: string, context?: Record<string, unknown>) => void;
    warn: (
        code: WarnCode,
        message: string,
        context?: Record<string, unknown>,
        err?: unknown,
    ) => void;
    error: (
        code: ErrorCode,
        message: string,
        context?: Record<string, unknown>,
        err?: unknown,
    ) => void;
    capture: (
        err: unknown,
        context?: Record<string, unknown> & { code?: ErrorCode; message?: string },
    ) => void;
};

export interface LoggerProviderProps {
    /**
     * The minimum log level to emit.
     */
    logLevel?: LogLevel;
    /**
     * The function to call when a log is emitted.
     */
    onLog?: LogSink;
    /**
     * Whether the SDK reports its own errors and warnings to Solvimon, which forwards them to our
     * error tracking so that a failure in your page is visible to us too. On unless you set it to
     * `false`, which is always honoured and sends nothing at all.
     *
     * What is sent, and what is not, is in the README under "What the SDK reports to Solvimon".
     */
    telemetry?: boolean;
}

export type WarnCode =
    /** Also an `ErrorCode`: the level separates a failure the SDK absorbed from one it did not. */
    | 'REQUEST_FAILED'
    | 'ACTIVE_SCHEDULE_NOT_FOUND'
    | 'MISSING_REQUIRED_PROPERTIES'
    | 'UI_COMPONENT_RECOVERED'
    | 'ADYEN_INVALID_CONFIGURATION'
    | 'PAYMENT_INTEGRATION_NOT_RENDERABLE'
    | 'APPLE_PAY_FORM_INCOMPLETE'
    /** The buyer's device has no Apple Pay. A domain it is not registered for is `APPLE_PAY_ERROR`. */
    | 'APPLE_PAY_UNAVAILABLE'
    | 'CHECKOUT_FORM_STATE_NOT_SAVED'
    | 'CHECKOUT_SESSION_CLOSED'
    | 'CHECKOUT_SESSION_UPDATE_REFUSED'
    | 'CHECKOUT_SESSION_EDIT_NOT_APPLIED'
    | 'CHECKOUT_SESSION_SEVERAL_INVOICES'
    | 'CHECKOUT_SESSION_COMPLETION_CHECK_FAILED'
    | 'INVOICE_PREVIEW_SKIPPED'
    | 'RECURRING_AMOUNT_UNRESOLVED'
    | 'ON_DEMAND_CHARGE_REFUSED'
    | 'INVOICE_NO_LONGER_PAYABLE'
    | 'PAYMENT_OUTCOME_UNCONFIRMED'
    | 'PROMOTION_CODE_REJECTED'
    | 'TRANSLATION_LOAD_FAILED'
    | 'UNSUPPORTED_LOCALE';

export type ErrorCode =
    | 'REQUEST_FAILED'
    | 'UNHANDLED_ERROR'
    | 'RESOURCE_REVOKED'
    | 'PORTAL_TYPE_NOT_ALLOWED'
    | 'INVALID_EMAIL'
    | 'INVALID_COUNTRY_CODE'
    | 'PAYMENT_INTEGRATION_INITIALIZATION_FAILED'
    | 'PAYMENT_AUTHORIZATION_FAILED'
    | 'TOKENIZATION_FAILED'
    | 'INVALID_TOKEN'
    | 'SESSION_EXPIRED'
    | 'PORTAL_URL_EXPIRED'
    | 'PORTAL_URL_REVOKED'
    | 'PORTAL_TOKEN_UNAVAILABLE'
    | 'INVALID_REDIRECT_RESULT'
    | 'PAYMENT_DETAILS_CALL_FAILED'
    | 'COLLECTION_LOAD_FAILED'
    | 'PAYMENT_METHODS_LOAD_FAILED'
    | 'PAYMENT_METHOD_OPTIONS_LOAD_FAILED'
    | 'NO_PAYMENT_METHODS_AVAILABLE'
    | 'INTEGRATION_ERROR'
    | 'APPLE_PAY_ERROR'
    | 'APPLE_PAY_AUTHORIZATION_FAILED'
    | 'PROMOTION_CODE_APPLY_FAILED'
    | 'PROMOTION_CODE_REMOVE_FAILED'
    | 'SUBSCRIPTION_UPDATE_FAILED'
    | 'SHIPPED_SUBSCRIPTIONS_LOAD_FAILED'
    | 'SHIPPING_ADDRESSES_LOAD_FAILED'
    | 'SHIPPING_ADDRESS_SAVE_FAILED'
    | 'SHIPPING_ADDRESS_DELETE_FAILED'
    | 'SUBSCRIPTION_PLAN_CHANGE_FAILED'
    | 'SUBSCRIPTION_PAYMENT_METHOD_UPDATE_FAILED'
    | 'PRICING_PLAN_GROUP_LOAD_FAILED'
    | 'PAYMENT_ACCEPTORS_LOAD_FAILED'
    | 'PAYMENT_ACCEPTOR_SAVE_FAILED'
    | 'PAYMENT_ACCEPTOR_DELETE_FAILED'
    | 'SUBSCRIPTION_PAYMENT_ACCEPTORS_SAVE_FAILED'
    | 'SUBSCRIPTION_CANCELLATION_FAILED'
    | 'INITIAL_DATA_LOAD_FAILED'
    /** The entry chunk itself never loaded, so no screen was ever drawn to ask for data. */
    | 'ENTRY_LOAD_FAILED'
    | 'SUBSCRIPTION_LOAD_FAILED'
    | 'CHECKOUT_SESSION_LOAD_FAILED'
    | 'CHECKOUT_SESSION_UPDATE_FAILED'
    | 'INVOICE_PREVIEW_FAILED'
    | 'TOP_UP_FAILED'
    | 'ON_DEMAND_ITEMS_LOAD_FAILED'
    | 'ON_DEMAND_CHARGE_FAILED'
    | 'AUTO_TOP_UP_SAVE_FAILED'
    | 'AUTO_TOP_UP_CANCELLATION_FAILED'
    | 'REQUEST_PARSE_FAILED'
    | 'ADYEN_SUBMIT_FAILED'
    | 'STRIPE_SUBMIT_FAILED'
    | 'STRIPE_CONFIRMATION_TOKEN_FAILED'
    | 'STRIPE_ACTION_FAILED'
    | 'STRIPE_REDIRECT_RETURN_FAILED'
    | 'ADYEN_PAYMENT_FAILED'
    | 'PAYMENT_DETAILS_REJECTED'
    | 'PAYMENT_ACCEPTOR_MISSING';
