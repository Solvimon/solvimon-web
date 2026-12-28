import { onScopeDispose, toValue, watch, type MaybeRefOrGetter, type WatchSource } from 'vue';

/**
 * The callback takes no old value: a burst collapses to its last change, so the pair Vue hands the
 * watcher is the last two of the burst, not the state before it. A caller that needs one keeps its
 * own snapshot, as `useCheckoutForm` does.
 */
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
