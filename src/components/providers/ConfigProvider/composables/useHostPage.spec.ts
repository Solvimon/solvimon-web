import { computed, defineComponent, h, provide } from 'vue';
import { mount } from '@vue/test-utils';
import { useHostPage } from './useHostPage';
import { CONFIG_INJECTION_KEY } from '@/components/providers/ConfigProvider/ConfigProvider.lib';

/** Mounts a probe under the configuration a host gave, or under none at all. */
const read = (page?: { returnUrl?: string; guessCountry: boolean }) => {
    let seen: { returnUrl?: string; guessCountry: boolean } | undefined;
    const Probe = defineComponent({
        setup() {
            seen = useHostPage().value;
            return () => h('span');
        },
    });
    const Host = defineComponent({
        setup() {
            if (page) provide(CONFIG_INJECTION_KEY, { page: computed(() => page) } as never);
            return () => h(Probe);
        },
    });
    mount(Host);
    return seen;
};

describe('useHostPage', () => {
    it('reads what the host allowed', () => {
        expect(read({ returnUrl: 'https://shop.test/back', guessCountry: false })).toStrictEqual({
            returnUrl: 'https://shop.test/back',
            guessCountry: false,
        });
    });

    it('takes no provider as the defaults, which is what the SDK did before a host could say', () => {
        // Every part of this contract has a default, unlike the service URLs beside it, so a tree
        // without the provider reads as those defaults rather than failing to render.
        expect(read()).toStrictEqual({ guessCountry: true });
    });
});
