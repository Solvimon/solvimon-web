import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getApplePayAbsence, isApplePayMerchantValidationError } from './applePayAvailability';

type ApplePaySessionStub = { canMakePayments: () => boolean };

function setApplePaySession(session: ApplePaySessionStub | undefined) {
    if (session) {
        Object.defineProperty(globalThis, 'ApplePaySession', {
            value: session,
            configurable: true,
            writable: true,
        });
        return;
    }
    Reflect.deleteProperty(globalThis, 'ApplePaySession');
}

function setProtocol(protocol: string) {
    Object.defineProperty(window, 'location', {
        value: { ...window.location, protocol },
        configurable: true,
        writable: true,
    });
}

describe('getApplePayAbsence', () => {
    const { location } = window;

    beforeEach(() => setProtocol('https:'));

    afterEach(() => {
        Object.defineProperty(window, 'location', {
            value: location,
            configurable: true,
            writable: true,
        });
        setApplePaySession(undefined);
    });

    it('names a page that is not served over https, whatever the device can do', () => {
        setApplePaySession({ canMakePayments: () => true });
        setProtocol('http:');

        expect(getApplePayAbsence()).toBe('INSECURE_DOCUMENT');
    });

    it('names a browser without Apple Pay as the device it is', () => {
        setApplePaySession(undefined);

        expect(getApplePayAbsence()).toBe('DEVICE');
    });

    it('names a device that cannot pay as the device it is', () => {
        setApplePaySession({ canMakePayments: () => false });

        expect(getApplePayAbsence()).toBe('DEVICE');
    });

    it('treats a check that throws as the device, rather than as a misconfigured page', () => {
        setApplePaySession({
            canMakePayments: () => {
                throw new Error('blocked');
            },
        });

        expect(getApplePayAbsence()).toBe('DEVICE');
    });

    it('leaves the reason open where the page and the device are both fine', () => {
        setApplePaySession({ canMakePayments: () => true });

        expect(getApplePayAbsence()).toBe('UNKNOWN');
    });
});

describe('isApplePayMerchantValidationError', () => {
    it('recognises the error the gateway reports a failed merchant validation as', () => {
        const error = new Error('ApplePay - Something went wrong on ApplePayService');
        error.name = 'ERROR';

        expect(isApplePayMerchantValidationError(error)).toBe(true);
    });

    // The wording is the gateway's, matched on because nothing else distinguishes a domain it
    // refused. Read from the installed bundle rather than copied, so an upgrade that rewords it
    // fails here instead of quietly filing every unregistered domain under "something went wrong".
    it('matches the wording the installed gateway bundle still raises', () => {
        const bundle = readFileSync(
            resolve(
                process.cwd(),
                'node_modules/@adyen/adyen-web/dist/es/components/ApplePay/ApplePay.js',
            ),
            'utf8',
        );
        const raised = /onError:\w+=>\{[^}]*?new \w+\("ERROR","([^"]+)"/.exec(bundle)?.[1];

        expect(raised).toBe('ApplePay - Something went wrong on ApplePayService');
        expect(isApplePayMerchantValidationError(new Error(raised!))).toBe(true);
    });

    it('leaves every other Apple Pay error alone', () => {
        expect(isApplePayMerchantValidationError(new Error('ApplePay UI dismissed'))).toBe(false);
        expect(isApplePayMerchantValidationError(new Error('Apple Pay SDK failed to load'))).toBe(
            false,
        );
        expect(isApplePayMerchantValidationError('ApplePay - Something went wrong')).toBe(false);
        expect(isApplePayMerchantValidationError(undefined)).toBe(false);
    });
});
