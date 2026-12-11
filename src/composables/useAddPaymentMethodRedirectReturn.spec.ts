import { effectScope, nextTick, ref } from 'vue';
import { useAddPaymentMethodRedirectReturn } from './useAddPaymentMethodRedirectReturn';

const { redirectIntent } = vi.hoisted(() => ({ redirectIntent: { value: '' } }));

vi.mock('@/utils/paymentRedirect', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/utils/paymentRedirect')>()),
    hasPaymentRedirectReturn: (intent: string) => redirectIntent.value === intent,
}));

/** The composable registers an effect, which needs a scope outside a component. */
const inScope = <T>(run: () => T): T => {
    const scope = effectScope();
    const result = scope.run(run);

    if (result === undefined) throw new Error('the scope did not run');
    return result;
};

describe('useAddPaymentMethodRedirectReturn', () => {
    beforeEach(() => {
        redirectIntent.value = 'TOKENIZE';
    });

    it('opens the form the customer comes back to, and says it is confirming', () => {
        const open = vi.fn();

        const { isConfirming } = inScope(() => useAddPaymentMethodRedirectReturn({ open }));

        expect(open).toHaveBeenCalledOnce();
        expect(isConfirming.value).toBe(true);
    });

    it('opens nothing on a visit that is not a return', () => {
        redirectIntent.value = '';
        const open = vi.fn();

        const { isConfirming } = inScope(() => useAddPaymentMethodRedirectReturn({ open }));

        expect(open).not.toHaveBeenCalled();
        expect(isConfirming.value).toBe(false);
    });

    it('leaves a return sent for a payment to the element waiting for it', () => {
        redirectIntent.value = 'AUTHORIZE';
        const open = vi.fn();

        inScope(() => useAddPaymentMethodRedirectReturn({ open }));

        expect(open).not.toHaveBeenCalled();
    });

    it('waits for the screen to know, then opens once', async () => {
        const open = vi.fn();
        const canAdd = ref<boolean | undefined>(undefined);

        const { isConfirming } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open, when: () => canAdd.value }),
        );

        expect(open).not.toHaveBeenCalled();
        expect(isConfirming.value).toBe(false);

        canAdd.value = true;
        await nextTick();

        expect(open).toHaveBeenCalledOnce();
        expect(isConfirming.value).toBe(true);

        // Whatever the screen loads next does not open it a second time.
        canAdd.value = false;
        await nextTick();
        canAdd.value = true;
        await nextTick();

        expect(open).toHaveBeenCalledOnce();
    });

    it('opens nothing for a screen that has nothing to add a method for', async () => {
        const open = vi.fn();
        const canAdd = ref<boolean | undefined>(undefined);

        const { isConfirming } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open, when: () => canAdd.value }),
        );

        canAdd.value = false;
        await nextTick();

        expect(open).not.toHaveBeenCalled();
        expect(isConfirming.value).toBe(false);
    });

    it('is adding again once the screen closes what it opened', () => {
        const { isConfirming, settle } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open: vi.fn() }),
        );

        settle();

        expect(isConfirming.value).toBe(false);
    });
});
