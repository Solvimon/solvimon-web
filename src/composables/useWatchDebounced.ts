import { onScopeDispose, toValue, watch, type MaybeRefOrGetter, type WatchSource } from 'vue';

export function useWatchDebounced<T>(
    source: WatchSource<T>,
    callback: (value: T) => void,
    options: {
        debounce: MaybeRefOrGetter<number>;
        deep?: boolean;
    },
): void {
    let timer: ReturnType<typeof setTimeout>;

    watch(
        source,
        (value) => {
            clearTimeout(timer);

            const delay = toValue(options.debounce);

            if (delay <= 0) {
                callback(value);
                return;
            }

            timer = setTimeout(() => callback(value), delay);
        },
        { deep: options.deep },
    );

    onScopeDispose(() => clearTimeout(timer));
}
