import { ref } from 'vue';
import { createHostWidth, dispatchHostEvent } from './HostElementProvider.lib';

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

/** Records what was observed, so a test can check that nothing is measured before it is asked for. */
let observers: { element: Element | undefined; notify: () => void; stopped: boolean }[] = [];

class ResizeObserverStub {
    private record = {
        element: undefined as Element | undefined,
        notify: () => {},
        stopped: false,
    };

    constructor(private callback: ResizeObserverCallback) {
        observers.push(this.record);
    }

    observe(element: Element) {
        this.record.element = element;
        this.record.stopped = false;
        this.record.notify = () =>
            this.callback(
                [{ target: element } as ResizeObserverEntry],
                this as unknown as ResizeObserver,
            );
    }

    disconnect() {
        this.record.stopped = true;
    }
}

/** An element whose laid-out width the test sets, the way the host's own box decides it. */
const anElementOfWidth = (width: number) => {
    const element = document.createElement('div');
    Object.defineProperty(element, 'offsetWidth', { value: width, configurable: true });
    return element;
};

const resize = (element: HTMLElement, width: number) => {
    Object.defineProperty(element, 'offsetWidth', { value: width, configurable: true });
    observers.forEach((observer) => observer.notify());
};

describe('createHostWidth', () => {
    beforeEach(() => {
        observers = [];
        vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('measures nothing until something asks, so an entry with no narrow layout pays nothing', () => {
        createHostWidth(ref(anElementOfWidth(480)));

        expect(observers).toEqual([]);
    });

    it('measures once for the whole tree, however many components ask', () => {
        const hostWidth = createHostWidth(ref(anElementOfWidth(480)));

        const first = hostWidth.observe();
        const second = hostWidth.observe();

        expect(observers).toHaveLength(1);
        expect(second).toBe(first);
    });

    it('is mobile when the box the host gives the element is below the sm breakpoint', () => {
        expect(createHostWidth(ref(anElementOfWidth(480))).observe().value).toBe(true);
    });

    it('is not mobile from 640px up, where the sm: classes start', () => {
        expect(createHostWidth(ref(anElementOfWidth(640))).observe().value).toBe(false);
    });

    it('follows the host box rather than the window, which a media query would have measured', () => {
        const host = anElementOfWidth(900);
        const isMobileViewport = createHostWidth(ref(host)).observe();
        expect(isMobileViewport.value).toBe(false);

        // The window never changes here: only the container the host mounts the element in.
        resize(host, 400);

        expect(isMobileViewport.value).toBe(true);
    });

    it('measures a host that is only resolved after the first component asked for it', () => {
        const hostRef = ref<HTMLElement | null>(null);
        const hostWidth = createHostWidth(hostRef);
        const isMobileViewport = hostWidth.observe();
        expect(isMobileViewport.value).toBe(false);

        hostRef.value = anElementOfWidth(480);
        hostWidth.refresh();

        expect(isMobileViewport.value).toBe(true);
    });

    it('reports the wide layout for a host that has not been laid out yet', () => {
        const host = anElementOfWidth(0);
        const isMobileViewport = createHostWidth(ref(host)).observe();
        expect(isMobileViewport.value).toBe(false);

        resize(host, 400);

        expect(isMobileViewport.value).toBe(true);
    });

    it('stops measuring when the element it belongs to goes away', () => {
        const hostWidth = createHostWidth(ref(anElementOfWidth(480)));
        hostWidth.observe();

        hostWidth.stop();

        expect(observers.every((observer) => observer.stopped)).toBe(true);
    });
});
