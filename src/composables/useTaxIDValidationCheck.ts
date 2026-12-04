import { computed, watch, type Ref } from 'vue';
import type { TaxIdValidationResult, TaxIdValidationStatus } from '@solvimon/solvimon-types';
import { isEUCountry } from '@solvimon/solvimon-ui';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import { isVatNumberShown } from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import { useService } from '@/composables/useService';
import type { CustomerService } from '@/services/customer';

export type TaxIDValidationCheck = ReturnType<typeof useTaxIDValidationCheck>;

/**
 * The service is passed in because a checkout session makes its later customer forms after its
 * read, outside `setup()`, where `createCustomerService()` could not inject the config. Without
 * one there is no check: nothing is shown and nothing is held back.
 */
export function useTaxIDValidationCheck(
    form: Ref<CheckoutFormState>,
    checkTaxID?: CustomerService['checkTaxID'],
) {
    const check: CustomerService['checkTaxID'] = (payload) =>
        checkTaxID ? checkTaxID(payload) : Promise.resolve({ data: [] });

    const {
        data,
        error,
        execute,
        settle,
        isPending: isTaxIDCheckPending,
    } = useService({ service: check, isCollection: true });

    const taxIdValidationData = computed<TaxIdValidationResult | undefined>(() => data.value?.[0]);

    /** A check that could not be made reads as one VIES could not answer. */
    const taxIdCheckStatus = computed<TaxIdValidationStatus | undefined>(() => {
        if (error.value) return 'UNKNOWN';
        const status = taxIdValidationData.value?.valid;
        if (!status) return undefined;
        // Platforms that do not check tax ids answer NOT_VALIDATED, which the types do not hold
        // yet: it is no outcome to report.
        const answered: string = status;
        return answered === 'NOT_VALIDATED' ? undefined : status;
    });

    const taxId = computed(() => form.value.companyVatNumber?.trim() ?? '');
    const legalName = computed(() => form.value.companyLegalName ?? '');
    const countryCode = computed(() => form.value.country);

    // An outcome speaks for the details it was asked about only, including one still on its way.
    watch([taxId, legalName, countryCode], () => settle([]));

    const isSelectedCountryEU = computed(() => {
        return isEUCountry(countryCode.value ?? '');
    });

    // A number the form does not show is not checked: the customer could not correct it.
    const isTaxIDCheckEnabled = computed(
        () =>
            !!(taxId.value && legalName.value && countryCode.value && isVatNumberShown(form.value)),
    );

    const showViesCheckNotice = computed(() => {
        return isSelectedCountryEU.value && taxId.value;
    });

    async function runTaxIDCheck() {
        if (!isTaxIDCheckEnabled.value || !isSelectedCountryEU.value || !countryCode.value) {
            return;
        }

        try {
            await execute({
                type: 'ORGANIZATION',
                organization: {
                    legal_name: legalName.value,
                    tax_ids: [{ id: taxId.value, type: 'GENERIC_TAX_ID' }],
                    registered_address: {
                        country: countryCode.value,
                    },
                },
            });
        } catch {
            // Shown through `taxIdCheckStatus`.
        }
    }

    /**
     * The outcome for the details now in the form, asked for unless an answer about them is held
     * already. Blocking: a submit waits for it.
     *
     * UNKNOWN is not an answer but a check that did not happen, so it is asked again: VIES fails
     * for a moment at a time, and holding on to its failure would leave a customer who changes
     * nothing pressing Pay against a dead button for good.
     */
    async function settleTaxIDCheck(): Promise<TaxIdValidationStatus | undefined> {
        const held = taxIdCheckStatus.value;
        if (held !== 'VALID' && held !== 'NOT_VALID') await runTaxIDCheck();
        return taxIdCheckStatus.value;
    }

    return {
        runTaxIDCheck,
        settleTaxIDCheck,
        taxIdValidationData,
        taxIdCheckStatus,
        isTaxIDCheckPending,
        isTaxIDCheckEnabled,
        showViesCheckNotice,
        isSelectedCountryEU,
    };
}
