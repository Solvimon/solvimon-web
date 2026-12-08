<script setup lang="ts">
import { useIntl } from '@solvimon/solvimon-ui';
import type { ShippingAddressFields } from './useShippingAddressFields';
import CheckoutAddressFields from '@/components/customer/CheckoutForm/CheckoutAddressFields.vue';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import HiddenLabelInput from '@/components/customer/HiddenLabelInput.vue';
import { asOptionalText, formControlModel } from '@/utils/formControl';

const props = defineProps<{ fields: ShippingAddressFields; disabled?: boolean }>();

const { $t } = useIntl();

const { form, format, isOrganizationRecipient, isFieldRequired, validation } = props.fields;

/** An organization is shipped to under its name, which the customer may not have on file. */
const companyName = formControlModel(form, 'companyLegalName', asOptionalText);

const getOptionalSuffix = (field: keyof CheckoutFormState): string =>
    isFieldRequired(field)
        ? ''
        : ' ' +
          $t({
              defaultMessage: '(optional)',
              id: 'checkout.optional_suffix.label',
              description: 'The suffix for optional fields in the checkout form',
          });
</script>

<template>
    <fieldset class="sv-shipping-address-form__fields grid grid-cols-1 gap-2" :disabled="disabled">
        <HiddenLabelInput
            v-if="isOrganizationRecipient"
            v-model="companyName"
            name="shipping_company_name"
            class="sv-shipping-address-form__company-name"
            autocomplete="shipping organization"
            :label="
                $t({
                    defaultMessage: 'Company name',
                    id: 'shipping_address_form.company_name.label',
                    description: 'Label of the name of the company a shipping address is for',
                })
            "
            :placeholder="
                $t({
                    defaultMessage: 'Company name',
                    id: 'shipping_address_form.company_name.placeholder',
                    description: 'Placeholder of the name of the company a shipping address is for',
                })
            "
            :error="validation.companyLegalName.$errors"
        />
        <CheckoutAddressFields
            v-model="form"
            variant="SHIPPING"
            with-country
            country-before-address
            :country-label="
                $t({
                    defaultMessage: 'Country',
                    id: 'shipping_address_form.country.label',
                    description: 'Label of the country of a shipping address',
                })
            "
            :get-optional-suffix="getOptionalSuffix"
            :format="format"
            :errors="{
                addressLine1: validation.shippingAddressLine1.$errors,
                postalCode: validation.shippingPostalCode.$errors,
                city: validation.shippingCity.$errors,
                state: validation.shippingState.$errors,
                country: validation.shippingCountry.$errors,
                phoneNumber: validation.shippingPhoneNumber.$errors,
                lastName: validation.shippingLastName.$errors,
            }"
        />
    </fieldset>
</template>
