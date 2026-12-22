<script setup lang="ts">
import { Button, ErrorNotification, Input, Typography, useIntl } from '@solvimon/solvimon-ui';
import { computed, reactive, ref, watch } from 'vue';
import type {
    BillingInformationFormEmits,
    BillingInformationFormProps,
} from './BillingInformationForm.types';
import {
    getBillingInformationFormApiErrors,
    getCustomerField,
    hasBillingAddress,
    type BillingInformationFormField,
} from './BillingInformationForm.lib';
import { useBillingInformationForm } from './useBillingInformationForm';
import CheckoutAddressFields from '@/components/customer/CheckoutForm/CheckoutAddressFields.vue';
import { isVatNumberShown } from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import CompanyDetailsFields from '@/components/customer/CompanyDetailsFields.vue';
import CompanyPurchaseToggle from '@/components/customer/CompanyPurchaseToggle.vue';
import { useCustomerFormLabels } from '@/components/customer/useCustomerFormLabels';
import { useTaxIDValidationCheck } from '@/composables/useTaxIDValidationCheck';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import { createCustomerService } from '@/services/customer';
import { asOptionalText, formControlModel } from '@/utils/formControl';
import { usePortalScopes } from '@/composables/usePortalScopes';

const props = defineProps<BillingInformationFormProps>();
const emit = defineEmits<BillingInformationFormEmits>();

const { $t } = useIntl();
const labels = useCustomerFormLabels();
const grantedFields = usePortalScopes().getGrantedFields('customer.edit');
const { validation, form, updateInitialState, submit, hasChanges, isRequired } =
    useBillingInformationForm({
        grantedFields,
        onSubmit: ({ customerId, payload }) => props.updateCustomer({ customerId, payload }),
    });

// Not the platform's setting: this form offers the check and holds nothing back on its outcome.
const taxIdCheck = useTaxIDValidationCheck(
    form,
    createCustomerService().checkTaxID,
    true,
    'VALIDATE',
);

const fields = reactive({
    email: formControlModel(form, 'email', asOptionalText),
    firstName: formControlModel(form, 'firstName', asOptionalText),
    lastName: formControlModel(form, 'lastName', asOptionalText),
});

type ValidatedField =
    | 'email'
    | 'country'
    | 'addressLine1'
    | 'postalCode'
    | 'city'
    | 'state'
    | 'companyLegalName'
    | 'companyVatNumber';

const isCompanyPurchase = computed<boolean>(() => form.value.type === 'ORGANIZATION');

const isGranted = (field: string): boolean => !grantedFields || grantedFields.has(field);

/**
 * A customer without a billing address yet says whether it is for a person or a company. Once
 * there is one, the type stays as it is.
 */
const canChooseType = computed(() => !hasBillingAddress(props.customer) && isGranted('type'));

const areGranted = (fields: readonly BillingInformationFormField[]): boolean =>
    fields.every((field) => isGranted(getCustomerField(field, form.value.type)));

/** A control the portal_url's scope does not let the customer change is shown, but disabled. */
const isLocked = computed(() => ({
    email: !areGranted(['email']),
    company: !areGranted(['companyLegalName', 'companyVatNumber']),
    name: !areGranted(['firstName', 'lastName']),
    address: !areGranted([
        'addressLine1',
        'addressLine2',
        'postalCode',
        'city',
        'state',
        'country',
    ]),
}));

const companyPurchaseModel = computed({
    get: () => isCompanyPurchase.value,
    set: (isCompany: boolean) => {
        form.value.type = isCompany ? 'ORGANIZATION' : 'INDIVIDUAL';
    },
});

const apiErrors = computed(() =>
    getBillingInformationFormApiErrors(props.apiError, [
        'email',
        'country',
        'addressLine1',
        'postalCode',
        'city',
        'state',
        ...(isCompanyPurchase.value ? (['companyLegalName'] as const) : []),
        // Without the field, as in the US, an error about it is shown as a generic one.
        ...(isVatNumberShown(form.value) ? (['companyVatNumber'] as const) : []),
        ...(isCompanyPurchase.value ? [] : (['firstName', 'lastName'] as const)),
    ]),
);

// The client-side error first: the API one describes a value that has since been edited.
const getError = (field: ValidatedField) =>
    validation.value[field].$errors.length
        ? validation.value[field].$errors
        : apiErrors.value.fields[field];

const getOptionalSuffix = (field: keyof CheckoutFormState): string =>
    isRequired(field)
        ? ''
        : ' ' +
          $t({
              defaultMessage: '(optional)',
              id: 'checkout.optional_suffix.label',
              description: 'The suffix for optional fields in the checkout form',
          });

const isSubmitting = ref(false);
const { dispatch, componentName } = useHostEvent();

/** Whether the changes were stored. */
const handleSubmit = async (): Promise<boolean> => {
    if (isSubmitting.value || !props.customer?.id) return false;

    const customerId = props.customer.id;
    // Told once the API has confirmed it, so a host reloading on this reads what was stored.
    const told = (changed: boolean) => {
        dispatch('solvimon-billing-information-saved', { componentName, customerId, changed });
        emit('saved');
    };

    // Nothing to store, which a host saving from its own button can still ask for.
    if (!hasChanges.value) {
        told(false);
        return true;
    }

    isSubmitting.value = true;

    try {
        if (!(await validation.value.$validate())) return false;

        updateInitialState(await submit(customerId));
        validation.value.$reset();
        told(true);
        return true;
    } catch {
        // Shown through `apiError`.
        return false;
    } finally {
        isSubmitting.value = false;
    }
};

defineExpose({ submit: handleSubmit, isSubmitting, hasChanges });

watch(
    () => props.customer,
    (customer) => {
        if (customer && !hasChanges.value) {
            updateInitialState(customer);
        }
    },
    { immediate: true },
);
</script>

<template>
    <form @submit.prevent="handleSubmit">
        <Typography v-if="!hideContactHeading" variant="heading-3" tag="h2">{{
            labels.contactInformationTitle
        }}</Typography>

        <div class="grid grid-cols-1 gap-2">
            <Input
                v-model="fields.email"
                :disabled="isLocked.email"
                required
                type="email"
                name="email"
                autocomplete="email"
                :label="labels.emailLabel"
                :placeholder="labels.emailPlaceholder"
                :error="getError('email')"
            />

            <CompanyPurchaseToggle
                v-if="canChooseType"
                v-model="companyPurchaseModel"
                no-spacing
                class="sv-billing-form__company-toggle !flex"
            />

            <fieldset v-if="isCompanyPurchase" :disabled="isLocked.company">
                <CompanyDetailsFields
                    v-model="form"
                    :tax-id-check="taxIdCheck"
                    :errors="{
                        companyLegalName: getError('companyLegalName'),
                        companyVatNumber: getError('companyVatNumber'),
                    }"
                    :is-vat-number-invalid="validation.companyVatNumber.$invalid"
                />
            </fieldset>
        </div>

        <Typography variant="heading-3" tag="h2" class="mt-6">{{
            $t({
                defaultMessage: 'Billing details',
                id: 'checkout.billing_information_block.title',
                description: 'The title of the billing information block in the checkout form',
            })
        }}</Typography>

        <div class="flex flex-col gap-2">
            <fieldset
                v-if="!isCompanyPurchase"
                class="grid grid-cols-2 gap-2"
                :disabled="isLocked.name"
            >
                <Input
                    v-model="fields.firstName"
                    name="first_name"
                    autocomplete="billing given-name"
                    :label="
                        $t({
                            defaultMessage: 'First name',
                            id: 'checkout.first_name.label',
                            description: 'The first name of the customer in the checkout form',
                        })
                    "
                    :placeholder="
                        $t({
                            defaultMessage: 'First name',
                            id: 'checkout.first_name.placeholder',
                            description: 'The first name of the customer in the checkout form',
                        })
                    "
                    :error="apiErrors.fields.firstName"
                />
                <Input
                    v-model="fields.lastName"
                    name="last_name"
                    autocomplete="billing family-name"
                    :label="
                        $t({
                            defaultMessage: 'Last name',
                            id: 'checkout.last_name.label',
                            description: 'The last name of the customer in the checkout form',
                        })
                    "
                    :placeholder="
                        $t({
                            defaultMessage: 'Last name',
                            id: 'checkout.last_name.placeholder',
                            description: 'The last name of the customer in the checkout form',
                        })
                    "
                    :error="apiErrors.fields.lastName"
                />
            </fieldset>

            <fieldset :disabled="isLocked.address">
                <CheckoutAddressFields
                    v-model="form"
                    variant="BILLING"
                    with-country
                    :country-label="labels.countryLabel"
                    :get-optional-suffix="getOptionalSuffix"
                    :errors="{
                        addressLine1: getError('addressLine1'),
                        postalCode: getError('postalCode'),
                        city: getError('city'),
                        state: getError('state'),
                        country: getError('country'),
                    }"
                />
            </fieldset>
        </div>

        <ErrorNotification v-if="apiErrors.generic" class="mt-4" :title="apiErrors.generic" />

        <Button
            v-if="!hideSubmitButton"
            type="submit"
            intent="primary"
            :disabled="!hasChanges"
            :loading="isLoading || isSubmitting"
            class="mt-4"
            >{{
                $t({
                    defaultMessage: 'Save changes',
                    id: 'billing_information_form.submit_button.label',
                    description: 'The label for the submit button of the billing information form',
                })
            }}</Button
        >
    </form>
</template>
