import { flushPromises } from '@vue/test-utils';
import { type EffectScope, effectScope, nextTick, ref } from 'vue';
import { useAddPaymentMethodRedirectReturn } from './useAddPaymentMethodRedirectReturn';

const RETURN = '?payment_acceptor_id=paya_1&redirectResult=abc';

function visit(search: string) {
    window.history.replaceState(null, '', `/customer${search}`);
}

const scopes: EffectScope[] = [];

/** The composable registers a watcher, which needs a scope outside a component. */
const inScope = <T>(run: () => T): T => {
    const scope = effectScope();
    scopes.push(scope);
    const result = scope.run(run);

    if (result === undefined) throw new Error('the scope did not run');
    return result;
};

describe('useAddPaymentMethodRedirectReturn', () => {
    beforeEach(() => visit(`${RETURN}&solvimon_intent=TOKENIZE`));

    afterEach(() => {
        scopes.splice(0).forEach((scope) => scope.stop());
        visit('');
    });

    it('opens the form the customer comes back to, and says it is confirming', async () => {
        const open = vi.fn();

        const { isConfirming } = inScope(() => useAddPaymentMethodRedirectReturn({ open }));
        await nextTick();

        expect(open).toHaveBeenCalledOnce();
        expect(isConfirming.value).toBe(true);
    });

    it('opens nothing on a visit that is not a return', async () => {
        visit('');
        const open = vi.fn();

        const { isConfirming } = inScope(() => useAddPaymentMethodRedirectReturn({ open }));
        await nextTick();

        expect(open).not.toHaveBeenCalled();
        expect(isConfirming.value).toBe(false);
    });

    it('leaves a return sent for a payment to the element waiting for it', async () => {
        visit(`${RETURN}&solvimon_intent=AUTHORIZE`);
        const open = vi.fn();

        const { isConfirming } = inScope(() => useAddPaymentMethodRedirectReturn({ open }));
        await nextTick();

        expect(open).not.toHaveBeenCalled();
        expect(isConfirming.value).toBe(false);
    });

    // Asked on an ordinary visit, a screen would be answering about data it has no reason to load.
    it('does not ask a screen whether it is ready when there is no return', async () => {
        visit('');
        const when = vi.fn(() => true);

        inScope(() => useAddPaymentMethodRedirectReturn({ open: vi.fn(), when }));
        await nextTick();

        expect(when).not.toHaveBeenCalled();
    });

    it('is not confirming when the screen is ready but its open finds nothing to show', async () => {
        const canAdd = ref<boolean | undefined>(undefined);

        const { isConfirming } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open: () => false, when: () => canAdd.value }),
        );

        canAdd.value = true;
        await flushPromises();

        expect(isConfirming.value).toBe(false);
    });

    it('settles and reports an open that threw, rather than leaving it to float', async () => {
        const onOpenFailed = vi.fn();
        const failure = new Error('the modal could not load');

        const { isConfirming } = inScope(() =>
            useAddPaymentMethodRedirectReturn({
                open: () => Promise.reject(failure),
                onOpenFailed,
            }),
        );
        await flushPromises();

        expect(onOpenFailed).toHaveBeenCalledWith(failure);
        expect(isConfirming.value).toBe(false);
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

    it('is not confirming after an open that found nothing to show', async () => {
        const { isConfirming } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open: () => false }),
        );
        await nextTick();

        expect(isConfirming.value).toBe(false);
    });

    it('keeps the surface up for the method that answers the return, and closes on the next', async () => {
        const { isConfirming, settleStoredMethod } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open: vi.fn() }),
        );
        await nextTick();

        expect(settleStoredMethod()).toBe(false);
        // The return is answered, so what the customer stores after it is an ordinary add again.
        expect(isConfirming.value).toBe(false);
        expect(settleStoredMethod()).toBe(true);
    });

    it('closes on a method stored on a visit that is confirming nothing', async () => {
        visit('');

        const { settleStoredMethod } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open: vi.fn() }),
        );
        await nextTick();

        expect(settleStoredMethod()).toBe(true);
    });

    it('is adding again once the screen closes what it opened', async () => {
        const { isConfirming, settle } = inScope(() =>
            useAddPaymentMethodRedirectReturn({ open: vi.fn() }),
        );
        await nextTick();
        expect(isConfirming.value).toBe(true);

        settle();

        expect(isConfirming.value).toBe(false);
    });
});
