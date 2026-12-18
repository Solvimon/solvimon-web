import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useViewport } from './useViewport';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

let observed: { element: Element; notify: () => void } | undefined;

class ResizeObserverStub {
    constructor(private callback: ResizeObserverCallback) {}

    observe(element: Element) {
        observed = {
            element,
            notify: () =>
                this.callback(
                    [{ target: element } as ResizeObserverEntry],
                    this as unknown as ResizeObserver,
                ),
        };
    }

    unobserve() {
        observed = undefined;
    }

    disconnect() {
        observed = undefined;
    }
}

/** An element whose laid-out width the test sets, the way the host's own box decides it. */
const anElementOfWidth = (width: number) => {
    const element = document.createElement('div');
    Object.defineProperty(element, 'offsetWidth', { value: width, configurable: true });
    return element;
};

const resize = async (element: HTMLElement, width: number) => {
    Object.defineProperty(element, 'offsetWidth', { value: width, configurable: true });
    observed?.notify();
    await nextTick();
};

const mountViewport = (host: HTMLElement | null) => {
    let isMobileViewport: ReturnType<typeof useViewport>['isMobileViewport'];

    const wrapper = mount(
        defineComponent({
            setup() {
                ({ isMobileViewport } = useViewport());
                return () => h('div');
            },
        }),
        host
            ? {
                  global: {
                      provide: {
                          [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                              hostRef: ref(host),
                              customElementName: 'solvimon-checkout',
                          },
                      },
                  },
              }
            : {},
    );

    return {
        wrapper,
        get isMobileViewport() {
            return isMobileViewport;
        },
    };
};

describe('useViewport', () => {
    beforeEach(() => {
        observed = undefined;
        vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('is mobile when the box the host gives the element is below the sm breakpoint', () => {
        const { isMobileViewport } = mountViewport(anElementOfWidth(480));

        expect(isMobileViewport.value).toBe(true);
    });

    it('is not mobile from 640px up, where the sm: classes start', () => {
        const { isMobileViewport } = mountViewport(anElementOfWidth(640));

        expect(isMobileViewport.value).toBe(false);
    });

    it('follows the host box rather than the window, which a media query would have measured', async () => {
        const host = anElementOfWidth(900);
        const { isMobileViewport } = mountViewport(host);
        expect(isMobileViewport.value).toBe(false);

        // The window never changes here: only the container the host mounts the element in.
        await resize(host, 400);

        expect(isMobileViewport.value).toBe(true);
    });

    it('stops measuring a host it has been unmounted from', () => {
        const { wrapper } = mountViewport(anElementOfWidth(480));

        wrapper.unmount();

        expect(observed).toBeUndefined();
    });

    it('reports the wide layout for an element that has no host to measure', () => {
        const { isMobileViewport } = mountViewport(null);

        expect(isMobileViewport.value).toBe(false);
    });

    it('reports the wide layout for a host that has not been laid out yet', async () => {
        const host = anElementOfWidth(0);
        const { isMobileViewport } = mountViewport(host);
        expect(isMobileViewport.value).toBe(false);

        await resize(host, 400);

        expect(isMobileViewport.value).toBe(true);
    });
});
