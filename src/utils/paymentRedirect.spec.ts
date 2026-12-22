import {
    PAYMENT_ACCEPTOR_ID_QUERY_STRING,
    clearPaymentRedirectParams,
    createReturnUrl,
    hasPaymentRedirectReturn,
    readAdyenRedirectReturn,
    readReturnPaymentAcceptorId,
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
            expect(hasPaymentRedirectReturn('AUTHORIZE')).toBe(expected);
        });

        it.each([
            ['the intent it was sent away for', 'TOKENIZE', 'TOKENIZE', true],
            ['another element on the page', 'AUTHORIZE', 'TOKENIZE', false],
            ['a return that names no intent, as an older version wrote', '', 'TOKENIZE', true],
            [
                'an intent this version does not know, which it leaves alone',
                'LATER',
                'TOKENIZE',
                false,
            ],
        ])('answers %s', (_, inUrl, asked, expected) => {
            visit(
                `?payment_acceptor_id=paya_1&redirectResult=abc${inUrl ? `&solvimon_intent=${inUrl}` : ''}`,
            );

            expect(hasPaymentRedirectReturn(asked as 'TOKENIZE')).toBe(expected);
        });
    });

    describe('a return another element on the page is waiting for', () => {
        it('is left alone by an Adyen form that does something else', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc&solvimon_intent=TOKENIZE');

            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toBeUndefined();
            expect(readAdyenRedirectReturn('paya_1', 'TOKENIZE')).toEqual({
                kind: 'RESULT',
                redirectResult: 'abc',
            });
        });

        it('is left alone by a Stripe form that does something else', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&setup_intent_client_secret=${SETI_SECRET}&solvimon_intent=TOKENIZE`,
            );

            expect(readStripeRedirectReturn('paya_1', 'AUTHORIZE')).toBeUndefined();
            expect(readStripeRedirectReturn('paya_1', 'TOKENIZE')).toMatchObject({
                intent: 'SETUP',
            });
        });

        it('is taken by either where a version before this one wrote it', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc');

            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toMatchObject({
                kind: 'RESULT',
            });
            expect(readAdyenRedirectReturn('paya_1', 'TOKENIZE')).toMatchObject({
                kind: 'RESULT',
            });
        });
    });

    describe('readAdyenRedirectReturn', () => {
        it('returns the result addressed to this acceptor, as the address decoded it', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=X6XtfGC3%21H4sI%2B%2F_-.%3D');
            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({
                kind: 'RESULT',
                redirectResult: 'X6XtfGC3!H4sI+/_-.=',
            });
        });

        it('leaves another acceptor its own return', () => {
            visit('?payment_acceptor_id=paya_2&redirectResult=abc');
            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toBeUndefined();
        });

        it('says when the return names no acceptor', () => {
            visit('?redirectResult=abc');
            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({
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
            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({ kind: 'INVALID' });
        });

        it('finds nothing without a redirect result', () => {
            visit('?payment_acceptor_id=paya_1');
            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toBeUndefined();
        });
    });

    describe('readStripeRedirectReturn', () => {
        it('reads a payment intent return', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=${PI_SECRET}`,
            );
            expect(readStripeRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({
                redirectStatus: 'succeeded',
                intent: 'PAYMENT',
                clientSecret: PI_SECRET,
            });
        });

        it('reads a setup intent return', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=failed&setup_intent_client_secret=${SETI_SECRET}`,
            );
            expect(readStripeRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({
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
            expect(readStripeRedirectReturn('paya_1', 'AUTHORIZE')).toBeUndefined();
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

            expect(readAdyenRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({
                kind: 'RESULT',
                redirectResult: 'abc',
            });
            expect(readAdyenRedirectReturn('paya_2', 'AUTHORIZE')).toBeUndefined();
        });

        it('gives a Stripe return to the acceptor it was sent for, and to no other', () => {
            visit(
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=${PI_SECRET}`,
            );

            expect(readStripeRedirectReturn('paya_1', 'AUTHORIZE')).toEqual({
                redirectStatus: 'succeeded',
                intent: 'PAYMENT',
                clientSecret: PI_SECRET,
            });
            expect(readStripeRedirectReturn('paya_2', 'AUTHORIZE')).toBeUndefined();
        });

        it('leaves an Adyen return alone for a Stripe form, and the other way about', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc');

            expect(readStripeRedirectReturn('paya_1', 'AUTHORIZE')).toBeUndefined();
        });
    });

    describe('readReturnPaymentAcceptorId', () => {
        it.each([
            ['an Adyen return', '?payment_acceptor_id=paya_1&redirectResult=abc', 'paya_1'],
            [
                'a Stripe return',
                `?payment_acceptor_id=paya_1&redirect_status=succeeded&payment_intent_client_secret=${PI_SECRET}`,
                'paya_1',
            ],
            [
                // Held off for a form that would never answer, the others would never speak again.
                'a status no form would act on, which names nobody',
                '?payment_acceptor_id=paya_1&redirect_status=succeeded',
                undefined,
            ],
            [
                'a result that is not the shape a gateway sends, which names nobody',
                '?payment_acceptor_id=paya_1&redirectResult=not%20a%20result',
                'paya_1',
            ],
            ['no return at all', '', undefined],
        ])('names the acceptor of %s', (_, search, expected) => {
            visit(search);

            expect(readReturnPaymentAcceptorId('AUTHORIZE')).toBe(expected);
        });

        it('leaves a return sent for another element on the page alone', () => {
            visit('?payment_acceptor_id=paya_1&redirectResult=abc&solvimon_intent=TOKENIZE');

            expect(readReturnPaymentAcceptorId('AUTHORIZE')).toBeUndefined();
            expect(readReturnPaymentAcceptorId('TOKENIZE')).toBe('paya_1');
        });
    });

    describe('clearPaymentRedirectParams', () => {
        it('takes every redirect parameter out and keeps the rest', () => {
            visit(
                `?coupon_code=SAVE&payment_acceptor_id=paya_1&solvimon_intent=TOKENIZE&redirectResult=abc&redirect_status=succeeded&payment_intent=pi_1&payment_intent_client_secret=${PI_SECRET}&setup_intent=seti_1&setup_intent_client_secret=${SETI_SECRET}#plans`,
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

    describe('createReturnUrl', () => {
        let originalLocation: Location;

        beforeEach(() => {
            // Save original location
            originalLocation = window.location;
            // Mock window.location.href using defineProperty
            Object.defineProperty(window, 'location', {
                writable: true,
                value: { ...window.location, href: 'https://example.com/checkout' },
            });
        });

        afterEach(() => {
            // Restore original location
            Object.defineProperty(window, 'location', {
                writable: true,
                value: originalLocation,
            });
        });

        it('names what the customer was sent away for, so another element leaves it alone', () => {
            const result = createReturnUrl({
                paymentAcceptorId: 'paya_123',
                intent: 'TOKENIZE',
            });

            expect(new URL(result).searchParams.get('solvimon_intent')).toBe('TOKENIZE');
        });

        // Nothing about where a gateway sends the customer back to is configured or assumed: a
        // merchant's own site, a portal on a domain of theirs and a page on solvimon.com all get
        // the page they are on.
        it('sends the customer back to the page the element is on, on any origin', () => {
            Object.defineProperty(window, 'location', {
                writable: true,
                value: { ...window.location, href: 'https://shop.merchant.example/cart' },
            });

            const url = new URL(
                createReturnUrl({ paymentAcceptorId: 'paya_123', intent: 'AUTHORIZE' }),
            );

            expect(url.origin).toBe('https://shop.merchant.example');
            expect(url.pathname).toBe('/cart');
        });

        it('should create return URL with payment acceptor ID', () => {
            const result = createReturnUrl({
                paymentAcceptorId: 'paya_123',
                intent: 'AUTHORIZE',
            });

            const url = new URL(result);
            expect(url.searchParams.get(PAYMENT_ACCEPTOR_ID_QUERY_STRING)).toBe('paya_123');
        });

        it('should use provided redirect URL', () => {
            const result = createReturnUrl({
                paymentAcceptorId: 'paya_123',
                intent: 'AUTHORIZE',
                redirectUrl: 'https://custom.com/payment',
            });

            const url = new URL(result);
            expect(url.origin).toBe('https://custom.com');
            expect(url.pathname).toBe('/payment');
            expect(url.searchParams.get(PAYMENT_ACCEPTOR_ID_QUERY_STRING)).toBe('paya_123');
        });

        it('should preserve existing query parameters', () => {
            const result = createReturnUrl({
                paymentAcceptorId: 'paya_123',
                intent: 'AUTHORIZE',
                redirectUrl: 'https://example.com/checkout?existing=param',
            });

            const url = new URL(result);
            expect(url.searchParams.get('existing')).toBe('param');
            expect(url.searchParams.get(PAYMENT_ACCEPTOR_ID_QUERY_STRING)).toBe('paya_123');
        });

        it('should override existing payment acceptor ID if present', () => {
            const result = createReturnUrl({
                paymentAcceptorId: 'paya_new',
                intent: 'AUTHORIZE',
                redirectUrl: 'https://example.com/checkout?payment_acceptor_id=paya_old',
            });

            const url = new URL(result);
            expect(url.searchParams.get(PAYMENT_ACCEPTOR_ID_QUERY_STRING)).toBe('paya_new');
        });
    });
});
