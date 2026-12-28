import { readHostPage, readReturnUrl } from './hostPage';

describe('readReturnUrl', () => {
    it('resolves a relative URL against the page, which is what a host writing one means', () => {
        window.history.replaceState(null, '', '/checkout/start');

        expect(readReturnUrl('/checkout/done')).toBe('http://localhost:3000/checkout/done');
    });

    it('keeps an absolute URL as it is', () => {
        expect(readReturnUrl('https://shop.example/done?a=1')).toBe(
            'https://shop.example/done?a=1',
        );
    });

    it.each([['javascript:alert(1)'], ['file:///etc/passwd']])(
        'refuses "%s", which is nowhere to send a customer',
        (value) => {
            expect(() => readReturnUrl(value)).toThrow(/returnUrl must be http or https/);
        },
    );

    it('refuses what is no URL at all, rather than throwing inside a payment', () => {
        // Used instead of checked, this throws after the form has started submitting: an
        // unhandled rejection, nothing said to the host, and the form stuck.
        expect(() => readReturnUrl('http://')).toThrow(/returnUrl must be a URL/);
    });

    it('takes nothing as nothing, which leaves the page the element is on', () => {
        expect(readReturnUrl(undefined)).toBeUndefined();
    });
});

describe('readHostPage', () => {
    it('carries the return url through, and nothing else', () => {
        expect(readHostPage({ returnUrl: 'https://shop.test/back' })).toStrictEqual({
            returnUrl: 'https://shop.test/back',
        });
        expect(readHostPage({})).toStrictEqual({ returnUrl: undefined });
    });
});
