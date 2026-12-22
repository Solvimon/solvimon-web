import type { Invoice } from '@solvimon/solvimon-types';
import { ref, type Ref } from 'vue';
import { useLogger } from '@/components/providers';
import { createLatestGuard } from '@/utils/async';

/**
 * An invoice preview where only the newest request may write the result, so a slow one cannot
 * overwrite a later choice.
 *
 * Every preview a screen reprices on asks the same of its state — pending while out, the failure
 * kept for the screen to show, the answer dropped once a newer request has been made — so the
 * caller is left with only the call itself to describe.
 */
export function useLatestInvoicePreview<TArgs>({
    preview,
    request,
    clearWhileLoading = false,
}: {
    /** Which preview this is, for the log context of a failure. */
    preview: string;
    request: (args: TArgs) => Promise<Invoice | undefined>;
    /**
     * Drops the previous answer as the next request goes out, for a screen where the old price
     * would otherwise stand in for the new one while it loads.
     */
    clearWhileLoading?: boolean;
}): {
    invoice: Ref<Invoice | undefined>;
    isPending: Ref<boolean>;
    error: Ref<unknown>;
    load: (args: TArgs) => Promise<void>;
    /** Drops the preview, and any request still out, once there is nothing to price. */
    reset: () => void;
} {
    const logger = useLogger();

    const invoice = ref<Invoice>();
    const isPending = ref(false);
    const error = ref<unknown>();

    const latestGuard = createLatestGuard();

    const reset = () => {
        latestGuard();
        invoice.value = undefined;
        error.value = undefined;
        isPending.value = false;
    };

    const load = async (args: TArgs) => {
        const isLatest = latestGuard();

        if (clearWhileLoading) invoice.value = undefined;
        isPending.value = true;
        error.value = undefined;

        try {
            const response = await request(args);

            if (!isLatest()) return;

            invoice.value = response;
        } catch (previewError) {
            if (!isLatest()) return;

            logger.error(
                'INVOICE_PREVIEW_FAILED',
                'Failed to load the invoice preview',
                { preview },
                previewError,
            );
            error.value = previewError;
            invoice.value = undefined;
        } finally {
            if (isLatest()) {
                isPending.value = false;
            }
        }
    };

    return { invoice, isPending, error, load, reset };
}
