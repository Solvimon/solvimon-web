<script setup lang="ts">
import {
    Amount as AmountDisplay,
    InvoicePricingClauseChip,
    Typography,
    useIntl,
} from '@solvimon/solvimon-ui';
import type { InvoiceGroup } from '@solvimon/solvimon-types';
import { computed } from 'vue';
import OrderSummaryQuantity from './OrderSummaryQuantity.vue';
import {
    getCompactQuantity,
    getInvoiceGroupName,
    getInvoiceGroupQuantity,
} from './OrderSummary.lib';

/**
 * One charged product in the order summary: how many, what it is called, and what it comes to.
 *
 * Every list in the summary draws its rows through here — the per-customer sections, the
 * recurring/one-off split and the flat list alike — so a row reads the same whichever list it is in.
 *
 * Whether a discount shows as a chip is the list's to decide: only a discount sitting under the
 * product it is on is drawn that way, which is something no single row can see.
 */
const props = defineProps<{
    group: InvoiceGroup;
    /** The width every count in this list takes, so the names after them line up. */
    quantityWidth?: string;
    showDiscountChip?: boolean;
}>();

const { formatNumber } = useIntl();

const quantity = computed(() => {
    const value = getInvoiceGroupQuantity(props.group);
    return value === undefined ? undefined : getCompactQuantity(value, formatNumber);
});

const discountBand = computed(
    () => props.group.lines?.find(({ type }) => type === 'DISCOUNT')?.details?.band,
);
</script>

<template>
    <div class="flex flex-row items-center gap-2 py-1.5">
        <div class="flex grow flex-row items-center gap-2">
            <OrderSummaryQuantity
                v-if="quantityWidth"
                :quantity="quantity"
                :width="quantityWidth"
            />
            <Typography v-if="!showDiscountChip" tag="span" variant="body-xs" weight="semibold">{{
                getInvoiceGroupName(group)
            }}</Typography>
            <InvoicePricingClauseChip
                v-else
                class="sv-order-summary__discount"
                clause-type="DISCOUNT"
                :price-details-band="discountBand"
            />
        </div>
        <Typography
            tag="span"
            variant="body-xs"
            weight="medium"
            color="subtle"
            class="tabular-nums"
        >
            <AmountDisplay :value="group.amount_excluding_tax" />
        </Typography>
    </div>
</template>
