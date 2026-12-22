import { nextTick, ref } from 'vue';
import { usePaymentFormHold } from './usePaymentFormHold';

describe('usePaymentFormHold', () => {
    it('holds the form while a payment is on its way', () => {
        const isPaymentPending = ref(false);
        const { isFormHeld } = usePaymentFormHold(isPaymentPending);

        expect(isFormHeld.value).toBe(false);
        isPaymentPending.value = true;
        expect(isFormHeld.value).toBe(true);
    });

    // A held form put a 3DS challenge drawn inside it out of the customer's reach.
    it('lets go while the gateway waits on the customer', () => {
        const { isFormHeld, handleActionRequired } = usePaymentFormHold(ref(true));

        handleActionRequired();

        expect(isFormHeld.value).toBe(false);
    });

    // The customer has answered, and confirming that answer is the gateway's work again: the form
    // was reachable only for as long as there was something in it to reach for.
    it('holds the form again once the gateway takes the answer', () => {
        const { isFormHeld, isAwaitingCustomer, handleActionRequired, handleSubmitting } =
            usePaymentFormHold(ref(true));
        handleActionRequired();

        handleSubmitting();

        expect(isAwaitingCustomer.value).toBe(false);
        expect(isFormHeld.value).toBe(true);
    });

    it('says the gateway is waiting on the customer, for a host that owns the chrome', () => {
        const { isAwaitingCustomer, handleActionRequired } = usePaymentFormHold(ref(true));

        expect(isAwaitingCustomer.value).toBe(false);

        handleActionRequired();

        expect(isAwaitingCustomer.value).toBe(true);
    });

    // What `inert` is put on, which the dimming is not: a screen that waits on after the payment
    // itself is through — a checkout session polls for a minute — would otherwise spend that minute
    // with the gateway's confirmation out of the accessibility tree.
    it('leaves a form that is through within reach, while keeping it held', () => {
        const isPaymentThrough = ref(false);
        const { isFormHeld, isFormOutOfReach } = usePaymentFormHold(ref(true), isPaymentThrough);

        expect(isFormOutOfReach.value).toBe(true);

        isPaymentThrough.value = true;

        expect(isFormOutOfReach.value).toBe(false);
        expect(isFormHeld.value).toBe(true);
    });

    it('puts a form with fields still in it out of reach, for a screen that says nothing', () => {
        expect(usePaymentFormHold(ref(true)).isFormOutOfReach.value).toBe(true);
    });

    it('holds the next payment again once the last one is over', async () => {
        const isPaymentPending = ref(true);
        const { isFormHeld, handleActionRequired } = usePaymentFormHold(isPaymentPending);
        handleActionRequired();

        isPaymentPending.value = false;
        await nextTick();
        isPaymentPending.value = true;

        expect(isFormHeld.value).toBe(true);
    });
});
