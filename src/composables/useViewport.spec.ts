import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { useViewport } from './useViewport';
import { HOST_ELEMENT_PROVIDER_INJECTION_KEY } from '@/components/providers/HostElementProvider/HostElementProvider.lib';

const mountViewport = (hostWidth?: { observe: () => { value: boolean } }) => {
    let isMobileViewport: ReturnType<typeof useViewport>['isMobileViewport'];

    mount(
        defineComponent({
            setup() {
                ({ isMobileViewport } = useViewport());
                return () => h('div');
            },
        }),
        hostWidth
            ? {
                  global: {
                      provide: {
                          [HOST_ELEMENT_PROVIDER_INJECTION_KEY as symbol]: {
                              hostRef: { value: null },
                              customElementName: 'solvimon-checkout',
                              hostWidth,
                          },
                      },
                  },
              }
            : {},
    );

    return isMobileViewport!;
};

describe('useViewport', () => {
    it("reports what the element's own measurement says, rather than measuring again itself", () => {
        const observe = vi.fn(() => ({ value: true }));

        expect(mountViewport({ observe }).value).toBe(true);
        expect(observe).toHaveBeenCalledOnce();
    });

    it('reports the wide layout for a component mounted outside the providers', () => {
        expect(mountViewport().value).toBe(false);
    });
});
