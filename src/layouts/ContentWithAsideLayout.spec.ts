import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import ContentWithAsideLayout from './ContentWithAsideLayout.vue';

const mountLayout = (slots: Record<string, string>) => mount(ContentWithAsideLayout, { slots });

describe('ContentWithAsideLayout', () => {
    it('leaves every slot optional', () => {
        const bare = mountLayout({});
        expect(bare.find('.sv-layout__header').exists()).toBe(false);
        expect(bare.find('.sv-layout__content').exists()).toBe(false);
        expect(bare.find('.sv-layout__aside').exists()).toBe(false);

        const full = mountLayout({ header: '<p>h</p>', content: '<p>c</p>', aside: '<p>a</p>' });
        expect(full.find('.sv-layout__header').exists()).toBe(true);
        expect(full.find('.sv-layout__content').exists()).toBe(true);
        expect(full.find('.sv-layout__aside').exists()).toBe(true);
    });
});
