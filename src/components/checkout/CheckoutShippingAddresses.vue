<script setup lang="ts">
import { computed } from 'vue';
import {
    Button,
    ErrorNotification,
    RadioGroupExtended,
    Section,
    Typography,
    getAddressLines,
    getCountryNameByCode,
    useIntl,
} from '@solvimon/solvimon-ui';
import type {
    CheckoutShippingAddress,
    CheckoutShippingAddresses,
} from '@/public/screens/Checkout/Checkout.source.types';
import ShippingAddressFields from '@/components/customer/ShippingAddressForm/ShippingAddressFields.vue';
import ShippingAddressCard from '@/components/customer/ShippingAddresses/ShippingAddressCard.vue';
import { toAddress } from '@/utils/shippingAddress';

const props = defineProps<{ shippingAddresses: CheckoutShippingAddresses; readOnly?: boolean }>();

const { $t } = useIntl();

const stored = computed(() =>
    props.shippingAddresses.addresses.value.flatMap((address) =>
        address.stored ? [address.stored] : [],
    ),
);

const linesOf = (address: NonNullable<CheckoutShippingAddress['stored']>) => [
    ...getAddressLines(toAddress(address.address)),
    ...(address.address.country ? [getCountryNameByCode(address.address.country)] : []),
];

const recipientNameOf = ({ recipient }: NonNullable<CheckoutShippingAddress['stored']>) => {
    if (recipient?.organization) {
        return [recipient.organization.company_name, recipient.organization.attention_name]
            .filter(Boolean)
            .join(', ');
    }
    const name = recipient?.individual?.name;
    return [name?.first_name, name?.last_name].filter(Boolean).join(' ');
};

/** The addresses a subscription can be shipped to: the ones the session already holds. */
const options = computed(() =>
    stored.value.map((address) => {
        const lines = linesOf(address);
        return {
            value: address.reference,
            label: recipientNameOf(address) || lines[0] || address.reference,
            description: lines.join(', '),
        };
    }),
);

const isEditable = computed(() => props.shippingAddresses.isEditable.value && !props.readOnly);
</script>

<template>
    <div class="sv-checkout__shipping-addresses grid grid-cols-1 gap-2">
        <Typography variant="heading-3" tag="h2" class="sv-checkout__shipping-addresses-title">{{
            $t({
                defaultMessage: 'Shipping information',
                id: 'checkout.shipping_information_block.title',
                description: 'The title of the shipping information block in the checkout form',
            })
        }}</Typography>

        <ErrorNotification
            v-if="shippingAddresses.isMissing.value"
            class="sv-checkout__shipping-addresses-missing sv-error"
            :title="
                $t({
                    defaultMessage: 'A shipping address is needed to complete this order.',
                    id: 'checkout.shipping_addresses.missing',
                    description:
                        'Shown above the shipping addresses when the order still needs one',
                })
            "
        />

        <Section
            v-for="address in shippingAddresses.addresses.value"
            :key="address.key"
            class="sv-checkout__shipping-address"
        >
            <div class="grid grid-cols-1 gap-2">
                <div class="flex items-start justify-between gap-2">
                    <Typography
                        variant="body-sm"
                        weight="semibold"
                        tag="span"
                        class="sv-checkout__shipping-address-title"
                        >{{
                            $t({
                                defaultMessage: 'Shipping address',
                                id: 'checkout.shipping_addresses.address.title',
                                description: 'The heading above one shipping address of the order',
                            })
                        }}</Typography
                    >
                    <Button
                        v-if="isEditable && address.canRemove"
                        class="sv-action sv-action--subtle sv-checkout__shipping-address-remove"
                        intent="subtle"
                        size="sm"
                        type="button"
                        @click="shippingAddresses.remove(address.key)"
                        >{{
                            $t({
                                defaultMessage: 'Remove',
                                id: 'checkout.shipping_addresses.remove_button.label',
                                description:
                                    'Label of the button that takes a shipping address off the order',
                            })
                        }}</Button
                    >
                </div>

                <ShippingAddressFields
                    v-if="isEditable && address.fields"
                    :fields="address.fields"
                />
                <ShippingAddressCard v-else-if="address.stored" :address="address.stored" />
            </div>
        </Section>

        <Button
            v-if="isEditable && shippingAddresses.canAdd.value"
            class="sv-action sv-action--secondary sv-action--full-width sv-checkout__shipping-address-add w-full"
            intent="secondary"
            icon-prefix="add"
            type="button"
            size="lg"
            @click="shippingAddresses.add()"
        >
            {{
                $t({
                    defaultMessage: 'Add shipping address',
                    id: 'checkout.shipping_addresses.add_button.label',
                    description: 'Label of the button that adds a shipping address to the order',
                })
            }}
        </Button>

        <RadioGroupExtended
            v-for="choice in shippingAddresses.choices.value"
            :key="choice.key"
            class="sv-checkout__shipping-address-choice"
            :model-value="choice.reference.value"
            :options="options"
            direction="column"
            :disabled="readOnly"
            :label="
                choice.title ??
                $t({
                    defaultMessage: 'Ship to',
                    id: 'checkout.shipping_addresses.choice.label',
                    description:
                        'Label above the shipping addresses one subscription can be shipped to',
                })
            "
            :error="
                choice.isMissing.value
                    ? $t({
                          defaultMessage: 'Choose where this is shipped to.',
                          id: 'checkout.shipping_addresses.choice.missing',
                          description:
                              'Error shown under the shipping address choice while none is chosen',
                      })
                    : undefined
            "
            @update:model-value="
                (value) => {
                    if (typeof value === 'string') choice.reference.value = value;
                }
            "
        />
    </div>
</template>
