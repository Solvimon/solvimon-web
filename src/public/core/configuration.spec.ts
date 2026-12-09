import { createSolvimonCore } from './configuration';
import type { ComponentMountConfiguration } from './types';

const { mockEnsureDefined } = vi.hoisted(() => ({ mockEnsureDefined: vi.fn() }));

/** These tests care where the element lands and what reaches it, not what the portal holds. */
const portalObject = {} as ComponentMountConfiguration<'invoices-list'>['portalObject'];

vi.mock('./registry.ce', () => ({ ensureCustomElementDefined: mockEnsureDefined }));

/** Lets a test decide when the entry finishes loading. */
function deferred<T = void>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

describe('createSolvimonCore', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
        container = document.createElement('div');
        container.id = 'host';
        document.body.appendChild(container);
        mockEnsureDefined.mockReset();
        mockEnsureDefined.mockImplementation((id: string) => Promise.resolve(`solvimon-${id}`));
    });

    afterEach(() => {
        container.remove();
    });

    it('passes the tag prefix a host chose to the registry', () => {
        createSolvimonCore({ environment: 'TEST', tagPrefix: 'acme' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );

        expect(mockEnsureDefined).toHaveBeenCalledWith('invoices-list', 'component', 'acme');
    });

    it('keeps the tag prefix off the element, which it does not configure', async () => {
        const { mounted } = createSolvimonCore({
            environment: 'TEST',
            tagPrefix: 'acme',
        }).createComponent('invoices-list', { container, portalObject });
        await mounted;

        const element = container.firstElementChild;
        expect(element).not.toBeNull();
        expect(Object.hasOwn(element!, 'tagPrefix')).toBe(false);
        expect(Reflect.get(element!, 'environment')).toBe('TEST');
    });

    it('hands a tag another script holds back to the host as a failed mount', async () => {
        const conflict = new Error('Solvimon: the custom element "solvimon-invoices-list" …');
        mockEnsureDefined.mockReturnValueOnce(Promise.reject(conflict));

        const { mounted } = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );

        // Reported, not rendered: the element under that tag belongs to another script.
        await expect(mounted).resolves.toMatchObject({ status: 'failed', error: conflict });
        expect(container.firstElementChild).toBeNull();
    });

    it('appends the element once its entry has loaded', async () => {
        const entry = deferred<string>();
        mockEnsureDefined.mockReturnValueOnce(entry.promise);

        createSolvimonCore({ environment: 'TEST' }).createComponent('invoices-list', {
            container,
            portalObject,
        });

        // The entry is still in flight, so nothing has been put in the container yet.
        expect(container.children).toHaveLength(0);

        entry.resolve('solvimon-invoices-list');
        await entry.promise;
        await Promise.resolve();

        expect(container.children).toHaveLength(1);
        expect(container.children[0].tagName.toLowerCase()).toBe('solvimon-invoices-list');
    });

    it('adds the on listeners before the element is in the page', async () => {
        customElements.define(
            'solvimon-test-ready-on-connect',
            class extends HTMLElement {
                connectedCallback() {
                    this.dispatchEvent(new CustomEvent('solvimon-ready', { bubbles: true }));
                }
            },
        );
        mockEnsureDefined.mockResolvedValueOnce('solvimon-test-ready-on-connect');
        const ready = vi.fn();

        createSolvimonCore({ environment: 'TEST' }).createComponent('invoices-list', {
            container,
            portalObject,
            on: { 'solvimon-ready': ready },
        });
        await Promise.resolve();
        await Promise.resolve();

        expect(ready).toHaveBeenCalledOnce();
        expect(container.children[0]).not.toHaveProperty('on');
    });

    it('mounts under the name a host already registered the element as', async () => {
        mockEnsureDefined.mockResolvedValueOnce('acme-invoices-list');

        createSolvimonCore({ environment: 'TEST' }).createComponent('invoices-list', {
            container,
            portalObject,
        });
        await Promise.resolve();
        await Promise.resolve();

        expect(container.children[0].tagName.toLowerCase()).toBe('acme-invoices-list');
    });

    it('loads only the entry being mounted', async () => {
        createSolvimonCore({ environment: 'TEST' }).createComponent('invoices-list', {
            container,
            portalObject,
        });

        expect(mockEnsureDefined).toHaveBeenCalledTimes(1);
        expect(mockEnsureDefined).toHaveBeenCalledWith('invoices-list', 'component', undefined);
    });

    it('still mounts for a JavaScript host that leaves the configuration out', async () => {
        const untyped = createSolvimonCore as unknown as () => ReturnType<
            typeof createSolvimonCore
        >;

        untyped().createComponent('invoices-list', { container, portalObject });
        await Promise.resolve();
        await Promise.resolve();

        // Left without one, so that the element reports it missing rather than guessing.
        expect(container.children).toHaveLength(1);
        expect((container.children[0] as HTMLElement & Record<string, unknown>).environment).toBe(
            undefined,
        );
    });

    it('passes shared config and per-mount props to the element', async () => {
        createSolvimonCore({ environment: 'TEST', locale: 'nl-NL' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );
        await Promise.resolve();
        await Promise.resolve();

        const element = container.children[0] as HTMLElement & Record<string, unknown>;
        expect(element.environment).toBe('TEST');
        expect(element.locale).toBe('nl-NL');
    });

    it('throws at the call site for an unknown container', () => {
        expect(() =>
            createSolvimonCore({ environment: 'TEST' }).createComponent('invoices-list', {
                container: '#nothing-here',
                portalObject,
            }),
        ).toThrow(/container not found/);
    });

    it('throws at the call site when the id is unknown, not inside a promise', () => {
        mockEnsureDefined.mockImplementationOnce(() => {
            throw new Error('Solvimon: unknown component id "nope".');
        });

        expect(() =>
            // @ts-expect-error - deliberately not a registered id
            createSolvimonCore({ environment: 'TEST' }).createComponent('nope', {
                container,
                portalObject,
            }),
        ).toThrow(/unknown component id/);
    });

    it('cancels the mount when unmount is called before the entry lands', async () => {
        const entry = deferred<string>();
        mockEnsureDefined.mockReturnValueOnce(entry.promise);

        const instance = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            {
                container,
                portalObject,
            },
        );

        instance.unmount();
        entry.resolve('solvimon-invoices-list');
        await entry.promise;
        await Promise.resolve();

        expect(container.children).toHaveLength(0);
    });

    it('removes the element when unmount is called after it has mounted, destructured', async () => {
        const { unmount } = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            {
                container,
                portalObject,
            },
        );
        await Promise.resolve();
        await Promise.resolve();
        expect(container.children).toHaveLength(1);

        unmount();
        expect(container.children).toHaveLength(0);
    });

    it('resolves to the attached element', async () => {
        const instance = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );

        const result = await instance.mounted;

        expect(result.status).toBe('attached');
        expect(result).toHaveProperty('element', container.children[0]);
    });

    it('resolves as cancelled when unmount is called before the entry lands', async () => {
        const entry = deferred<string>();
        mockEnsureDefined.mockReturnValueOnce(entry.promise);

        const instance = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );

        instance.unmount();
        entry.resolve('solvimon-invoices-list');

        expect(await instance.mounted).toStrictEqual({ status: 'cancelled' });
    });

    it('resolves as cancelled when the container leaves the page before the entry lands', async () => {
        const entry = deferred<string>();
        mockEnsureDefined.mockReturnValueOnce(entry.promise);

        const instance = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );

        container.remove();
        entry.resolve('solvimon-invoices-list');

        expect(await instance.mounted).toStrictEqual({ status: 'cancelled' });
        expect(container.children).toHaveLength(0);
    });

    it('reports a failed entry load to a host that passed no onLog', async () => {
        const failure = new Error('chunk 404');
        const unhandled = vi.fn();
        process.on('unhandledRejection', unhandled);
        mockEnsureDefined.mockReturnValueOnce(Promise.reject(failure));

        const instance = createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        );
        const result = await instance.mounted;
        await new Promise((resolve) => setTimeout(resolve, 0));
        process.off('unhandledRejection', unhandled);

        expect(result).toMatchObject({ status: 'failed', error: failure });
        expect(unhandled).not.toHaveBeenCalled();
    });

    it('mounts again when a host retries a failed mount', async () => {
        const failure = new Error('chunk 404');
        mockEnsureDefined.mockReturnValueOnce(Promise.reject(failure));

        const result = await createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        ).mounted;

        if (result.status !== 'failed') throw new Error('expected the first mount to fail');

        const retried = await result.retry().mounted;

        expect(retried.status).toBe('attached');
        expect(container.children).toHaveLength(1);
    });

    it('mounts once however often a host presses its retry', async () => {
        mockEnsureDefined.mockReturnValueOnce(Promise.reject(new Error('chunk 404')));

        const result = await createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        ).mounted;

        if (result.status !== 'failed') throw new Error('expected the first mount to fail');

        // A customer pressing the retry button twice: one element, and one handle to take it back.
        const first = result.retry();
        const second = result.retry();
        await Promise.all([first.mounted, second.mounted]);

        expect(container.children).toHaveLength(1);
        expect(second).toBe(first);
    });

    it('mounts into a container the host has not put in the page yet', async () => {
        const offscreen = document.createElement('div');

        const result = await createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container: offscreen, portalObject },
        ).mounted;

        // Building a subtree before attaching it is a host's business, not a cancelled mount.
        expect(result.status).toBe('attached');
        expect(offscreen.children).toHaveLength(1);
    });

    it('hands back a failure instead of rejecting when building the element throws', async () => {
        const unhandled = vi.fn();
        window.addEventListener('unhandledrejection', unhandled);
        // A host's own property setter or a listener that is not one throws in here; in the browser
        // `addEventListener(name, undefined)` is a TypeError, which this stands in for.
        const create = vi.spyOn(document, 'createElement').mockImplementationOnce(() => {
            throw new TypeError('not a listener');
        });

        const result = await createSolvimonCore({ environment: 'TEST' }).createComponent(
            'invoices-list',
            { container, portalObject },
        ).mounted;

        create.mockRestore();
        window.removeEventListener('unhandledrejection', unhandled);

        expect(result).toMatchObject({ status: 'failed' });
        // Nothing half-built is left behind, and the host hears about it through the result.
        expect(container.children).toHaveLength(0);
        expect(unhandled).not.toHaveBeenCalled();
    });

    it('reports a failed screen mount the same way, with a retry', async () => {
        mockEnsureDefined.mockReturnValueOnce(Promise.reject(new Error('chunk 404')));

        const result = await createSolvimonCore({ environment: 'TEST' }).createScreen(
            'customer-overview',
            // The portal object a screen takes is a different shape; these tests do not read it.
            { container, portalObject: portalObject as never },
        ).mounted;

        if (result.status !== 'failed') throw new Error('expected the mount to fail');

        expect(await result.retry().mounted).toMatchObject({ status: 'attached' });
        expect(container.children[0].tagName.toLowerCase()).toBe('solvimon-customer-overview');
    });

    it('reports a failed entry load through onLog', async () => {
        const onLog = vi.fn();
        const failure = new Error('chunk 404');
        mockEnsureDefined.mockReturnValueOnce(Promise.reject(failure));

        createSolvimonCore({ environment: 'TEST', onLog }).createComponent('invoices-list', {
            container,
            portalObject,
        });
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        expect(onLog).toHaveBeenCalledWith(
            expect.objectContaining({
                level: 'error',
                code: 'INITIAL_DATA_LOAD_FAILED',
                error: failure,
                context: { id: 'invoices-list', type: 'component' },
            }),
        );
        expect(container.children).toHaveLength(0);
    });
});
