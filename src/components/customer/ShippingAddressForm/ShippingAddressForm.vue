<script setup lang="ts">
import { getCustomerCountry, isIndividual, isOrganization } from '@solvimon/solvimon-ui';
import type { ShippingAddressFormProps } from './ShippingAddressForm.types';
import ShippingAddressFields from './ShippingAddressFields.vue';
import { useShippingAddressFields } from './useShippingAddressFields';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import { toShippingAddressDetails } from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import { randomUuid } from '@/utils/randomUuid';
import { toAddress } from '@/utils/shippingAddress';
import type { CreateShippingAddressPayload, ShippingAddress } from '@/types/shippingAddress';
import { isCountryCode } from '@/utils/countryCode';

const props = defineProps<ShippingAddressFormProps>();

/**
 * The checkout form's state, since its address fields are reused as they are. Only the shipping
 * part is filled in by the customer; the rest describes them for the recipient.
 */
const customer = props.customer;

/** Where the customer is, which is where most of them ship to. */
const customerCountry = ((country) => (country && isCountryCode(country) ? country : undefined))(
    getCustomerCountry(customer),
);

const fromCustomer = (): Partial<CheckoutFormState> => ({
    type: customer.type,
    email: customer.email,
    country: customerCountry,
    shippingCountry: customerCountry,
    // An organization is shipped to under its legal name; a person under their own.
    ...(isOrganization(customer) && { companyLegalName: customer.organization?.legal_name }),
    ...(isIndividual(customer) && {
        shippingFirstName: customer.individual?.name?.first_name,
        shippingLastName: customer.individual?.name?.last_name,
    }),
});

const fromAddress = ({
    recipient = {},
    ...stored
}: ShippingAddress): Partial<CheckoutFormState> => {
    const address = toAddress(stored.address);
    const country = isCountryCode(address.country) ? address.country : customerCountry;

    return {
        type: recipient.type ?? customer.type,
        email: recipient.email || customer.email,
        country,
        shippingCountry: country,
        companyLegalName: recipient.organization?.company_name,
        shippingAttentionName: recipient.organization?.attention_name ?? undefined,
        shippingFirstName: recipient.individual?.name?.first_name,
        shippingLastName: recipient.individual?.name?.last_name,
        shippingAddressLine1: address.line1,
        shippingAddressLine2: address.line2,
        shippingPostalCode: address.postal_code,
        shippingCity: address.city,
        shippingState: address.state,
        shippingPhoneNumber: recipient.phone_number || undefined,
    };
};

const fields = useShippingAddressFields(
    props.address ? fromAddress(props.address) : fromCustomer(),
);

defineExpose({
    /**
     * Checks the form and hands back the address to store, or nothing while something is missing —
     * the fields say what. Every address gets a fresh reference, since the API keeps it unique per
     * customer, and an edit is stored as a new address next to the one it replaces.
     */
    submit: async (): Promise<CreateShippingAddressPayload | undefined> => {
        if (!(await fields.validation.value.$validate())) {
            return undefined;
        }

        return {
            ...toShippingAddressDetails(fields.form.value, randomUuid(), fields.format.value),
            customer_id: props.customer.id,
        };
    },
});
</script>

<template>
    <ShippingAddressFields :fields="fields" :disabled="disabled" />
</template>
