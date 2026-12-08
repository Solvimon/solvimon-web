import { nextTick, ref } from 'vue';
import { readTaxIdValidation, useTaxIDValidationCheck } from './useTaxIDValidationCheck';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';

const mockCheckTaxID = vi.fn();
const mockIsEUCountry = vi.fn();

vi.mock('@/utils/viesChecker', () => ({
    isEUCountry: (countryCode: string) => mockIsEUCountry(countryCode),
}));

const aResult = (valid: 'VALID' | 'NOT_VALID' | 'UNKNOWN') => ({
    data: [{ validation_date: '2026-05-06T12:41:31.431Z', source: 'VIES', valid, message: '' }],
});

const createForm = (overrides: Partial<CheckoutFormState> = {}) =>
    ref<CheckoutFormState>({
        email: 'john@example.com',
        country: 'NL',
        type: 'ORGANIZATION',
        companyLegalName: 'Acme BV',
        companyVatNumber: 'NL863950310B01',
        firstName: undefined,
        infix: undefined,
        lastName: undefined,
        addressLine1: undefined,
        addressLine2: undefined,
        shippingAddressLine1: undefined,
        shippingAddressLine2: undefined,
        shippingPostalCode: undefined,
        shippingCity: undefined,
        shippingState: undefined,
        shippingCountry: undefined,
        shippingPhoneNumber: undefined,
        shippingFirstName: undefined,
        shippingLastName: undefined,
        shippingAttentionName: undefined,
        billingAddressSameAsShipping: true,
        postalCode: undefined,
        city: undefined,
        state: undefined,
        seatsValues: undefined,
        unitsValues: undefined,
        enabledPricingIds: undefined,
        ...overrides,
    });

describe('useTaxIDValidationCheck', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsEUCountry.mockReturnValue(true);
    });

    it('enables tax id check when required fields are present', () => {
        const form = createForm();
        const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

        expect(composable.isTaxIDCheckEnabled.value).toBe(true);
        expect(composable.isSelectedCountryEU.value).toBe(true);
        expect(composable.showViesCheckNotice.value).toBeTruthy();
    });

    it('does not call service when selected country is not in EU', async () => {
        mockIsEUCountry.mockReturnValue(false);

        const form = createForm({ country: 'US' as CheckoutFormState['country'] });
        const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

        await composable.runTaxIDCheck();

        expect(mockCheckTaxID).not.toHaveBeenCalled();
        expect(composable.taxIdValidationData.value).toBeUndefined();
    });

    it('stores first validation item from response', async () => {
        const form = createForm();

        mockCheckTaxID.mockResolvedValue({
            data: [
                {
                    id: 'NL863950310B01',
                    validation_date: '2026-05-06T12:41:31.431Z',
                    source: 'VIES',
                    valid: 'VALID',
                    message: '',
                },
            ],
        });

        const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

        await composable.runTaxIDCheck();

        expect(mockCheckTaxID).toHaveBeenCalledTimes(1);
        expect(mockCheckTaxID).toHaveBeenCalledWith({
            type: 'ORGANIZATION',
            organization: {
                legal_name: 'Acme BV',
                tax_ids: [{ id: 'NL863950310B01', type: 'GENERIC_TAX_ID' }],
                registered_address: { country: 'NL' },
            },
        });
        expect(composable.taxIdValidationData.value).toMatchObject({
            valid: 'VALID',
            source: 'VIES',
        });
        expect(composable.isTaxIDCheckPending.value).toBe(false);
    });

    it.each(['companyVatNumber', 'country', 'companyLegalName'] as const)(
        'clears the outcome once the %s changes',
        async (field) => {
            mockCheckTaxID.mockResolvedValue(aResult('VALID'));
            const form = createForm();
            const composable = useTaxIDValidationCheck(form, mockCheckTaxID);
            await composable.runTaxIDCheck();
            expect(composable.taxIdCheckStatus.value).toBe('VALID');

            form.value = {
                ...form.value,
                [field]: field === 'country' ? 'BE' : `${form.value[field]}X`,
            };
            await nextTick();

            expect(composable.taxIdCheckStatus.value).toBeUndefined();
            expect(composable.taxIdValidationData.value).toBeUndefined();
        },
    );

    it('drops the outcome of a check made for details that have since changed', async () => {
        let answer!: (value: ReturnType<typeof aResult>) => void;
        mockCheckTaxID.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        const form = createForm();
        const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

        const check = composable.runTaxIDCheck();
        form.value.companyVatNumber = 'NL000000000B00';
        await nextTick();
        answer(aResult('VALID'));
        await check;

        expect(composable.taxIdCheckStatus.value).toBeUndefined();
        expect(composable.isTaxIDCheckPending.value).toBe(false);
    });

    it('passes on that VIES could not answer', async () => {
        mockCheckTaxID.mockResolvedValue(aResult('UNKNOWN'));
        const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

        await composable.runTaxIDCheck();

        expect(composable.taxIdCheckStatus.value).toBe('UNKNOWN');
    });

    it('reads a failed check as one that could not be answered, without rejecting', async () => {
        mockCheckTaxID.mockRejectedValue(new Error('Service unavailable'));
        const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

        await expect(composable.runTaxIDCheck()).resolves.toBe(true);

        expect(composable.taxIdCheckStatus.value).toBe('UNKNOWN');
        expect(composable.isTaxIDCheckPending.value).toBe(false);
    });

    describe('what the platform asks of a tax id', () => {
        it('asks nothing, and shows nothing, where tax ids are not checked', async () => {
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID, true, 'OFF');

            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();

            expect(mockCheckTaxID).not.toHaveBeenCalled();
            expect(composable.isTaxIDCheckEnabled.value).toBe(false);
            expect(composable.showViesCheckNotice.value).toBeFalsy();
            expect(composable.blockingTaxIdStatus.value).toBeUndefined();
        });

        it('checks a number, and holds nothing back, where no valid one is required', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('NOT_VALID'));
            const composable = useTaxIDValidationCheck(
                createForm(),
                mockCheckTaxID,
                true,
                'VALIDATE',
            );

            await composable.runTaxIDCheck();

            expect(composable.taxIdCheckStatus.value).toBe('NOT_VALID');
            expect(composable.showViesCheckNotice.value).toBeTruthy();
            expect(composable.blockingTaxIdStatus.value).toBeUndefined();
        });

        it('holds a rejected number back where a valid one is required', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('NOT_VALID'));
            const composable = useTaxIDValidationCheck(
                createForm(),
                mockCheckTaxID,
                true,
                'REQUIRE_VALID',
            );

            await expect(composable.settleTaxIDCheck()).resolves.toBe('NOT_VALID');
            expect(composable.blockingTaxIdStatus.value).toBe('NOT_VALID');
        });

        it('holds a check that could not be answered back where a valid tax id is required', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('UNKNOWN'));
            const composable = useTaxIDValidationCheck(
                createForm(),
                mockCheckTaxID,
                true,
                'REQUIRE_VALID',
            );

            await composable.runTaxIDCheck();

            expect(composable.taxIdCheckStatus.value).toBe('UNKNOWN');
            expect(composable.blockingTaxIdStatus.value).toBe('UNKNOWN');
        });

        it('follows the setting as it arrives with the subscription', async () => {
            const setting = ref<'OFF' | 'REQUIRE_VALID'>('OFF');
            const composable = useTaxIDValidationCheck(
                createForm(),
                mockCheckTaxID,
                true,
                () => setting.value,
            );

            expect(composable.isTaxIDCheckEnabled.value).toBe(false);

            setting.value = 'REQUIRE_VALID';
            await nextTick();

            expect(composable.isTaxIDCheckEnabled.value).toBe(true);
        });
    });

    describe('the setting a subscription carries', () => {
        it('reads the one the platform set on it', () => {
            expect(readTaxIdValidation({ tax_settings: { tax_id_validation: 'VALIDATE' } })).toBe(
                'VALIDATE',
            );
        });

        it('checks nothing for a subscription that leaves it to the level above', () => {
            expect(readTaxIdValidation({ tax_settings: {} })).toBe('OFF');
            expect(readTaxIdValidation({})).toBe('OFF');
            expect(readTaxIdValidation(undefined)).toBe('OFF');
        });
    });

    describe('the outcome a submit waits for', () => {
        it('asks for a check when none is held', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('NOT_VALID'));
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await expect(composable.settleTaxIDCheck()).resolves.toBe('NOT_VALID');
        });

        it('reuses the outcome already held for the details in the form', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('VALID'));
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await composable.runTaxIDCheck();
            await expect(composable.settleTaxIDCheck()).resolves.toBe('VALID');

            expect(mockCheckTaxID).toHaveBeenCalledTimes(1);
        });

        it('asks again after a check VIES could not answer, so a second press is not dead', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('UNKNOWN'));
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await expect(composable.settleTaxIDCheck()).resolves.toBe('UNKNOWN');

            mockCheckTaxID.mockResolvedValue(aResult('VALID'));
            await expect(composable.settleTaxIDCheck()).resolves.toBe('VALID');

            expect(mockCheckTaxID).toHaveBeenCalledTimes(2);
        });

        it('asks again after a check that failed outright', async () => {
            mockCheckTaxID.mockRejectedValue(new Error('Service unavailable'));
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await expect(composable.settleTaxIDCheck()).resolves.toBe('UNKNOWN');

            mockCheckTaxID.mockResolvedValue(aResult('VALID'));
            await expect(composable.settleTaxIDCheck()).resolves.toBe('VALID');
        });

        it('keeps a rejected number rejected without asking again', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('NOT_VALID'));
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await composable.settleTaxIDCheck();
            await expect(composable.settleTaxIDCheck()).resolves.toBe('NOT_VALID');

            expect(mockCheckTaxID).toHaveBeenCalledTimes(1);
        });

        it('holds nothing back on an answer that names no outcome', async () => {
            mockCheckTaxID.mockResolvedValue({ data: [] });
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();

            expect(mockCheckTaxID).toHaveBeenCalledTimes(1);
        });

        it('reports no outcome for a platform that does not check tax ids', async () => {
            mockCheckTaxID.mockResolvedValue({
                data: [{ validation_date: '', source: 'VIES', valid: 'NOT_VALIDATED' }],
            });
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID);

            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();
        });

        it('drops the outcome when the purchase stops being a company one', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('NOT_VALID'));
            const form = createForm();
            const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

            await composable.settleTaxIDCheck();
            expect(composable.taxIdCheckStatus.value).toBe('NOT_VALID');

            form.value.type = 'INDIVIDUAL';
            await nextTick();

            expect(composable.taxIdCheckStatus.value).toBeUndefined();
            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();
            expect(mockCheckTaxID).toHaveBeenCalledTimes(1);
        });

        it('reports no outcome, and asks nothing, for a number the customer cannot edit', async () => {
            mockCheckTaxID.mockResolvedValue(aResult('NOT_VALID'));
            const composable = useTaxIDValidationCheck(createForm(), mockCheckTaxID, false);

            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();

            expect(mockCheckTaxID).not.toHaveBeenCalled();
        });

        // The first answer is dropped on arrival: it was about the number the customer replaced.
        it('asks about the number now in the form when it changes while a check is out', async () => {
            let answer!: (value: ReturnType<typeof aResult>) => void;
            mockCheckTaxID
                .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
                .mockResolvedValue(aResult('NOT_VALID'));
            const form = createForm();
            const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

            const settling = composable.settleTaxIDCheck();
            form.value.companyVatNumber = 'NL000000000B00';
            await nextTick();
            answer(aResult('VALID'));

            await expect(settling).resolves.toBe('NOT_VALID');
            expect(mockCheckTaxID).toHaveBeenCalledTimes(2);
        });

        it('holds the payment back while the number keeps changing under the check', async () => {
            const form = createForm();
            let seen = 0;
            mockCheckTaxID.mockImplementation(async () => {
                // Changed again before this answer can land, as a customer still typing would.
                form.value.companyVatNumber = `NL00000000${seen++}B00`;
                await nextTick();
                return aResult('VALID');
            });
            const composable = useTaxIDValidationCheck(form, mockCheckTaxID);

            await expect(composable.settleTaxIDCheck()).resolves.toBe('UNKNOWN');
            expect(mockCheckTaxID).toHaveBeenCalledTimes(2);
        });

        it('holds nothing back, and asks nothing, without a service to ask', async () => {
            const composable = useTaxIDValidationCheck(createForm());

            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();
        });

        it('reports no outcome, and asks nothing, without a form to check', async () => {
            const composable = useTaxIDValidationCheck(
                createForm({ companyVatNumber: undefined }),
                mockCheckTaxID,
            );

            await expect(composable.settleTaxIDCheck()).resolves.toBeUndefined();

            expect(mockCheckTaxID).not.toHaveBeenCalled();
        });
    });
});
