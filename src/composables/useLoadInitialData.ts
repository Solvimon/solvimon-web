import { onMounted, ref } from 'vue';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import { isApiError } from '@/services/apiError';

/**
 * A fetch whose failure the screen renders itself, for a block the rest of the screen does without.
 * It still holds up the first paint, but it cannot fail the load: a host piping `onLog` into
 * monitoring would otherwise hear `INITIAL_DATA_LOAD_FAILED` for something the SDK handled.
 *
 * Only a failed call is the block's to answer for, and the request service has already reported
 * that one. Anything else that comes out of the fetch — a payload that would not map, a fault on
 * the way through — nothing has reported, so it still fails the load rather than vanishing here.
 */
export function recoverable(service: Promise<unknown>): Promise<unknown> {
    return service.catch((error: unknown) => {
        if (!isApiError(error)) throw error;
    });
}

export function useLoadInitialData(...services: Promise<unknown | void>[]) {
    const isLoading = ref<boolean>(true);
    const logger = useLogger();

    onMounted(async () => {
        await Promise.all(services)
            .then(() => {
                isLoading.value = false;
            })
            .catch((error) => {
                isLoading.value = false;
                logger.error('INITIAL_DATA_LOAD_FAILED', 'Failed to load initial data', {}, error);
            });
    });

    return { isLoading };
}
