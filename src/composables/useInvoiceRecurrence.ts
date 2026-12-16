import type { Amount, Invoice } from '@solvimon/solvimon-types';
import { computed, type ComputedRef, type Ref } from 'vue';
import { splitInvoiceByRecurrence, type InvoiceRecurrenceSplit } from '@/utils/invoice';

/**
 * What an invoice preview says the subscription renews at, for every screen that has to show it.
 *
 * This is the only place a screen or a payment sheet should ask: the number is what the customer is
 * told — and asked to authorize — as the price of every period to come, so the rule that decides it
 * belongs in one place rather than beside each screen that prints it.
 *
 * `recurringAmount` is `undefined` where the split cannot account for part of the invoice, rather
 * than a number that would be wrong.
 */
export function useInvoiceRecurrence(invoice: Ref<Invoice | undefined>): {
    recurrence: ComputedRef<InvoiceRecurrenceSplit | undefined>;
    hasOneOffCharges: ComputedRef<boolean>;
    recurringAmount: ComputedRef<Amount | undefined>;
} {
    const recurrence = computed(() =>
        invoice.value ? splitInvoiceByRecurrence(invoice.value) : undefined,
    );

    const hasOneOffCharges = computed(() => recurrence.value?.hasOneOff ?? false);

    const recurringAmount = computed<Amount | undefined>(() => {
        const split = recurrence.value;
        if (!split) return undefined;
        if (!split.hasOneOff) return invoice.value?.invoice_amount_including_tax;
        return split.hasUnattributed ? undefined : split.recurring.includingTax;
    });

    return { recurrence, hasOneOffCharges, recurringAmount };
}
