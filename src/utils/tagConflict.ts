/**
 * A tag that belongs to a class this SDK did not define. Thrown rather than reported as a name,
 * because the one thing that must not happen is mounting it: the element under that tag is another
 * script's, and a host asking the SDK for a checkout would silently get whatever it renders.
 *
 * It lives apart from `customElements.ts` so that the core can export it for a host to catch
 * without pulling in the element machinery and the stylesheet that module carries.
 */
export class SolvimonTagConflictError extends Error {
    constructor(readonly tagName: string) {
        super(
            `Solvimon: the custom element "${tagName}" is already defined by another script. ` +
                'Give this SDK tags of its own with the `tagPrefix` option.',
        );
        this.name = 'SolvimonTagConflictError';
    }
}
