import { onMounted, ref } from 'vue';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import { isReported } from '@/utils/error';
import { ApiError } from '@/services/apiError';

/**
 * A fetch whose failure the screen renders itself, for a block the rest of the screen does without.
 * It still holds up the first paint, but it cannot fail the load: a host piping `onLog` into
 * monitoring would otherwise hear `INITIAL_DATA_LOAD_FAILED` for something the SDK handled.
 *
 * Only a failure the request service has already reported is the block's to answer for. Anything
 * else that comes out of the fetch — a payload that would not map, a mapper that throws — nothing
 * has reported, so it still fails the load rather than vanishing here.
 */
export function recoverable(service: Promise<unknown>): Promise<unknown> {
    return service.catch((error: unknown) => {
        if (!isReported(error)) throw error;
    });
}

/**
 * Which of the calls lost the race, in the keys the request service reports a failure under. A
 * screen hands this four at once, and a 404 on the subscription and a 500 on the customer read
 * the same without them. The path is left to the `REQUEST_FAILED` the request service reported
 * for the same call, under the same session reference, rather than carried twice.
 */
function failedCall(error: unknown): Record<string, unknown> {
    if (!(error instanceof ApiError)) return {};

    return {
        statusCode: error.statusCode,
        ...(error.requestId ? { requestId: error.requestId } : {}),
    };
}

/**
 * `id` names what was being drawn, as it does on an entry that failed to load. The element's own
 * tag is in every context already, but it carries whatever prefix the host registered it under,
 * and two of these views back more than one element.
 */
export function useLoadInitialData(id: string, ...services: Promise<unknown | void>[]) {
    const isLoading = ref<boolean>(true);
    const logger = useLogger();

    onMounted(async () => {
        await Promise.all(services)
            .then(() => {
                isLoading.value = false;
            })
            .catch((error: unknown) => {
                isLoading.value = false;
                logger.error(
                    'INITIAL_DATA_LOAD_FAILED',
                    'Failed to load initial data',
                    { id, ...failedCall(error) },
                    error,
                );
            });
    });

    return { isLoading };
}
