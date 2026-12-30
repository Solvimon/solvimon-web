import { defineComponent, defineCustomElement as defineCustomElementVue } from 'vue';
import { componentStyles } from '@solvimon/solvimon-ui/component-styles';
import { createSolvimonElement, defineCustomElement } from './customElements';
import { SolvimonTagConflictError } from '@/public/core/tagConflict';

vi.mock('vue', async (importOriginal) => {
    const actual = await importOriginal<typeof import('vue')>();
    return { ...actual, defineCustomElement: vi.fn(actual.defineCustomElement) };
});

const component = defineComponent({ render: () => null });

describe('createSolvimonElement', () => {
    it('exposes only a define function', () => {
        expect(Object.keys(createSolvimonElement(component, 'thing'))).toStrictEqual(['define']);
    });

    it('registers under the canonical solvimon- tag by default', () => {
        createSolvimonElement(component, 'default-tag').define();

        expect(customElements.get('solvimon-default-tag')).toBeDefined();
    });

    it('registers under a tag the host chooses, for a page where the name is taken', () => {
        createSolvimonElement(component, 'renamed').define('acme-renamed');

        expect(customElements.get('acme-renamed')).toBeDefined();
        expect(customElements.get('solvimon-renamed')).toBeUndefined();
    });

    it('leaves an already registered name alone rather than throwing', () => {
        const { define } = createSolvimonElement(component, 'twice');

        define();
        const first = customElements.get('solvimon-twice');

        expect(() => define()).not.toThrow();
        expect(customElements.get('solvimon-twice')).toBe(first);
    });

    it('keeps the name a host chose when the default is asked for afterwards, as the core does', () => {
        const { define } = createSolvimonElement(component, 'host-first');

        expect(define('acme-host-first')).toBe('acme-host-first');
        expect(() => define()).not.toThrow();
        expect(define()).toBe('acme-host-first');
        expect(customElements.get('solvimon-host-first')).toBeUndefined();
    });

    it('does not register the class under a second name', () => {
        const { define } = createSolvimonElement(component, 'second-name');

        define();

        expect(() => define('acme-second-name')).not.toThrow();
        expect(define('acme-second-name')).toBe('solvimon-second-name');
        expect(customElements.get('acme-second-name')).toBeUndefined();
    });

    it('returns the name it registered under', () => {
        expect(createSolvimonElement(component, 'named').define()).toBe('solvimon-named');
    });
});

describe('createSolvimonElement and reporting to Solvimon', () => {
    /** Stands in for an entry, whose `telemetry` property is declared the same way. */
    const entry = () => {
        const seen: unknown[] = [];
        const component = defineComponent({
            props: { telemetry: { type: Boolean } },
            setup: (props) => {
                seen.push(props.telemetry);
                return () => null;
            },
        });

        return { component, seen };
    };

    const mount = (tag: string, attributes: Record<string, string> = {}) => {
        const element = document.createElement(tag);
        Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
        document.body.append(element);

        return element;
    };

    it('leaves it on for an element whose host never set it', () => {
        const { component, seen } = entry();
        createSolvimonElement(component, 'telemetry-unset').define();

        mount('solvimon-telemetry-unset');

        expect(seen.at(-1)).toBe(true);
    });

    it('switches it off for an element the host set it to false on', () => {
        const { component, seen } = entry();
        createSolvimonElement(component, 'telemetry-off').define();

        mount('solvimon-telemetry-off', { telemetry: 'false' });

        // The attribute keeps the spelling the host wrote; the logger is what reads it as off.
        expect(seen.at(-1)).toBe('false');
    });
});

describe('createSolvimonElement when another script took the name', () => {
    it('refuses a name the host asked for that another script holds', () => {
        customElements.define('acme-taken', class extends HTMLElement {});
        const { define } = createSolvimonElement(component, 'taken');

        expect(() => define('acme-taken')).toThrow(SolvimonTagConflictError);

        // Nothing was claimed by the attempt, so the default is still there to register under.
        expect(define()).toBe('solvimon-taken');
        expect(customElements.get('solvimon-taken')).toBeDefined();
    });

    /**
     * Another bundle, such as a second copy of the SDK, registered the canonical name first.
     * Reporting that name as its own is how the core came to mount the other bundle's element.
     */
    it('does not report a name some other class is registered under as its own', () => {
        class Foreign extends HTMLElement {}
        customElements.define('solvimon-foreign', Foreign);

        expect(() => createSolvimonElement(component, 'foreign').define()).toThrow(
            SolvimonTagConflictError,
        );
    });

    it('says which tag conflicts, and how to carry two bundles on one page', () => {
        customElements.define('solvimon-named-conflict', class extends HTMLElement {});

        const error = (() => {
            try {
                createSolvimonElement(component, 'named-conflict').define();
            } catch (thrown) {
                return thrown;
            }
        })();

        expect(error).toBeInstanceOf(SolvimonTagConflictError);
        expect((error as SolvimonTagConflictError).tagName).toBe('solvimon-named-conflict');
        expect((error as Error).message).toContain('tagPrefix');
    });

    it('registers under a prefix of its own, so a second bundle can coexist', () => {
        customElements.define('solvimon-coexist', class extends HTMLElement {});

        expect(createSolvimonElement(component, 'coexist').define('acme-coexist')).toBe(
            'acme-coexist',
        );
        expect(customElements.get('acme-coexist')).toBeDefined();
    });
});

// jsdom has no `adoptedStyleSheets`, so this is the `<style>` fallback older browsers get.
describe('defineCustomElement without constructed stylesheets', () => {
    it('keeps the base styles under styles passed in the options', () => {
        defineCustomElement(component, { styles: ['.own {}'] });

        const { styles } = vi.mocked(defineCustomElementVue).mock.lastCall![1] as {
            styles: string[];
        };

        expect(styles.at(-1)).toBe('.own {}');
        expect(styles).toEqual(expect.arrayContaining(componentStyles));
    });
});
