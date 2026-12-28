import type { Amount } from '@solvimon/solvimon-types';
import { getCurrencyDecimals, sumAmounts, toMinorUnitAmount } from './amount';

describe('toMinorUnitAmount', () => {
    it('should transform USD amount correctly', () => {
        const amount: Amount = { quantity: '10.50', currency: 'USD' };
        const result = toMinorUnitAmount(amount);
        expect(result.currency).toBe('USD');
        expect(result.value).toBe(1050);
    });

    it('should transform EUR amount correctly', () => {
        const amount: Amount = { quantity: '25.99', currency: 'EUR' };
        const result = toMinorUnitAmount(amount);
        expect(result.currency).toBe('EUR');
        expect(result.value).toBe(2599);
    });

    it('should handle amounts with more decimal places than the currency supports', () => {
        const amount: Amount = { quantity: '10.1234', currency: 'USD' };
        const result = toMinorUnitAmount(amount);
        expect(result.currency).toBe('USD');
        expect(result.value).toBe(1012);
    });

    it('should handle zero amount', () => {
        const amount: Amount = { quantity: '0', currency: 'USD' };
        const result = toMinorUnitAmount(amount);
        expect(result.currency).toBe('USD');
        expect(result.value).toBe(0);
    });

    it('should handle large amounts', () => {
        const amount: Amount = { quantity: '999999.99', currency: 'USD' };
        const result = toMinorUnitAmount(amount);
        expect(result.currency).toBe('USD');
        expect(result.value).toBe(99999999);
    });
});

describe('getCurrencyDecimals', () => {
    it.each([
        ['EUR', 2],
        ['JPY', 0],
        ['KWD', 3],
        ['BHD', 3],
    ])('counts %s in %i decimals', (currency, decimals) => {
        expect(getCurrencyDecimals(currency)).toBe(decimals);
    });

    it.each([undefined, '', 'coins'])('falls back to cents for %p', (currency) => {
        expect(getCurrencyDecimals(currency)).toBe(2);
    });
});

describe('sumAmounts', () => {
    const eur = (...quantities: string[]): Amount[] =>
        quantities.map((quantity) => ({ quantity, currency: 'EUR' }));

    it('adds tenths without floating-point drift', () => {
        expect(sumAmounts(eur('0.1', '0.2'), 'EUR').quantity).toBe('0.30');
    });

    it('keeps the decimals of the longest quantity', () => {
        expect(sumAmounts(eur('1.25', '0.0001'), 'EUR').quantity).toBe('1.2501');
    });

    it('pads a whole total to cents', () => {
        expect(sumAmounts(eur('2', '3'), 'EUR').quantity).toBe('5.00');
    });

    it('subtracts a negative quantity', () => {
        expect(sumAmounts(eur('100.00', '-30.00'), 'EUR').quantity).toBe('70.00');
    });

    it('skips a quantity that is not a number instead of totalling NaN', () => {
        expect(sumAmounts(eur('1.00', 'n/a', '2.00'), 'EUR').quantity).toBe('3.00');
    });

    it('totals an empty list to zero', () => {
        expect(sumAmounts([], 'EUR').quantity).toBe('0.00');
    });

    it('returns the currency it was given, not the one on the amounts', () => {
        expect(sumAmounts(eur('1.00'), 'JPY').currency).toBe('JPY');
    });
});
