import { onMounted, ref } from 'vue';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';

/**
 * A fetch whose failure the screen renders itself, for a block the rest of the screen does without.
 * It still holds up the first paint, but it cannot fail the load: a host piping `onLog` into
 * monitoring would otherwise hear `INITIAL_DATA_LOAD_FAILED` for something the SDK handled. The
 * call itself has already been reported by the request service.
 */
export function recoverable(service: Promise<unknown>): Promise<unknown> {
    return service.catch(() => undefined);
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
