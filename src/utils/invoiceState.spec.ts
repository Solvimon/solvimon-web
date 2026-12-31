import type { Invoice } from '@solvimon/solvimon-types';
import {
    getInvoiceTimezone,
    isCreditInvoice,
    isInvoiceDownloadable,
    isInvoicePaid,
    isInvoicePayable,
} from './invoiceState';

describe('isCreditInvoice', () => {
    it.each([
        ['CREDIT', true],
        ['ONE_OFF_CREDIT', true],
        ['EXTERNAL_CREDIT', true],
        ['STANDARD', false],
        ['ONE_OFF', false],
        ['EXTERNAL', false],
        [undefined, false],
    ])('tells whether type %s is a credit note: %s', (type, isCredit) => {
        expect(isCreditInvoice({ type } as Invoice)).toBe(isCredit);
    });
});

describe('isInvoiceDownloadable', () => {
    it.each([
        ['an external invoice with its original file', 'EXTERNAL'],
        ['an external credit note with its original file', 'EXTERNAL_CREDIT'],
    ])('offers %s', (_, type) => {
        const invoice = { type, external: { document_id: 'docu_1' } } as unknown as Invoice;

        expect(isInvoiceDownloadable(invoice)).toBe(true);
    });

    it.each([
        ['an external invoice without a file', { type: 'EXTERNAL', external: {} }],
        [
            'an external invoice with a null file',
            { type: 'EXTERNAL', external: { document_id: null } },
        ],
        ['an external invoice without source fields', { type: 'EXTERNAL' }],
        ['an external credit note without a file', { type: 'EXTERNAL_CREDIT', external: {} }],
        ['an external credit note without source fields', { type: 'EXTERNAL_CREDIT' }],
    ])('does not offer %s', (_, invoice) => {
        expect(isInvoiceDownloadable(invoice as unknown as Invoice)).toBe(false);
    });

    it.each(['STANDARD', 'ONE_OFF', 'CREDIT', 'ONE_OFF_CREDIT', undefined])(
        'offers an invoice of type %s, which the API makes the PDF of',
        (type) => {
            expect(isInvoiceDownloadable({ type } as Invoice)).toBe(true);
        },
    );
});

describe('isInvoicePaid', () => {
    it.each([
        ['PAID', true],
        ['OVERPAID', true],
        ['UNPAID', false],
        ['PARTIALLY_PAID', false],
        [null, false],
        [undefined, false],
    ] as const)('treats a payment status of %s as paid: %s', (payment_status, paid) => {
        expect(isInvoicePaid({ payment_status })).toBe(paid);
    });

    it('treats an invoice flagged as paid as paid whatever its payment status', () => {
        expect(isInvoicePaid({ paid: true, payment_status: 'UNPAID' })).toBe(true);
    });
});

describe('isInvoicePayable', () => {
    const payable = {
        status: 'FINAL',
        type: 'STANDARD',
        paid: false,
        payment_status: 'UNPAID',
        open_invoice_amount: { quantity: '20.00', currency: 'EUR' },
    } as Invoice;

    it('is payable when final, unpaid and with an amount left open', () => {
        expect(isInvoicePayable(payable)).toBe(true);
    });

    it('is payable for a one-off invoice and for one without a type', () => {
        expect(isInvoicePayable({ ...payable, type: 'ONE_OFF' })).toBe(true);
        expect(isInvoicePayable({ ...payable, type: undefined } as unknown as Invoice)).toBe(true);
    });

    it.each(['DRAFT', 'OPEN', 'EMPTY', 'VOID'] as const)('is not payable when %s', (status) => {
        expect(isInvoicePayable({ ...payable, status })).toBe(false);
    });

    it.each(['CREDIT', 'ONE_OFF_CREDIT'] as const)('is not payable for a %s note', (type) => {
        expect(isInvoicePayable({ ...payable, type })).toBe(false);
    });

    it.each([
        ['an unpaid external invoice', { type: 'EXTERNAL' }],
        [
            'a partly paid external invoice',
            {
                type: 'EXTERNAL',
                payment_status: 'PARTIALLY_PAID',
                open_invoice_amount: { quantity: '184.00', currency: 'EUR' },
            },
        ],
        ['an external credit note', { type: 'EXTERNAL_CREDIT' }],
    ])('is not payable for %s', (_, overrides) => {
        expect(isInvoicePayable({ ...payable, ...overrides } as Invoice)).toBe(false);
    });

    it.each(['0.00', '-5.00'])('is not payable with %s left open', (quantity) => {
        expect(
            isInvoicePayable({ ...payable, open_invoice_amount: { quantity, currency: 'EUR' } }),
        ).toBe(false);
    });

    it('is not payable once paid, whichever field says so', () => {
        expect(isInvoicePayable({ ...payable, paid: true })).toBe(false);
        expect(isInvoicePayable({ ...payable, paid: null, payment_status: 'PAID' })).toBe(false);
        expect(isInvoicePayable({ ...payable, paid: null, payment_status: 'OVERPAID' })).toBe(
            false,
        );
    });

    it('is still payable when only part of it was paid', () => {
        expect(isInvoicePayable({ ...payable, payment_status: 'PARTIALLY_PAID' })).toBe(true);
    });
});

describe('getInvoiceTimezone', () => {
    it("prefers the invoice's own timezone over the customer's", () => {
        expect(
            getInvoiceTimezone({
                timezone: 'America/New_York',
                customer: { timezone: 'Europe/Amsterdam' },
            } as Invoice),
        ).toBe('America/New_York');
    });

    it("falls back to the customer's timezone when the invoice has none", () => {
        expect(
            getInvoiceTimezone({
                customer: { timezone: 'Europe/Amsterdam' },
            } as Invoice),
        ).toBe('Europe/Amsterdam');
    });
});
