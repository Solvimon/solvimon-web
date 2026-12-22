import { ApiStatus } from '@solvimon/solvimon-types';
import { computed, ref, shallowRef } from 'vue';
import type { ComputedRef, Ref } from 'vue';
import { toError } from '@/utils/error';
import { updateRefIfChanged } from '@/utils/ref';

type CollectionResponse<TData> = {
    data: TData;
};

type ServiceResponseData<TResponse> =
    TResponse extends CollectionResponse<infer TData> ? TData : TResponse;

type Service<TArgs extends unknown[], TResponse> = (...args: TArgs) => Promise<TResponse>;

type UseServiceState<TData, TArgs extends unknown[], TFetchResult = TData> = {
    data: Ref<TData>;
    /**
     * Rejects on a failed call, where the lists keep their failure to themselves. A caller that
     * fires it and does not await it has to catch, or the rejection lands on the host's page.
     */
    execute: (...args: TArgs) => Promise<TFetchResult>;
    apiStatus: Ref<ApiStatus>;
    isPending: ComputedRef<boolean>;
    error: Ref<Error | null>;
    settle: (value: TFetchResult) => void;
};

function mapServiceResponse<TResponse>(
    response: TResponse,
    isCollection: boolean,
): ServiceResponseData<TResponse>;
function mapServiceResponse(response: unknown, isCollection: boolean): unknown {
    // Read rather than checked: a collection service reaches the API through the request service,
    // which rejects a body that is not a page of rows before it ever gets here.
    return isCollection && typeof response === 'object' && response !== null && 'data' in response
        ? response.data
        : response;
}

export function useService<TArgs extends unknown[], TData>({
    initialValue,
    service,
    isCollection,
}: {
    initialValue: TData;
    service: Service<TArgs, CollectionResponse<TData>>;
    isCollection: true;
}): UseServiceState<TData, TArgs>;
export function useService<TArgs extends unknown[], TData>({
    initialValue,
    service,
    isCollection,
}: {
    initialValue?: undefined;
    service: Service<TArgs, CollectionResponse<TData>>;
    isCollection: true;
}): UseServiceState<TData | undefined, TArgs, TData>;
export function useService<TArgs extends unknown[], TData>({
    initialValue,
    service,
    isCollection,
}: {
    initialValue: TData;
    service: Service<TArgs, TData>;
    isCollection?: false;
}): UseServiceState<TData, TArgs>;
export function useService<TArgs extends unknown[], TData>({
    initialValue,
    service,
    isCollection,
}: {
    initialValue?: undefined;
    service: Service<TArgs, TData>;
    isCollection?: false;
}): UseServiceState<TData | undefined, TArgs, TData>;
export function useService<TArgs extends unknown[], TResponse>({
    initialValue,
    service,
    isCollection = false,
}: {
    initialValue?: ServiceResponseData<TResponse>;
    service: Service<TArgs, TResponse>;
    isCollection?: boolean;
}) {
    const data: Ref<ServiceResponseData<TResponse> | undefined> = shallowRef(initialValue);
    const apiStatus = ref<ApiStatus>(ApiStatus.Initial);
    const error = ref<Error | null>(null);
    const isPending = computed(() => apiStatus.value === ApiStatus.Loading);

    // Only the request asked last may write state: an earlier one can answer after it.
    let latestRequest = 0;

    const execute = async (...args: TArgs): Promise<ServiceResponseData<TResponse>> => {
        const request = ++latestRequest;
        try {
            apiStatus.value = ApiStatus.Loading;
            error.value = null;
            const response = await service(...args);
            const mapped = mapServiceResponse(response, isCollection);
            if (request === latestRequest) {
                updateRefIfChanged(data, mapped);
                apiStatus.value = ApiStatus.Done;
            }
            return mapped;
        } catch (err) {
            const failure = toError(err);
            if (request === latestRequest) {
                error.value = failure;
                apiStatus.value = ApiStatus.Failed;
            }
            // Handed to the caller too: a request a later one took over leaves `error` alone.
            return Promise.reject(failure);
        }
    };

    /** Shows a value the caller already has, as the answer to a request that supersedes all others. */
    const settle = (value: ServiceResponseData<TResponse>) => {
        latestRequest++;
        updateRefIfChanged(data, value);
        error.value = null;
        apiStatus.value = ApiStatus.Done;
    };

    return { data, execute, settle, apiStatus, isPending, error };
}
