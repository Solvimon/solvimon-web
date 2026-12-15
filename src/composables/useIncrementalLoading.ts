import {
    ApiStatus,
    type ApiCollectionResponse,
    type ApiSuccessCollectionResponse,
} from '@solvimon/solvimon-types';
import { getPaginatedFullList } from '@solvimon/solvimon-ui';
import { computed, ref, shallowRef } from 'vue';
import { isReported, toError } from '@/utils/error';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';

/**
 * What a page has to carry to be usable: the rows this assigns to `items`. `links` is not asked
 * for — the type says it is always sent, the success path reads it as `links?.next` anyway, and a
 * page without it is still a page of rows. A `data` that is absent or not an array is not.
 */
function assertCollection<T>(
    response: ApiCollectionResponse<T>,
): asserts response is ApiSuccessCollectionResponse<T> {
    if ('data' in response && Array.isArray(response.data)) return;

    throw new Error(
        'message' in response && typeof response.message === 'string'
            ? response.message
            : 'The API answered a list with something that is not one',
    );
}

export function useIncrementalLoading<T>({
    initialData = [],
    service,
    reportsFailuresItself = false,
}: {
    initialData?: T[];
    service: (page: number) => Promise<ApiCollectionResponse<T>>;
    /**
     * For a caller that reports a failed load under a code of its own. Without it the host would
     * hear twice about one failure: once named for the list, once not.
     */
    reportsFailuresItself?: boolean;
}) {
    const logger = useLogger();

    const items = shallowRef<T[]>(initialData);
    const status = ref<ApiStatus>(ApiStatus.Initial);
    const error = ref<Error | null>(null);
    const page = ref<number>(1);
    const hasNextBatch = ref<boolean>(false);
    const isPending = computed<boolean>(() => status.value === ApiStatus.Loading);

    /** Only the latest request may write: a refresh supersedes whatever was in flight before it. */
    let latestRequest = 0;

    /**
     * The list keeps its own failure, so nothing above it ever sees one. That is right for a call
     * the request service has already reported — the host hears it once, from the layer that knows
     * the endpoint. It is not right for anything else that comes out of the fetch: a payload that
     * will not map, a mapper that throws. Those reach here unreported, and the list going quietly
     * empty is all a host would ever learn of them.
     */
    const reported = (raw: unknown) => {
        const failure = toError(raw);
        // Asked of what was thrown, not of what it was turned into: `toError` builds a fresh
        // error for a rejection that is not one, and the mark would not survive that.
        if (!reportsFailuresItself && !isReported(raw)) {
            logger.error('COLLECTION_LOAD_FAILED', 'Failed to load a list', {}, failure);
        }

        return failure;
    };

    const loadPage = async (pageNumber: number, { replace = false } = {}) => {
        // A refresh always runs; another page waits until nothing is in flight
        if (!replace && isPending.value) return;

        const request = ++latestRequest;

        try {
            // Reset the loading state
            error.value = null;
            status.value = ApiStatus.Loading;

            // Fetch the date
            const response = await service(pageNumber);

            if (request !== latestRequest) return;

            // A 200 that is not a collection is a failed load, not an empty one: taking it for
            // the latter leaves the customer told they have none of whatever this lists.
            // `fetchAll` has always thrown here; this is the same answer on the paged path.
            assertCollection(response);

            // Check if there is a next batch
            hasNextBatch.value = !!response.links?.next;

            items.value = replace ? response.data : [...items.value, ...response.data];
            status.value = ApiStatus.Done;
            page.value = pageNumber;
        } catch (err) {
            if (request !== latestRequest) return;

            error.value = reported(err);
            status.value = ApiStatus.Failed;
        }
    };

    const fetchAll = async () => {
        const request = ++latestRequest;

        error.value = null;
        status.value = ApiStatus.Loading;

        try {
            const response = await getPaginatedFullList(async (pageNum: number) => {
                const response = await service(pageNum);
                assertCollection(response);

                return response;
            });

            if (request !== latestRequest) return;

            items.value = response.data;
            hasNextBatch.value = false;
            status.value = ApiStatus.Done;
        } catch (err) {
            if (request !== latestRequest) return;

            error.value = reported(err);
            status.value = ApiStatus.Failed;
        }
    };

    const fetchMore = async () => {
        return await loadPage(page.value + 1);
    };

    const nonMutableItems = computed(() => [...items.value]);

    const fetchInitial = async () => {
        return await loadPage(1, { replace: true });
    };

    return {
        items: nonMutableItems,
        error,
        fetchInitial,
        fetchMore,
        fetchAll,
        isPending,
        hasNextBatch,
    };
}
