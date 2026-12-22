import { toAddress, toRecipientFormState } from './shippingAddress';

describe('toAddress', () => {
    it('leaves out the lines the API sends as null', () => {
        expect(
            toAddress({
                line1: 'Damrak 1',
                line2: null,
                city: 'Amsterdam',
                postal_code: '1012 LG',
                state: null,
                country: 'NL',
            }),
        ).toEqual({
            line1: 'Damrak 1',
            line2: undefined,
            city: 'Amsterdam',
            postal_code: '1012 LG',
            state: undefined,
            country: 'NL',
        });
    });
});

describe('toRecipientFormState', () => {
    const customer = { type: 'ORGANIZATION', email: 'buyer@example.com', country: 'NL' } as const;
    const address = { line1: 'Damrak 1', city: 'Amsterdam', country: 'DE' };

    it('ships to the recipient where the address names one', () => {
        expect(
            toRecipientFormState(
                {
                    recipient: {
                        type: 'INDIVIDUAL',
                        email: 'recipient@example.com',
                        individual: { name: { first_name: 'Ada', last_name: 'Lovelace' } },
                    },
                    address,
                },
                customer,
            ),
        ).toMatchObject({
            type: 'INDIVIDUAL',
            email: 'recipient@example.com',
            shippingFirstName: 'Ada',
            shippingLastName: 'Lovelace',
            country: 'DE',
            shippingCountry: 'DE',
        });
    });

    it('falls back to the customer where the address says nothing', () => {
        expect(toRecipientFormState({ address }, customer)).toMatchObject({
            type: 'ORGANIZATION',
            email: 'buyer@example.com',
        });
    });

    it("keeps the customer's country where the stored one is not a country this build knows", () => {
        expect(
            toRecipientFormState({ address: { ...address, country: 'XX' } }, customer),
        ).toMatchObject({ country: 'NL', shippingCountry: 'NL' });
    });
});
