import { computed, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';
import type { TaxIdValidationResult, TaxIdValidationStatus } from '@solvimon/solvimon-types';
import { isEUCountry } from '@solvimon/solvimon-ui';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import { isVatNumberShown } from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import { useService } from '@/composables/useService';
import type { CustomerService } from '@/services/customer';

export type TaxIDValidationCheck = ReturnType<typeof useTaxIDValidationCheck>;

/** How a level has its customers' tax ids checked, as the platform configures it. */
export type TaxIdValidationSetting = 'OFF' | 'VALIDATE' | 'REQUIRE_VALID';

/**
 * The setting of the subscription a checkout sells, which the types do not carry yet. Nothing is
 * read for the levels above it: unset means inherit from the billing entity and then the platform,
 * and the portal read exposes neither, so the check is left off, as the platform level defaults to.
 */
export function readTaxIdValidation(
    subscription: object | undefined,
): TaxIdValidationSetting | undefined {
    // Read narrowly: the types carry no `tax_settings` on a subscription yet.
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    const { tax_settings: taxSettings } = (subscription ?? {}) as {
        tax_settings?: { tax_id_validation?: string | null } | null;
    };
    const setting = taxSettings?.tax_id_validation;
    return setting === 'VALIDATE' || setting === 'REQUIRE_VALID' ? setting : undefined;
}

/**
 * The service is passed in because a checkout session makes its later customer forms after its
 * read, outside `setup()`, where `createCustomerService()` could not inject the config. Without
 * one there is no check: nothing is shown and nothing is held back.
 */
export function useTaxIDValidationCheck(
    form: Ref<CheckoutFormState>,
    checkTaxID?: CustomerService['checkTaxID'],
    /** Whether the customer can edit the VAT number; a getter, as a session's display arrives late. */
    isVatNumberEditable: MaybeRefOrGetter<boolean> = true,
    /**
     * What the platform asks of this form's tax ids; a getter, as a subscription arrives late.
     * Nothing said is nothing checked, which is what a platform that has set none asks for.
     */
    taxIdValidation?: MaybeRefOrGetter<TaxIdValidationSetting | undefined>,
) {
    const asked = computed<TaxIdValidationSetting>(() => toValue(taxIdValidation) ?? 'OFF');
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

    /**
     * Whether the form is asking this customer for a VAT number at all. A number they cannot see,
     * or cannot edit, is none of their doing: an outcome about it is neither shown nor held
     * against them, or a company purchase turned back into a personal one would leave a rejected
     * number holding up a payment with nothing on screen to fix.
     */
    const isVatNumberAsked = computed(
        () => isVatNumberShown(form.value) && toValue(isVatNumberEditable),
    );

    /** A check that could not be made reads as one VIES could not answer. */
    const taxIdCheckStatus = computed<TaxIdValidationStatus | undefined>(() => {
        if (!isVatNumberAsked.value) return undefined;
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

    /** Counts the details the check has been asked about, so a dropped answer is known as one. */
    let generation = 0;

    // An outcome speaks for the details it was asked about only, including one still on its way.
    watch([taxId, legalName, countryCode], () => {
        generation += 1;
        settle([]);
    });

    const isSelectedCountryEU = computed(() => {
        return isEUCountry(countryCode.value ?? '');
    });

    /** Nothing is sent anywhere for a platform that does not have its tax ids checked. */
    const isValidationOn = computed(() => asked.value !== 'OFF');

    // A number the form does not show is not checked: the customer could not correct it.
    // Without a service there is no check to enable, and nothing may be held back for one.
    const isTaxIDCheckEnabled = computed(
        () =>
            !!(
                taxId.value &&
                legalName.value &&
                countryCode.value &&
                isVatNumberAsked.value &&
                isValidationOn.value &&
                checkTaxID
            ),
    );

    const showViesCheckNotice = computed(() => {
        return isValidationOn.value && isSelectedCountryEU.value && taxId.value;
    });

    /**
     * Whether an outcome holds the payment back. Only a platform that requires a valid tax id has
     * one: it takes a number the check answered for, so a rejected number and a check that could
     * not be answered both hold it back. Where tax ids are merely checked, the outcome is shown
     * under the field and the payment goes out on it.
     */
    const isBlockingOutcome = (status: TaxIdValidationStatus | undefined) =>
        asked.value === 'REQUIRE_VALID' && !!status && status !== 'VALID';

    /** The outcome holding the payment back, as the pay button says it. */
    const blockingTaxIdStatus = computed<TaxIdValidationStatus | undefined>(() =>
        isBlockingOutcome(taxIdCheckStatus.value) ? taxIdCheckStatus.value : undefined,
    );

    /** Whether the answer was still about the details in the form when it arrived. */
    async function runTaxIDCheck(): Promise<boolean> {
        if (!isTaxIDCheckEnabled.value || !isSelectedCountryEU.value || !countryCode.value) {
            return true;
        }

        const asked = generation;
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
        return asked === generation;
    }

    /**
     * The outcome for the details now in the form, asked for unless an answer about them is held
     * already. Blocking: a submit waits for it. Whether it holds the payment back is
     * `isBlockingOutcome`: a platform that only checks tax ids shows the outcome and sells on.
     *
     * UNKNOWN is not an answer but a check that did not happen, so it is asked again: VIES fails
     * for a moment at a time, and holding on to its failure would leave a customer who changes
     * nothing pressing Pay against a dead button for good.
     */
    async function settleTaxIDCheck(): Promise<TaxIdValidationStatus | undefined> {
        const held = taxIdCheckStatus.value;
        if (held === 'VALID' || held === 'NOT_VALID') return held;

        // Twice at most: a check whose answer was dropped on arrival, because the details changed
        // while it was out, is asked again about the details now in the form.
        for (let attempt = 0; attempt < 2 && isTaxIDCheckEnabled.value; attempt++) {
            if (await runTaxIDCheck()) return taxIdCheckStatus.value;
        }

        // A customer typing through both tries: the number now in the form was never checked, so
        // no payment goes out on it, and the next press asks again.
        return isTaxIDCheckEnabled.value ? 'UNKNOWN' : taxIdCheckStatus.value;
    }

    return {
        runTaxIDCheck,
        settleTaxIDCheck,
        isBlockingOutcome,
        taxIdValidationData,
        taxIdCheckStatus,
        blockingTaxIdStatus,
        isTaxIDCheckPending,
        isTaxIDCheckEnabled,
        isValidationOn,
        showViesCheckNotice,
        isSelectedCountryEU,
    };
}
