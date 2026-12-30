import { flushPromises, mount } from '@vue/test-utils';
import { computed, defineComponent } from 'vue';
import type {
    Customer,
    CustomerEditableField,
    CustomerScope,
    FormFieldError,
} from '@solvimon/solvimon-types';
import BillingInformationForm from './BillingInformationForm.vue';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

const { mockCheckTaxID, mockDispatch } = vi.hoisted(() => ({
    mockCheckTaxID: vi.fn(),
    mockDispatch: vi.fn(() => true),
}));

vi.mock('@/components/providers/HostElementProvider/composables/useHostEvent', () => ({
    useHostEvent: () => ({
        dispatch: mockDispatch,
        componentName: 'solvimon-billing-information-form',
    }),
}));

vi.mock('@/services/customer', () => ({
    createCustomerService: () => ({ checkTaxID: mockCheckTaxID }),
}));

vi.mock('@solvimon/solvimon-ui', async () => {
    const { createSolvimonUiMock } = await import('@/test-utils/solvimonUiMock');
    return createSolvimonUiMock({
        CountrySelect: defineComponent({
            name: 'CountrySelectStub',
            props: { singleModelValue: String, label: String, error: [String, Array] },
            emits: ['update:singleModelValue'],
            template: `<input data-testid="country" :value="singleModelValue"
                @input="$emit('update:singleModelValue', $event.target.value)" />`,
        }),
        ErrorNotification: defineComponent({
            name: 'ErrorNotificationStub',
            props: { title: String },
            template: '<div role="alert">{{ title }}</div>',
        }),
    });
});

const individual = {
    id: 'cus_123',
    email: 'billing@example.com',
    type: 'INDIVIDUAL',
    individual: {
        name: { first_name: 'John', last_name: 'Doe' },
        residential_address: {
            line1: 'Main street 1',
            postal_code: '1000AA',
            city: 'Amsterdam',
            country: 'NL',
        },
    },
} as unknown as Customer;

const POSTAL_CODES: Record<string, string> = {
    NL: '1000 AA',
    CA: 'K1A 0B1',
    US: '12345',
    AU: '2000',
};

const organization = (taxIds: { id: string; type: string }[], country = 'NL') =>
    ({
        id: 'cus_123',
        email: 'billing@example.com',
        type: 'ORGANIZATION',
        organization: {
            legal_name: 'Acme',
            tax_ids: taxIds,
            registered_address: {
                line1: 'Main street 1',
                postal_code: POSTAL_CODES[country],
                city: 'Somewhere',
                state: 'ON',
                country,
            },
        },
    }) as unknown as Customer;

const mountForm = (customer: Customer, apiError?: FormFieldError) => {
    const updateCustomer = vi.fn(({ payload }: { payload: Partial<Customer> }) =>
        Promise.resolve({ ...customer, ...payload } as Customer),
    );

    const wrapper = mount(BillingInformationForm, {
        props: { customer, isLoading: false, updateCustomer, apiError },
    });

    return { wrapper, updateCustomer };
};

const emailInput = (wrapper: ReturnType<typeof mountForm>['wrapper']) =>
    wrapper.find('input[type="email"]');
const saveButton = (wrapper: ReturnType<typeof mountForm>['wrapper']) =>
    wrapper.find('button[type="submit"]');
const submit = async (wrapper: ReturnType<typeof mountForm>['wrapper']) => {
    await wrapper.find('form').trigger('submit');
    await flushPromises();
};

describe('BillingInformationForm', () => {
    beforeEach(() => {
        mockDispatch.mockClear();
    });

    describe('telling the host what was written', () => {
        it('says the details were stored once the API has them', async () => {
            const { wrapper } = mountForm(organization([]));

            await emailInput(wrapper).setValue('new@example.com');
            await submit(wrapper);

            expect(mockDispatch).toHaveBeenCalledWith('solvimon-billing-information-saved', {
                componentName: 'solvimon-billing-information-form',
                customerId: 'cus_123',
                changed: true,
            });
        });

        it('says a submit that found nothing to store changed nothing', async () => {
            const { wrapper, updateCustomer } = mountForm(organization([]));

            await submit(wrapper);

            // A host refreshing on every submit is as wrong as one that never hears about a write.
            expect(updateCustomer).not.toHaveBeenCalled();
            expect(mockDispatch).toHaveBeenCalledWith('solvimon-billing-information-saved', {
                componentName: 'solvimon-billing-information-form',
                customerId: 'cus_123',
                changed: false,
            });
        });

        it('says nothing when the form refuses the details, so nothing was sent', async () => {
            const { wrapper } = mountForm(organization([]));

            await emailInput(wrapper).setValue('not-an-email');
            await submit(wrapper);

            expect(mockDispatch).not.toHaveBeenCalled();
        });
    });

    describe('a new customer from the parent', () => {
        it('keeps unsaved edits when the parent passes an equal customer object', async () => {
            const { wrapper } = mountForm(individual);

            await emailInput(wrapper).setValue('edited@example.com');
            await wrapper.setProps({ customer: structuredClone(individual) });

            expect((emailInput(wrapper).element as HTMLInputElement).value).toBe(
                'edited@example.com',
            );
            expect(saveButton(wrapper).attributes('disabled')).toBeUndefined();
        });

        it('shows a changed customer when there are no unsaved edits', async () => {
            const { wrapper } = mountForm(individual);

            await wrapper.setProps({ customer: { ...individual, email: 'new@example.com' } });

            expect((emailInput(wrapper).element as HTMLInputElement).value).toBe('new@example.com');
        });
    });

    describe('country rules', () => {
        it('does not save a US address without line 1 and postal code', async () => {
            const { wrapper, updateCustomer } = mountForm(individual);

            await wrapper.find('[data-testid="country"]').setValue('US');
            await wrapper.find('input[name="address_line_1"]').setValue('');
            await wrapper.find('input[name="postal_code"]').setValue('');
            await submit(wrapper);

            expect(updateCustomer).not.toHaveBeenCalled();
        });

        it('does not save a Canadian address without a state', async () => {
            const { wrapper, updateCustomer } = mountForm(individual);

            await wrapper.find('[data-testid="country"]').setValue('CA');
            await submit(wrapper);

            expect(updateCustomer).not.toHaveBeenCalled();
        });

        it('does not save a postal code in another format than the country uses', async () => {
            const { wrapper, updateCustomer } = mountForm(individual);

            await wrapper.find('input[name="postal_code"]').setValue('12345');
            await submit(wrapper);

            expect(updateCustomer).not.toHaveBeenCalled();
            expect(wrapper.text()).toContain('Enter a postal code in the format of this country');
        });

        it('saves an email change while the stored postal code does not fit the country', async () => {
            const { wrapper, updateCustomer } = mountForm({
                ...individual,
                individual: {
                    name: { first_name: 'John', last_name: 'Doe' },
                    residential_address: {
                        line1: 'Main street 1',
                        postal_code: '12345',
                        country: 'NL',
                    },
                },
            } as unknown as Customer);

            await emailInput(wrapper).setValue('edited@example.com');
            await submit(wrapper);

            expect(updateCustomer).toHaveBeenCalledOnce();
        });

        it('saves a Canadian address once the state is filled in', async () => {
            const { wrapper, updateCustomer } = mountForm(individual);

            await wrapper.find('[data-testid="country"]').setValue('CA');
            await wrapper.find('input[name="postal_code"]').setValue('K1A 0B1');
            await wrapper.find('input[name="state"]').setValue('ON');
            await submit(wrapper);

            expect(updateCustomer).toHaveBeenCalledOnce();
        });
    });

    describe('organisations', () => {
        it('does not save without a legal name', async () => {
            const { wrapper, updateCustomer } = mountForm(
                organization([{ id: 'NL123456789B01', type: 'GENERIC_TAX_ID' }]),
            );

            await wrapper.find('input[name="legal_name"]').setValue('');
            await submit(wrapper);

            expect(updateCustomer).not.toHaveBeenCalled();
        });

        it('checks the VAT number with VIES on request', async () => {
            mockCheckTaxID.mockResolvedValue({
                data: [{ validation_date: '', source: 'VIES', valid: 'VALID' }],
            });
            const { wrapper } = mountForm(
                organization([{ id: 'NL863950310B01', type: 'GENERIC_TAX_ID' }]),
            );

            await wrapper.find('[data-testid="input-vat_number"] button').trigger('click');
            await flushPromises();

            expect(mockCheckTaxID).toHaveBeenCalledOnce();
        });

        it('does not save VAT number NL123', async () => {
            const { wrapper, updateCustomer } = mountForm(
                organization([{ id: 'NL123456789B01', type: 'GENERIC_TAX_ID' }]),
            );

            await wrapper.find('input[name="vat_number"]').setValue('NL123');
            await submit(wrapper);

            expect(updateCustomer).not.toHaveBeenCalled();
        });

        it('shows the emptied VAT number as saved after the API accepts it', async () => {
            const { wrapper, updateCustomer } = mountForm(
                organization([{ id: 'NL123456789B01', type: 'GENERIC_TAX_ID' }]),
            );

            await wrapper.find('input[name="vat_number"]').setValue('');
            await submit(wrapper);

            expect(updateCustomer.mock.calls[0][0].payload).toMatchObject({
                organization: { tax_ids: [] },
            });
            expect(
                (wrapper.find('input[name="vat_number"]').element as HTMLInputElement).value,
            ).toBe('');
            expect(saveButton(wrapper).attributes('disabled')).toBeDefined();
        });

        it.each(['NL', 'CA', 'US'])(
            'saves an email change for a %s customer with a stored EU VAT number',
            async (country) => {
                const { wrapper, updateCustomer } = mountForm(
                    organization([{ id: 'NL123456789B01', type: 'GENERIC_TAX_ID' }], country),
                );

                await emailInput(wrapper).setValue('edited@example.com');
                await submit(wrapper);

                expect(updateCustomer).toHaveBeenCalledOnce();
            },
        );

        it('still refuses a malformed VAT number typed in this edit', async () => {
            const { wrapper, updateCustomer } = mountForm(
                organization([{ id: '123456789RT0001', type: 'CA_GST_HST' }], 'CA'),
            );

            await wrapper.find('input[name="vat_number"]').setValue('NL123');
            await submit(wrapper);

            expect(updateCustomer).not.toHaveBeenCalled();
            expect(wrapper.text()).toContain('Invalid tax ID');
        });

        // The `taxId` rule only knows EU/UK/CH/NO formats, but the API stores CA, AU and generic
        // tax ids too: a stored one must not stop a save.
        it.each([
            ['CA', { id: '123456789RT0001', type: 'CA_GST_HST' }],
            ['AU', { id: '51824753556', type: 'AU_GST' }],
            ['US', { id: '12-3456789', type: 'GENERIC_TAX_ID' }],
        ])(
            'saves an email change for a %s customer with a stored tax id',
            async (country, taxIdEntry) => {
                const { wrapper, updateCustomer } = mountForm(organization([taxIdEntry], country));

                await emailInput(wrapper).setValue('edited@example.com');
                await submit(wrapper);

                expect(updateCustomer).toHaveBeenCalledOnce();
            },
        );

        it('keeps the stored tax ids when only the email changes', async () => {
            const taxIds = [
                { id: 'NL123456789B01', type: 'GENERIC_TAX_ID' },
                { id: 'DE123456789', type: 'GENERIC_TAX_ID' },
            ];
            const { wrapper, updateCustomer } = mountForm(organization(taxIds));

            await emailInput(wrapper).setValue('edited@example.com');
            await submit(wrapper);

            const { payload } = updateCustomer.mock.calls[0][0];
            const sent = 'organization' in payload ? payload.organization?.tax_ids : undefined;
            expect(sent === undefined || sent.length === taxIds.length).toBe(true);
        });
    });

    describe('a VAT number the form does not show, as for a US company', () => {
        it('does not send one typed in before the country moved to the US', async () => {
            const { wrapper, updateCustomer } = mountForm(
                organization([{ id: 'NL123456789B01', type: 'GENERIC_TAX_ID' }]),
            );

            await wrapper.find('input[name="vat_number"]').setValue('garbage');
            await wrapper.find('[data-testid="country"]').setValue('US');
            await wrapper.find('input[name="postal_code"]').setValue('12345');
            await submit(wrapper);

            const { payload } = updateCustomer.mock.calls[0][0];
            expect('organization' in payload && payload.organization).not.toHaveProperty('tax_ids');
        });

        it('shows an API error about it as a generic one', () => {
            const { wrapper } = mountForm(
                organization([{ id: '12-3456789', type: 'GENERIC_TAX_ID' }], 'US'),
                { 'organization.tax_ids[0].id': 'Tax id is invalid' },
            );

            expect(wrapper.find('[role="alert"]').text()).toBe('Tax id is invalid');
        });
    });

    describe('API errors', () => {
        it('shows a tax id error on the VAT field', () => {
            const { wrapper } = mountForm(
                organization([{ id: 'NL123456789B01', type: 'GENERIC_TAX_ID' }]),
                { 'organization.tax_ids[0].id': 'Tax id is invalid' },
            );

            expect(wrapper.find('[role="alert"]').exists()).toBe(false);
            expect(wrapper.text()).toContain('Tax id is invalid');
        });

        it('shows a first name error for an individual', () => {
            const { wrapper } = mountForm(individual, {
                'individual.name.first_name': 'First name is required',
            });

            expect(wrapper.find('[role="alert"]').exists()).toBe(false);
            expect(wrapper.text()).toContain('First name is required');
        });

        it('shows a generic error in the notification', () => {
            const { wrapper } = mountForm(individual, { _generic: 'Internal server error' });

            expect(wrapper.find('[role="alert"]').text()).toBe('Internal server error');
        });

        it('renders an API message as text, not markup', () => {
            const { wrapper } = mountForm(individual, {
                email: '<img src="x" onerror="alert(1)">',
            });

            expect(wrapper.find('img').exists()).toBe(false);
            expect(wrapper.text()).toContain('<img src="x"');
        });
    });

    describe('submitting', () => {
        it('sends one PATCH while the first is still pending, and allows the next one after', async () => {
            let resolve: (customer: Customer) => void = () => {};
            const updateCustomer = vi.fn(() => new Promise<Customer>((done) => (resolve = done)));
            const wrapper = mount(BillingInformationForm, {
                props: { customer: individual, isLoading: false, updateCustomer },
            });

            await emailInput(wrapper).setValue('edited@example.com');
            await wrapper.find('form').trigger('submit');
            await flushPromises();
            await wrapper.find('form').trigger('submit');
            await flushPromises();

            expect(updateCustomer).toHaveBeenCalledOnce();

            resolve({ ...individual, email: 'edited@example.com' } as Customer);
            await flushPromises();
            await emailInput(wrapper).setValue('again@example.com');
            await submit(wrapper);

            expect(updateCustomer).toHaveBeenCalledTimes(2);
        });
    });
});

describe('BillingInformationForm for a customer without a billing address', () => {
    const withoutAddress = {
        id: 'cus_new',
        email: 'new@example.com',
        type: 'INDIVIDUAL',
        individual: { residential_address: { country: 'NL' } },
    } as unknown as Customer;

    it('lets them say they are a company, and saves them as one', async () => {
        const { wrapper, updateCustomer } = mountForm(withoutAddress);

        await wrapper.find('.sv-billing-form__company-toggle input').setValue(true);
        await wrapper.find('input[name="legal_name"]').setValue('Acme B.V.');
        await wrapper.find('input[name="address_line_1"]').setValue('Dam 1');
        await wrapper.find('input[name="postal_code"]').setValue('1012 JS');
        await wrapper.find('input[name="city"]').setValue('Amsterdam');
        await submit(wrapper);

        expect(updateCustomer.mock.calls[0][0].payload).toMatchObject({
            type: 'ORGANIZATION',
            organization: {
                legal_name: 'Acme B.V.',
                registered_address: { line1: 'Dam 1', country: 'NL' },
            },
        });
    });

    it('keeps the type of a customer who has a billing address', () => {
        const { wrapper } = mountForm(individual);

        expect(wrapper.find('.sv-billing-form__company-toggle').exists()).toBe(false);
    });
});

describe('BillingInformationForm address labels', () => {
    it('names every address field for assistive technology', () => {
        const wrapper = mount(BillingInformationForm, {
            props: { isLoading: false, updateCustomer: vi.fn() },
            global: { stubs: { CountrySelect: true } },
        });

        for (const [name, label] of [
            ['address_line_2', 'Address line 2'],
            ['postal_code', 'Postal code'],
            ['city', 'City'],
            ['state', 'State'],
        ]) {
            const input = wrapper.find(`[data-testid="input-${name}"] input`);
            const labelElement = wrapper.find(`label[for="${input.attributes('id')}"]`);
            expect(labelElement.text()).toContain(label);
        }
    });
});

describe('BillingInformationForm autofill', () => {
    it('names each field for browser autofill as a billing address', () => {
        const wrapper = mount(BillingInformationForm, {
            props: { isLoading: false, updateCustomer: vi.fn() },
            global: { stubs: { CountrySelect: true } },
        });
        const autocomplete = (name: string) =>
            wrapper.find(`[data-testid="input-${name}"] input`).attributes('autocomplete');

        expect(wrapper.find('input[type="email"]').attributes('autocomplete')).toBe('email');
        expect(autocomplete('address_line_1')).toBe('billing address-line1');
        expect(autocomplete('postal_code')).toBe('billing postal-code');
        expect(autocomplete('city')).toBe('billing address-level2');
        expect(autocomplete('state')).toBe('billing address-level1');
    });

    describe("the portal_url's scope", () => {
        const mountScoped = (
            customer: Customer,
            fields: CustomerEditableField[],
            grants: CustomerScope = {},
        ) => {
            const portalObject = createTestPortalObject();
            portalObject.customer.scope = {
                customer: { view: {}, edit: { fields }, ...grants },
            };
            return mount(BillingInformationForm, {
                props: { customer, isLoading: false, updateCustomer: vi.fn() },
                global: {
                    provide: { [PORTAL_INJECTION_KEY as symbol]: computed(() => portalObject) },
                },
            });
        };

        const isDisabled = (wrapper: ReturnType<typeof mountScoped>, name: string) =>
            wrapper.get(`input[name="${name}"]`).attributes('disabled') !== undefined;

        it('disables the controls for fields it may not change', () => {
            const wrapper = mountScoped(individual, [
                'individual.residential_address.line1',
                'individual.residential_address.line2',
                'individual.residential_address.postal_code',
                'individual.residential_address.city',
                'individual.residential_address.state',
                'individual.residential_address.country',
            ]);

            expect(isDisabled(wrapper, 'email')).toBe(true);
            expect(isDisabled(wrapper, 'first_name')).toBe(true);
            expect(isDisabled(wrapper, 'last_name')).toBe(true);
            expect(isDisabled(wrapper, 'address_line_1')).toBe(false);
            expect(isDisabled(wrapper, 'city')).toBe(false);
        });

        it('locks each control by its own field, not with the ones beside it', () => {
            const person = mountScoped(individual, [
                'individual.name.first_name',
                'individual.residential_address.city',
            ]);
            expect(isDisabled(person, 'first_name')).toBe(false);
            expect(isDisabled(person, 'last_name')).toBe(true);
            expect(isDisabled(person, 'city')).toBe(false);
            expect(isDisabled(person, 'postal_code')).toBe(true);

            const company = mountScoped(organization([]), ['organization.legal_name']);
            expect(isDisabled(company, 'legal_name')).toBe(false);
            expect(isDisabled(company, 'vat_number')).toBe(true);
        });

        it('offers the tax id check only when it is granted', () => {
            const offersCheck = (grants?: CustomerScope) =>
                mountScoped(organization([]), ['organization.tax_ids'], grants)
                    .findAll('button')
                    .some((button) => button.text() === 'Check');

            expect(offersCheck()).toBe(false);
            expect(offersCheck({ validate_tax_id: {} })).toBe(true);
        });

        it('does not call a locked field optional', () => {
            const wrapper = mountScoped(individual, ['email']);
            const input = wrapper.find('input[name="city"]');
            const label = wrapper.find(`label[for="${input.attributes('id')}"]`);
            expect(label.text()).toContain('City');
            expect(label.text()).not.toContain('optional');
        });
    });
});
