import type { ErrorCode } from '@/components/providers/LoggerProvider/LoggerProvider.types';

export function toError(error: unknown): Error {
    return error instanceof Error ? error : new Error('Something went wrong while fetching data.');
}

const REPORTED = Symbol('reported');

/**
 * Marks a failure the layer that raised it has already told the host about, so a caller that
 * handles it itself can tell it from one nothing has reported. Only the request service marks: a
 * failed call is reported there whatever it rejects with, while a fault on the way through —
 * a payload that would not map, a mapper that throws — reaches its caller unreported.
 *
 * A failure that cannot carry the mark reads as unreported, which errs towards saying too much.
 */
export function markReported<T>(error: T): T {
    if (typeof error === 'object' && error !== null) {
        try {
            Object.defineProperty(error, REPORTED, { value: true });
        } catch {
            // Frozen or sealed: nothing to do, and an unmarked failure still gets reported.
        }
    }

    return error;
}

export function isReported(error: unknown): boolean {
    return typeof error === 'object' && error !== null && REPORTED in error;
}

/**
 * Thrown where an element cannot carry on and the failure has a code of its own. The error
 * boundary reports it once, under that code, instead of as `UNHANDLED_ERROR`.
 */
export class CodedError extends Error {
    readonly code: ErrorCode;
    readonly context: Record<string, unknown>;

    constructor(code: ErrorCode, message: string, context: Record<string, unknown> = {}) {
        super(message);
        this.name = 'CodedError';
        this.code = code;
        this.context = context;
    }
}
