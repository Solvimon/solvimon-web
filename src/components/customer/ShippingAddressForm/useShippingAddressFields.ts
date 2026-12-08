import { computed, ref } from 'vue';
import { useValidation } from '@solvimon/solvimon-ui';
import { requiredIf } from '@vuelidate/validators';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import {
    getInitialState,
    getRequiredAddressFields,
} from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import {
    addressRules,
    shippingRecipientRules,
} from '@/components/customer/CheckoutForm/addressRules';
import { useAddressFormats } from '@/components/customer/CheckoutForm/useAddressFormats';

/**
 * One shipping address being filled in: what it holds, the format of its country and the rules it
 * is checked against. The checkout form's state is reused, since its address fields are.
 */
export function useShippingAddressFields(initialState: Partial<CheckoutFormState> = {}) {
    const form = ref<CheckoutFormState>(
        getInitialState({ ...initialState, billingAddressSameAsShipping: true }),
    );

    const { formatOf } = useAddressFormats({
        isNeeded: () => true,
        countries: [() => form.value.shippingCountry],
    });

    const format = computed(() => formatOf(form.value.shippingCountry));

    const isOrganizationRecipient = computed(() => form.value.type === 'ORGANIZATION');

    const requiredFields = computed<(keyof CheckoutFormState)[]>(() => [
        ...getRequiredAddressFields('SHIPPING', form.value.shippingCountry, format.value),
        'shippingCountry',
        'shippingPhoneNumber',
        ...(isOrganizationRecipient.value ? [] : (['shippingLastName'] as const)),
    ]);

    const isFieldRequired = (field: keyof CheckoutFormState) =>
        requiredFields.value.includes(field);

    const validation = useValidation(
        computed(() => ({
            ...addressRules('SHIPPING', () => format.value, isFieldRequired),
            ...shippingRecipientRules(isFieldRequired),
            companyLegalName: { required: requiredIf(() => isOrganizationRecipient.value) },
        })),
        form,
    );

    return { form, format, isOrganizationRecipient, isFieldRequired, validation };
}

export type ShippingAddressFields = ReturnType<typeof useShippingAddressFields>;
