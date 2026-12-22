import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import type { CountryCode } from '@solvimon/solvimon-types';
import { ErrorHandlingProvider, IntlProvider } from '@solvimon/solvimon-ui';
import CheckoutForm from './CheckoutForm.vue';
import type { CheckoutFormState } from './CheckoutForm.types';
import { useCheckoutForm } from './useCheckoutForm';
import type { CheckoutFormDisplay } from './CheckoutForm.lib';

const { mockCheckTaxID } = vi.hoisted(() => ({ mockCheckTaxID: vi.fn() }));

vi.mock('@/services/customer', () => ({
    createCustomerService: () => ({ checkTaxID: mockCheckTaxID }),
}));

vi.mock('@/services/geolocation', () => ({
    createGeoLocationService: () => ({ getGeoLocation: () => new Promise(() => {}) }),
}));

const mountForm = (
    initialState: Partial<CheckoutFormState>,
    {
        isShippingAddressRequired = false,
        isBillingInformationMandatory = true,
        readOnly = false,
        display = undefined as CheckoutFormDisplay | undefined,
        isTypeLocked = false,
        title = undefined as string | undefined,
        alsoRequired = [] as (keyof CheckoutFormState)[],
    } = {},
) => {
    let checkoutForm!: ReturnType<typeof useCheckoutForm>;

    const wrapper = mount(
        defineComponent({
            setup() {
                checkoutForm = useCheckoutForm({
                    initialState,
                    checkTaxID: mockCheckTaxID,
                    onRequiredFieldChange: vi.fn(),
                    isShippingAddressRequired,
                    display,
                    alsoRequired,
                });
                // The phone input reads the ui's own intl, which the SDK's providers set up.
                return () =>
                    h(ErrorHandlingProvider, null, () =>
                        h(IntlProvider, { locale: 'en-US' }, () =>
                            h(CheckoutForm, {
                                modelValue: checkoutForm.form.value,
                                'onUpdate:modelValue': (value: CheckoutFormState) =>
                                    (checkoutForm.form.value = value),
                                validation: checkoutForm.validation,
                                getIsFieldRequired: checkoutForm.getIsFieldRequired,
                                shippingAddressFormat: checkoutForm.shippingAddressFormat.value,
                                isShippingAddressRequired,
                                isBillingInformationMandatory,
                                readOnly,
                                display,
                                isTypeLocked,
                                title,
                            }),
                        ),
                    );
            },
        }),
        { global: { stubs: { CountrySelect: true } } },
    );

    return { wrapper, checkoutForm };
};

const fieldRoot = (wrapper: Pick<ReturnType<typeof mount>, 'find'>, name: string) =>
    wrapper.find(`[data-testid="input-${name}"]`);

/** The address formats arrive with a dynamic import, which a shipped form starts on mount. */
const formatsLoaded = async () => {
    await vi.dynamicImportSettled();
    await flushPromises();
};

describe('CheckoutForm', () => {
    beforeEach(() => {
        mockCheckTaxID.mockReset();
    });

    it('shows a missing postal code on the postal code', async () => {
        const { wrapper, checkoutForm } = mountForm({
            email: 'jane@example.com',
            country: 'US' as CountryCode,
            addressLine1: 'Main Street 1',
        });

        await checkoutForm.validation.value.$validate();
        await flushPromises();

        expect(fieldRoot(wrapper, 'postal_code').text()).toContain('The value is required');
        expect(fieldRoot(wrapper, 'address_line_1').text()).not.toContain('The value is required');
    });

    it("does not show address line 1's error on the postal code", async () => {
        const { wrapper, checkoutForm } = mountForm({
            email: 'jane@example.com',
            country: 'US' as CountryCode,
            postalCode: '10001',
        });

        await checkoutForm.validation.value.$validate();
        await flushPromises();

        expect(fieldRoot(wrapper, 'address_line_1').text()).toContain('The value is required');
        expect(fieldRoot(wrapper, 'address_line_1').html()).toContain('border-invalid');
        expect(fieldRoot(wrapper, 'postal_code').html()).not.toContain('border-invalid');
    });

    it('names every address field for assistive technology', () => {
        const { wrapper } = mountForm({ email: 'jane@example.com', country: 'NL' as CountryCode });

        for (const [name, label] of [
            ['address_line_2', 'Address line 2'],
            ['postal_code', 'Postal code'],
            ['city', 'City'],
            ['state', 'State'],
        ]) {
            const input = fieldRoot(wrapper, name).find('input');
            const labelElement = wrapper.find(`label[for="${input.attributes('id')}"]`);
            expect(labelElement.text()).toBe(label);
        }
    });

    it('shows an address field error below the field rather than in a row above it', async () => {
        const { wrapper, checkoutForm } = mountForm({
            email: 'jane@example.com',
            country: 'US' as CountryCode,
            addressLine1: 'Main Street 1',
        });

        await checkoutForm.validation.value.$validate();
        await flushPromises();

        const postalCode = fieldRoot(wrapper, 'postal_code');
        expect(postalCode.find('label').exists()).toBe(false);
        expect(postalCode.html()).toContain('border-invalid');
        expect(
            postalCode.find('input').element.compareDocumentPosition(postalCode.find('p').element),
        ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('shows that a company purchase needs a legal name', async () => {
        const { wrapper, checkoutForm } = mountForm({
            email: 'jane@example.com',
            country: 'NL' as CountryCode,
            type: 'ORGANIZATION',
        });

        expect(await checkoutForm.validation.value.$validate()).toBe(false);
        await flushPromises();

        expect(fieldRoot(wrapper, 'legal_name').text()).toContain('The value is required');
    });

    it('offers no VAT number check of its own: the screen runs it where it blocks', async () => {
        const { wrapper } = mountForm({
            email: 'jane@example.com',
            country: 'NL' as CountryCode,
            type: 'ORGANIZATION',
            companyLegalName: 'Acme B.V.',
            companyVatNumber: 'NL863950310B01',
        });

        expect(fieldRoot(wrapper, 'vat_number').find('button').exists()).toBe(false);
        expect(mockCheckTaxID).not.toHaveBeenCalled();
    });
    describe('without a shipping address', () => {
        const customer = { email: 'jane@example.com', country: 'NL' as CountryCode };

        it('asks for the billing country alongside the email, as it always has', () => {
            const { wrapper } = mountForm(customer, { isBillingInformationMandatory: false });

            expect(wrapper.text()).toContain('Customer information');
            expect(wrapper.find('[name="country"]').exists()).toBe(true);
        });

        it('offers no shipping address at all', () => {
            const { wrapper } = mountForm(customer);

            expect(wrapper.find('.sv-checkout__shipping-address').exists()).toBe(false);
            expect(wrapper.find('.sv-checkout__billing-same-as-shipping').exists()).toBe(false);
        });

        it('keeps the billing address hidden until it is asked for', () => {
            const { wrapper } = mountForm(customer, { isBillingInformationMandatory: false });

            expect(fieldRoot(wrapper, 'address_line_1').exists()).toBe(false);
        });
    });

    it('names the email and billing address for browser autofill', () => {
        const { wrapper } = mountForm({ email: 'jane@example.com', country: 'NL' as CountryCode });
        const autocomplete = (name: string) =>
            fieldRoot(wrapper, name).find('input').attributes('autocomplete');

        expect(autocomplete('email')).toBe('email');
        expect(autocomplete('address_line_1')).toBe('billing address-line1');
        expect(autocomplete('postal_code')).toBe('billing postal-code');
        expect(autocomplete('city')).toBe('billing address-level2');
    });

    describe('with a shipping address', () => {
        const customer = { email: 'jane@example.com', country: 'NL' as CountryCode };
        const shipped = { isShippingAddressRequired: true };

        it('opens on the email, then the shipping address with its country first', () => {
            const { wrapper } = mountForm(customer, shipped);
            const email = fieldRoot(wrapper, 'email');
            const shippingCountry = wrapper.find('[name="shipping_country"]');
            const shippingAddress = wrapper.find('.sv-checkout__shipping-address');

            expect(wrapper.text()).toContain('Shipping information');
            expect(wrapper.find('[name="country"]').exists()).toBe(false);
            expect(email.element.compareDocumentPosition(shippingCountry.element)).toBe(
                Node.DOCUMENT_POSITION_FOLLOWING,
            );
            expect(shippingCountry.element.compareDocumentPosition(shippingAddress.element)).toBe(
                Node.DOCUMENT_POSITION_FOLLOWING,
            );
            expect(fieldRoot(shippingAddress, 'shipping_address_line_1').exists()).toBe(true);
        });

        it('shows where a paid order ships, not the billing country', () => {
            const { wrapper } = mountForm(
                {
                    ...customer,
                    country: 'US' as CountryCode,
                    shippingFirstName: 'Jane',
                    shippingLastName: 'Doe',
                    shippingAddressLine1: 'Main street 1',
                    shippingPostalCode: '1000AA',
                    shippingCity: 'Amsterdam',
                    shippingCountry: 'NL' as CountryCode,
                },
                { ...shipped, readOnly: true },
            );
            const lines = wrapper
                .findAll('.sv-checkout__shipping-address-summary')
                .map((line) => line.text());

            expect(lines).toEqual(['Jane Doe', 'Main street 1', '1000AA Amsterdam', 'Netherlands']);
            expect(wrapper.text()).not.toContain('United States');
        });

        it('offers to bill where the order ships, asking no billing address meanwhile', () => {
            const { wrapper } = mountForm(customer, shipped);
            const checkbox = wrapper.find('.sv-checkout__billing-same-as-shipping');

            expect(wrapper.text()).toContain('Billing address is the same as shipping address');
            expect(
                checkbox.element.compareDocumentPosition(
                    wrapper.find('.sv-checkout__shipping-address').element,
                ),
            ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
            expect(wrapper.find('.sv-checkout__billing-section').exists()).toBe(false);
        });

        it('gives a separate billing address a section of its own, without a phone number', () => {
            const { wrapper } = mountForm(
                { ...customer, billingAddressSameAsShipping: false },
                shipped,
            );
            const billingBlock = wrapper.find(
                '.sv-checkout__billing-section .sv-checkout__billing-address',
            );

            expect(fieldRoot(billingBlock, 'address_line_1').exists()).toBe(true);
            expect(billingBlock.find('[name="shipping_phone_number"]').exists()).toBe(false);
        });

        // Both addresses ask for a "Postal code" and a "City"; the group name tells them apart.
        it('names each address group for assistive technology', () => {
            const { wrapper } = mountForm(
                { ...customer, billingAddressSameAsShipping: false },
                shipped,
            );
            const groups = wrapper.findAll('fieldset');
            const groupOf = (name: string) =>
                groups.find((group) => group.find('legend').text().includes(name));

            expect(groupOf('Shipping address')?.find('[name="shipping_city"]').exists()).toBe(true);
            expect(groupOf('Billing address')?.find('[name="city"]').exists()).toBe(true);
            expect(groupOf('Billing address')?.find('[name="shipping_city"]').exists()).toBe(false);
        });

        it('names every shipping address field for assistive technology', () => {
            const { wrapper } = mountForm(customer, shipped);

            for (const [name, label] of [
                ['shipping_address_line_1', 'Address line 1'],
                ['shipping_address_line_2', 'Address line 2'],
                ['shipping_postal_code', 'Postal code'],
                ['shipping_city', 'City'],
                ['shipping_state', 'State'],
            ]) {
                const input = fieldRoot(wrapper, name).find('input');
                const labelElement = wrapper.find(`label[for="${input.attributes('id')}"]`);
                expect(labelElement.text()).toBe(label);
            }
        });

        it('asks for a phone number, dialled from the shipping country', async () => {
            const { wrapper, checkoutForm } = mountForm(
                { ...customer, shippingCountry: 'NL' as CountryCode },
                shipped,
            );
            const phoneNumber = wrapper.find(
                '.sv-checkout__shipping-address .sv-checkout__shipping-phone-number',
            );

            await phoneNumber.find('input[name="shipping_phone_number"]').setValue('06 12345678');

            expect(checkoutForm.form.value.shippingPhoneNumber).toBe('+31612345678');
        });

        it('asks who receives the parcel, by last name at least', async () => {
            const { wrapper, checkoutForm } = mountForm(customer, shipped);

            expect(
                fieldRoot(wrapper, 'shipping_first_name').find('input').attributes('placeholder'),
            ).toContain('(optional)');

            await checkoutForm.validation.value.$validate();
            await flushPromises();

            expect(fieldRoot(wrapper, 'shipping_last_name').text()).toContain(
                'The value is required',
            );
        });

        it('asks a company for a contact person instead of a name', () => {
            const { wrapper } = mountForm({ ...customer, type: 'ORGANIZATION' }, shipped);

            expect(fieldRoot(wrapper, 'shipping_attention_name').exists()).toBe(true);
            expect(fieldRoot(wrapper, 'shipping_last_name').exists()).toBe(false);
        });

        it('leaves out the postal code where the destination has none', async () => {
            const { wrapper } = mountForm(
                { ...customer, shippingCountry: 'HK' as CountryCode },
                shipped,
            );
            await formatsLoaded();

            expect(fieldRoot(wrapper, 'shipping_postal_code').exists()).toBe(false);
            expect(fieldRoot(wrapper, 'shipping_address_line_1').exists()).toBe(true);
        });

        it('says what is wrong with a postal code or phone number on its field', async () => {
            const { wrapper, checkoutForm } = mountForm(
                {
                    ...customer,
                    shippingCountry: 'NL' as CountryCode,
                    shippingPostalCode: '10000',
                    shippingPhoneNumber: '-',
                },
                shipped,
            );
            await formatsLoaded();

            await checkoutForm.validation.value.$validate();
            await flushPromises();

            expect(fieldRoot(wrapper, 'shipping_postal_code').text()).toContain(
                'Enter a postal code in the format of this country',
            );
            expect(wrapper.find('.sv-checkout__shipping-phone-number').text()).toContain(
                'Enter a phone number of 7 to 15 digits',
            );
        });

        it('names each field for browser autofill, apart from the billing address', () => {
            const { wrapper } = mountForm(
                { ...customer, billingAddressSameAsShipping: false },
                shipped,
            );
            const autocomplete = (name: string) =>
                fieldRoot(wrapper, name).find('input').attributes('autocomplete');

            expect(autocomplete('shipping_last_name')).toBe('shipping family-name');
            expect(autocomplete('shipping_address_line_1')).toBe('shipping address-line1');
            expect(autocomplete('shipping_postal_code')).toBe('shipping postal-code');
            expect(autocomplete('address_line_1')).toBe('billing address-line1');
        });
    });

    describe('display of each group', () => {
        const organization = {
            type: 'ORGANIZATION' as const,
            email: 'jane@example.com',
            country: 'NL' as CountryCode,
            companyLegalName: 'Acme BV',
            companyVatNumber: 'NL863950310B01',
            addressLine1: 'Main Street 1',
            city: 'Utrecht',
        };

        it('offers every input and the type switch without a display', () => {
            const { wrapper } = mountForm(organization);

            for (const name of ['email', 'address_line_1', 'legal_name', 'vat_number']) {
                expect(fieldRoot(wrapper, name).exists()).toBe(true);
            }
            expect(wrapper.find('[name="country"]').exists()).toBe(true);
            expect(wrapper.text()).toContain('Company purchase');
        });

        it('shows a read-only group as its value, without an input', () => {
            const { wrapper } = mountForm(organization, {
                display: {
                    email: 'READ_ONLY',
                    address: 'READ_ONLY',
                    customer_details: 'READ_ONLY',
                },
            });

            for (const name of ['email', 'address_line_1', 'legal_name']) {
                expect(fieldRoot(wrapper, name).exists()).toBe(false);
            }
            expect(wrapper.find('[name="country"]').exists()).toBe(false);
            expect(wrapper.text()).toContain('jane@example.com');
            expect(wrapper.text()).toContain('Main Street 1');
            expect(wrapper.text()).toContain('Utrecht');
            expect(wrapper.text()).toContain('Netherlands');
            expect(wrapper.text()).toContain('Acme BV');
            expect(fieldRoot(wrapper, 'vat_number').exists()).toBe(true);
        });

        it('renders nothing of a hidden group', () => {
            const { wrapper } = mountForm(organization, {
                display: { email: 'HIDDEN', tax_ids: 'HIDDEN' },
            });

            expect(fieldRoot(wrapper, 'email').exists()).toBe(false);
            expect(fieldRoot(wrapper, 'vat_number').exists()).toBe(false);
            expect(wrapper.text()).not.toContain('jane@example.com');
            expect(wrapper.text()).not.toContain('NL863950310B01');
            expect(fieldRoot(wrapper, 'legal_name').exists()).toBe(true);
        });

        it('renders no customer information block when it would be empty', () => {
            // An empty bordered box under a heading tells the customer about the fields the
            // merchant took out, which is what hiding them was for.
            const { wrapper } = mountForm(organization, {
                display: { email: 'HIDDEN', address: 'HIDDEN', customer_details: 'EDITABLE' },
            });

            expect(wrapper.text()).not.toContain('Customer information');
            expect(wrapper.find('section').exists()).toBe(false);
            expect(fieldRoot(wrapper, 'legal_name').exists()).toBe(true);
        });

        it('keeps the block for whichever of its fields is left', () => {
            const withEmail = mountForm(organization, {
                display: { email: 'READ_ONLY', address: 'HIDDEN' },
            });
            const withCountry = mountForm(organization, {
                display: { email: 'HIDDEN', address: 'EDITABLE' },
            });

            expect(withEmail.wrapper.text()).toContain('Customer information');
            expect(withCountry.wrapper.text()).toContain('Customer information');
        });

        it('renders no form at all when it holds nothing', () => {
            // A session can keep a customer for their shipping addresses alone, which are a block
            // of their own. An empty form would still take a row of the column, gap and all.
            const { wrapper } = mountForm(organization, {
                isTypeLocked: true,
                display: {
                    email: 'HIDDEN',
                    address: 'HIDDEN',
                    customer_details: 'HIDDEN',
                    tax_ids: 'HIDDEN',
                    customer_type: 'HIDDEN',
                },
            });

            expect(wrapper.find('form').exists()).toBe(false);
        });

        it('keeps naming the customer when their block is gone', () => {
            // A session with several customers names each form. That name is the title of the
            // block that is no longer rendered, so without this the forms run together unlabelled.
            const { wrapper } = mountForm(organization, {
                title: 'Acme B.V.',
                isTypeLocked: true,
                display: { email: 'HIDDEN', address: 'HIDDEN', customer_details: 'EDITABLE' },
            });

            expect(wrapper.text()).toContain('Acme B.V.');
            expect(wrapper.text()).not.toContain('Customer information');
        });

        it('leaves the naming to the block that holds it while it renders', () => {
            const { wrapper } = mountForm(organization, {
                title: 'Acme B.V.',
                isTypeLocked: true,
                display: { email: 'EDITABLE', customer_details: 'EDITABLE' },
            });

            expect(wrapper.findAll('h2').filter((h) => h.text() === 'Acme B.V.')).toHaveLength(1);
        });

        it('leaves a form that was told nothing about its fields alone', () => {
            expect(mountForm(organization).wrapper.text()).toContain('Customer information');
        });

        describe('once the checkout is paid', () => {
            it('shows nothing of the groups that were hidden', () => {
                const { wrapper } = mountForm(organization, {
                    readOnly: true,
                    display: { email: 'HIDDEN', address: 'HIDDEN', customer_details: 'EDITABLE' },
                });

                expect(wrapper.text()).not.toContain('jane@example.com');
                expect(wrapper.text()).not.toContain('Netherlands');
                expect(wrapper.text()).not.toContain('Customer information');
            });

            it('still sums up what the customer was shown', () => {
                const { wrapper } = mountForm(organization, {
                    readOnly: true,
                    display: { email: 'READ_ONLY', address: 'HIDDEN' },
                });

                expect(wrapper.text()).toContain('jane@example.com');
                expect(wrapper.text()).not.toContain('Netherlands');
            });
        });

        it('does not require a field the customer cannot edit', async () => {
            const { checkoutForm } = mountForm(
                { type: 'ORGANIZATION' },
                {
                    display: {
                        email: 'HIDDEN',
                        address: 'READ_ONLY',
                        customer_details: 'READ_ONLY',
                    },
                },
            );

            expect(await checkoutForm.validation.value.$validate()).toBe(true);
        });

        it('still requires an editable field', async () => {
            const { checkoutForm } = mountForm(
                { type: 'ORGANIZATION' },
                { display: { email: 'EDITABLE', address: 'HIDDEN', customer_details: 'HIDDEN' } },
            );

            expect(await checkoutForm.validation.value.$validate()).toBe(false);
            expect(checkoutForm.validation.value.email.$invalid).toBe(true);
            expect(checkoutForm.validation.value.country.$invalid).toBe(false);
        });

        it('asks an individual for their name once told how to show customer details', () => {
            const individual = { email: 'jane@example.com', country: 'NL' as CountryCode };

            expect(fieldRoot(mountForm(individual).wrapper, 'first_name').exists()).toBe(false);

            const { wrapper } = mountForm(individual, {
                display: { customer_details: 'EDITABLE' },
            });
            expect(fieldRoot(wrapper, 'first_name').exists()).toBe(true);
            expect(fieldRoot(wrapper, 'last_name').exists()).toBe(true);
        });

        it('marks a name part as required when it is asked for', () => {
            const { wrapper } = mountForm(
                { email: 'jane@example.com', country: 'NL' as CountryCode },
                { display: { customer_details: 'EDITABLE' }, alsoRequired: ['lastName'] },
            );
            const isRequired = (name: string) =>
                wrapper
                    .findAllComponents({ name: 'Input' })
                    .find((input) => input.props('name') === name)
                    ?.props('required');

            expect(isRequired('last_name')).toBe(true);
            expect(isRequired('first_name')).toBe(false);
        });

        describe('registration number and tax exemption', () => {
            const filled = {
                ...organization,
                companyRegistrationNumber: '12345678',
                taxExempt: true,
                taxExemptNote: 'Charity',
            };
            const editable: CheckoutFormDisplay = {
                customer_details: 'EDITABLE',
                tax_ids: 'EDITABLE',
            };

            it('offers neither without a display', () => {
                const { wrapper } = mountForm(filled);

                expect(fieldRoot(wrapper, 'registration_number').exists()).toBe(false);
                expect(wrapper.find('[name="tax_exempt"]').exists()).toBe(false);
                expect(fieldRoot(wrapper, 'tax_exempt_note').exists()).toBe(false);
                expect(wrapper.text()).not.toContain('12345678');
            });

            it('offers an organization both inputs, the reason only while exempt', async () => {
                const { wrapper, checkoutForm } = mountForm(
                    { ...organization, companyRegistrationNumber: '12345678' },
                    { display: editable },
                );

                const registration = fieldRoot(wrapper, 'registration_number').find('input');
                expect(registration.element.value).toBe('12345678');
                expect(fieldRoot(wrapper, 'tax_exempt_note').exists()).toBe(false);

                await wrapper.find('input[name="tax_exempt"]').setValue(true);
                expect(checkoutForm.form.value.taxExempt).toBe(true);
                await fieldRoot(wrapper, 'tax_exempt_note').find('input').setValue('Charity');
                expect(checkoutForm.form.value.taxExemptNote).toBe('Charity');
            });

            it('marks each input optional once', async () => {
                const { wrapper } = mountForm(organization, { display: editable });
                await wrapper.find('input[name="tax_exempt"]').setValue(true);

                for (const name of ['registration_number', 'tax_exempt_note']) {
                    expect(
                        fieldRoot(wrapper, name)
                            .text()
                            .match(/\(optional\)/g),
                    ).toHaveLength(1);
                }
            });

            it('offers an individual neither', () => {
                const { wrapper } = mountForm(
                    { email: 'jane@example.com', country: 'NL' as CountryCode },
                    { display: editable },
                );

                expect(fieldRoot(wrapper, 'registration_number').exists()).toBe(false);
                expect(wrapper.find('[name="tax_exempt"]').exists()).toBe(false);
            });

            it('shows read-only values without inputs', () => {
                const { wrapper } = mountForm(filled, {
                    display: { customer_details: 'READ_ONLY', tax_ids: 'READ_ONLY' },
                });

                expect(fieldRoot(wrapper, 'registration_number').exists()).toBe(false);
                expect(wrapper.find('[name="tax_exempt"]').exists()).toBe(false);
                expect(wrapper.text()).toContain('Registration number');
                expect(wrapper.text()).toContain('12345678');
                expect(wrapper.text()).toContain('Tax exempt');
                expect(wrapper.text()).toContain('Charity');
            });

            it('says a read-only exemption without a reason is one', () => {
                const { wrapper } = mountForm(
                    { ...organization, taxExempt: true },
                    { display: { tax_ids: 'READ_ONLY' } },
                );

                expect(wrapper.text()).toContain('Tax exempt');
                expect(wrapper.text()).toContain('Yes');
            });

            it('shows nothing of a read-only customer that is not exempt', () => {
                const { wrapper } = mountForm(
                    { ...organization, taxExempt: false, taxExemptNote: 'Charity' },
                    { display: { tax_ids: 'READ_ONLY' } },
                );

                expect(wrapper.text()).not.toContain('Tax exempt');
                expect(wrapper.text()).not.toContain('Charity');
            });

            it('renders nothing of hidden groups', () => {
                const { wrapper } = mountForm(filled, {
                    display: { customer_details: 'HIDDEN', tax_ids: 'HIDDEN' },
                });

                expect(fieldRoot(wrapper, 'registration_number').exists()).toBe(false);
                expect(wrapper.find('[name="tax_exempt"]').exists()).toBe(false);
                expect(wrapper.text()).not.toContain('12345678');
                expect(wrapper.text()).not.toContain('Charity');
            });

            it('requires the registration number only when it is asked for', async () => {
                const optional = mountForm(organization, { display: editable });
                expect(
                    optional.checkoutForm.validation.value.companyRegistrationNumber.$invalid,
                ).toBe(false);

                const { checkoutForm } = mountForm(organization, {
                    display: editable,
                    alsoRequired: ['companyRegistrationNumber'],
                });
                expect(checkoutForm.validation.value.companyRegistrationNumber.$invalid).toBe(true);
            });
        });

        it('opens the billing address when its city is required', () => {
            const { wrapper } = mountForm(
                { email: 'jane@example.com', country: 'NL' as CountryCode },
                { isBillingInformationMandatory: false, alsoRequired: ['city'] },
            );

            expect(fieldRoot(wrapper, 'city').exists()).toBe(true);
        });

        it('opens the billing address when a part of it is required', () => {
            const { wrapper } = mountForm(
                { email: 'jane@example.com', country: 'NL' as CountryCode },
                { isBillingInformationMandatory: false, alsoRequired: ['addressLine1'] },
            );

            expect(fieldRoot(wrapper, 'address_line_1').exists()).toBe(true);
            expect(wrapper.text()).not.toContain('More billing details');
        });
    });

    describe('with the customer type for the buyer to pick', () => {
        const radios = (wrapper: ReturnType<typeof mountForm>['wrapper']) =>
            wrapper.findAll('input[type="radio"]');

        it('offers both types with neither picked, and asks nothing that belongs to one', () => {
            const { wrapper } = mountForm(
                { type: undefined, email: 'jane@example.com', country: 'NL' as CountryCode },
                { display: { customer_type: 'EDITABLE', customer_details: 'EDITABLE' } },
            );

            expect(wrapper.text()).toContain('An individual');
            expect(wrapper.text()).toContain('A company');
            expect(
                radios(wrapper).map((radio) => (radio.element as HTMLInputElement).checked),
            ).toStrictEqual([false, false]);
            expect(fieldRoot(wrapper, 'legal_name').exists()).toBe(false);
            expect(fieldRoot(wrapper, 'first_name').exists()).toBe(false);
        });

        it("asks for the company's details once the buyer picks a company", async () => {
            const { wrapper, checkoutForm } = mountForm(
                { type: undefined, email: 'jane@example.com', country: 'NL' as CountryCode },
                { display: { customer_type: 'EDITABLE', customer_details: 'EDITABLE' } },
            );

            await radios(wrapper)[1].setValue();

            expect(checkoutForm.form.value.type).toBe('ORGANIZATION');
            expect(fieldRoot(wrapper, 'legal_name').exists()).toBe(true);
        });

        it('shows a type it may not change as text, without the choice', () => {
            const { wrapper } = mountForm(
                { type: 'ORGANIZATION', email: 'jane@example.com', country: 'NL' as CountryCode },
                {
                    display: {
                        customer_type: 'READ_ONLY',
                        customer_details: 'HIDDEN',
                        tax_ids: 'HIDDEN',
                    },
                    isTypeLocked: true,
                },
            );

            expect(wrapper.text()).toContain('A company');
            expect(radios(wrapper)).toHaveLength(0);
        });

        it('shows neither the choice nor the type when the type is hidden', () => {
            const { wrapper } = mountForm(
                { type: 'ORGANIZATION', email: 'jane@example.com', country: 'NL' as CountryCode },
                { display: { customer_type: 'HIDDEN' }, isTypeLocked: true },
            );

            expect(wrapper.text()).not.toContain('A company');
            expect(radios(wrapper)).toHaveLength(0);
        });
    });

    describe('with the type locked', () => {
        it('hides the switch and keeps the company fields of an organization', () => {
            const { wrapper } = mountForm(
                { type: 'ORGANIZATION', email: 'jane@example.com', country: 'NL' as CountryCode },
                { isTypeLocked: true },
            );

            expect(wrapper.text()).not.toContain('Company purchase');
            expect(fieldRoot(wrapper, 'legal_name').exists()).toBe(true);
        });

        it('shows no empty section for an individual with nothing to show', () => {
            const { wrapper } = mountForm(
                { email: 'jane@example.com', country: 'NL' as CountryCode },
                { isTypeLocked: true },
            );

            expect(wrapper.text()).not.toContain('Company purchase');
            expect(wrapper.findAll('section')).toHaveLength(1);
        });
    });
});
