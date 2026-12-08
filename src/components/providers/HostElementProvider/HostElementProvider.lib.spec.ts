import { dispatchHostEvent } from './HostElementProvider.lib';

/** A host that stops the SDK's own default action for the event it hears. */
const hostCancelling = (name: string) => {
    const host = document.createElement('div');
    host.addEventListener(name, (event) => event.preventDefault());
    return host;
};

describe('dispatchHostEvent', () => {
    it('lets a host stop the redirect of a payment and of a completed checkout session', () => {
        // The two events that end on a redirect: only a cancelable one can be stopped, so an event
        // dispatched without the flag leaves the host's preventDefault() doing nothing.
        expect(
            dispatchHostEvent(
                hostCancelling('solvimon-payment-succeeded'),
                'solvimon-payment-succeeded',
                {
                    componentName: 'solvimon-checkout',
                },
            ),
        ).toBe(false);
        expect(
            dispatchHostEvent(
                hostCancelling('solvimon-checkout-session-completed'),
                'solvimon-checkout-session-completed',
                { componentName: 'solvimon-checkout-session' },
            ),
        ).toBe(false);
    });

    it('reports nothing cancelled for an event that has no default action to stop', () => {
        expect(
            dispatchHostEvent(hostCancelling('solvimon-ready'), 'solvimon-ready', undefined),
        ).toBe(true);
    });

    it('crosses the shadow root, so one listener on a container hears every element in it', () => {
        const container = document.createElement('div');
        const host = document.createElement('div');
        container.attachShadow({ mode: 'open' }).append(host);

        const heard: string[] = [];
        container.addEventListener('solvimon-ready', () => heard.push('solvimon-ready'));
        dispatchHostEvent(host, 'solvimon-ready', undefined);

        expect(heard).toEqual(['solvimon-ready']);
    });

    it('dispatches nothing without a host, and says nothing was cancelled', () => {
        expect(dispatchHostEvent(null, 'solvimon-ready', undefined)).toBe(true);
    });
});
