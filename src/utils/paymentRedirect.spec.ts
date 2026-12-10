import {
    clearPaymentRedirectParams,
    hasPaymentRedirectReturn,
    readAdyenRedirectReturn,
    readStripeRedirectReturn,
} from './paymentRedirect';

const PI_SECRET = 'pi_3Abc123_secret_Xyz789';
const SETI_SECRET = 'seti_1Def456_secret_Uvw012';

function visit(search: string) {
    window.history.replaceState(null, '', `/checkout${search}`);
}

describe('paymentRedirect', () => {
    afterEach(() => visit(''));

    describe('hasPaymentRedirectReturn', () => {
        it.each([
            ['?payment_acceptor_id=paya_1&redirectResult=abc', true],
            ['?payment_acceptor_id=paya_1&redirect_status=succeeded', true],
            ['?payment_acceptor_id=paya_1', false],
            ['?redirectResult=abc', false],
            ['', false],
        ])('reads %s as %s', (search, expected) => {
            visit(search);
            expect(hasPaymentRedirectReturn()).toBe(expected);
        });

        it.each([
            ['the intent it was sent away for', 'TOKENIZE', 'TOKENIZE', true],
            ['another element on the page', 'AUTHORIZE', 'TOKENIZE', false],
            ['a return that names no intent, as an older version wrote', '', 'TOKENIZE', true],
            ['an intent this version does not know', 'SOMETHING_ELSE', 'TOKENIZE', true],
        ])('answers %s', (_, inUrl, asked, expected) => {
            visit(
                `?payment_acceptor_id=paya_1&redirectResult=abc${inUrl ? `&solvimon_intent=${inUrl}` : ''}`,
            );

            expect(hasPaymentRedirectReturn(asked as 'TOKENIZE')).toBe(expected);
        });

        it('answers a caller that does not care which intent it was', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc&solvimon_intent=AUTHORIZE');

            expect(hasPaymentRedirectReturn()).toBe(true);
        });
    });

    describe('clearPaymentRedirectParams', () => {
        it('takes the intent out of the address along with the rest', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc&solvimon_intent=TOKENIZE&keep=1');

            clearPaymentRedirectParams();

            const params = new URLSearchParams(window.location.search);
            expect(params.get('solvimon_intent')).toBeNull();
            expect(params.get('payment_acceptor_id')).toBeNull();
            expect(params.get('keep')).toBe('1');
        });
    });

    describe('readAdyenRedirectReturn', () => {
        it('returns the result addressed to this acceptor, as the address decoded it', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=X6XtfGC3%21H4sI%2B%2F_-.%3D');
            expect(readAdyenRedirectReturn('paya_1')).toEqual({
                kind: 'RESULT',
                redirectResult: 'X6XtfGC3!H4sI+/_-.=',
            });
        });

        it('leaves another acceptor its own return', () => {
            visit('?payment_acceptor_id=paya_2&redirectResult=abc');
            expect(readAdyenRedirectReturn('paya_1')).toBeUndefined();
        });

        it('says when the return names no acceptor', () => {
            visit('?redirectResult=abc');
            expect(readAdyenRedirectReturn('paya_1')).toEqual({
                kind: 'MISSING_PAYMENT_ACCEPTOR',
            });
        });

        it.each([
            ['a b'],
            ['a\u0000b'],
            ['x'.repeat(16385)],
            ['%'],
            ['Ab%2Bc'],
            ['<script>alert(1)</script>'],
            ['"quoted"'],
        ])('turns down a result no gateway sends: %#', (value) => {
            visit(`?payment_acceptor_id=paya_1&redirectResult=${encodeURIComponent(value)}`);
            expect(readAdyenRedirectReturn('paya_1')).toEqual({ kind: 'INVALID' });
        });

        it('finds nothing without a redirect result', () => {
            visit('?payment_acceptor_id=paya_1');
            expect(readAdyenRedirectReturn('paya_1')).toBeUndefined();
        });
    });

    describe('readStripeRedirectReturn', () => {
        it('reads a payment intent return', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=${PI_SECRET}`,
            );
            expect(readStripeRedirectReturn('paya_1')).toEqual({
                redirectStatus: 'succeeded',
                intent: 'PAYMENT',
                clientSecret: PI_SECRET,
            });
        });

        it('reads a setup intent return', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=failed&setup_intent_client_secret=${SETI_SECRET}`,
            );
            expect(readStripeRedirectReturn('paya_1')).toEqual({
                redirectStatus: 'failed',
                intent: 'SETUP',
                clientSecret: SETI_SECRET,
            });
        });

        it.each([
            [
                'another acceptor',
                `?payment_acceptor_id=paya_2&redirect_status=succeeded&payment_intent_client_secret=${PI_SECRET}`,
            ],
            [
                'a malformed secret',
                '?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=pi_1%2F..',
            ],
            [
                'a setup secret posing as a payment one',
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=${SETI_SECRET}`,
            ],
            [
                'a malformed status',
                `?payment_acceptor_id=paya_1&redirect_status=%3Cb%3E&payment_intent_client_secret=${PI_SECRET}`,
            ],
            ['no secret', '?payment_acceptor_id=paya_1&redirect_status=succeeded'],
        ])('finds nothing for %s', (_, search) => {
            visit(search);
            expect(readStripeRedirectReturn('paya_1')).toBeUndefined();
        });
    });

    describe('two payment embeds on one page', () => {
        /**
         * Both readers take the acceptor the form belongs to, and the return carries the acceptor
         * it was sent for. Two embeds therefore read the same address and only one of them finds
         * its own return there, which is what keeps them from confirming each other's payment.
         */
        it('gives an Adyen return to the acceptor it was sent for, and to no other', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc');

            expect(readAdyenRedirectReturn('paya_1')).toEqual({
                kind: 'RESULT',
                redirectResult: 'abc',
            });
            expect(readAdyenRedirectReturn('paya_2')).toBeUndefined();
        });

        it('gives a Stripe return to the acceptor it was sent for, and to no other', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=${PI_SECRET}`,
            );

            expect(readStripeRedirectReturn('paya_1')).toEqual({
                redirectStatus: 'succeeded',
                intent: 'PAYMENT',
                clientSecret: PI_SECRET,
            });
            expect(readStripeRedirectReturn('paya_2')).toBeUndefined();
        });

        it('leaves an Adyen return alone for a Stripe form, and the other way about', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc');

            expect(readStripeRedirectReturn('paya_1')).toBeUndefined();
        });
    });

    describe('clearPaymentRedirectParams', () => {
        it('takes every redirect parameter out and keeps the rest', () => {
            visit(
                `?coupon_code=SAVE&payment_acceptor_id=paya_1&redirectResult=abc&redirect_status=succeeded&payment_intent=pi_1&payment_intent_client_secret=${PI_SECRET}&setup_intent=seti_1&setup_intent_client_secret=${SETI_SECRET}#plans`,
            );

            clearPaymentRedirectParams();

            expect(window.location.search).toBe('?coupon_code=SAVE');
            expect(window.location.hash).toBe('#plans');
            expect(window.location.pathname).toBe('/checkout');
        });

        it('leaves the history alone when there is nothing to clear', () => {
            visit('?coupon_code=SAVE');
            const replaceState = vi.spyOn(window.history, 'replaceState');

            clearPaymentRedirectParams();

            expect(replaceState).not.toHaveBeenCalled();
            replaceState.mockRestore();
        });
    });
});
