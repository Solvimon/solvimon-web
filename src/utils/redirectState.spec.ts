import { createRedirectState } from './redirectState';

interface Pick {
    plan: string;
}

const toPick = (value: unknown): Pick | undefined => {
    if (typeof value !== 'object' || value === null) return undefined;

    const plan: unknown = Reflect.get(value, 'plan');
    return typeof plan === 'string' ? { plan } : undefined;
};

const stateFor = (id = 'ppsu_1', maxAgeMs?: number) =>
    createRedirectState<Pick>({ keyPrefix: 'test_state:', id, parse: toPick, maxAgeMs });

const KEY = 'test_state:ppsu_1';

describe('createRedirectState', () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.restoreAllMocks();
    });

    it('gives back what was saved', () => {
        const state = stateFor();
        state.save({ plan: 'ppla_pro' });

        expect(state.take()).toEqual({ plan: 'ppla_pro' });
    });

    it('keeps one id out of another', () => {
        stateFor('ppsu_1').save({ plan: 'ppla_pro' });

        expect(stateFor('ppsu_2').take()).toBeUndefined();
        expect(stateFor('ppsu_1').take()).toEqual({ plan: 'ppla_pro' });
    });

    it('gives it back once, so a later visit starts fresh', () => {
        const state = stateFor();
        state.save({ plan: 'ppla_pro' });

        expect(state.take()).toBeDefined();
        expect(state.take()).toBeUndefined();
    });

    it('clears what it read even when it is not used', () => {
        sessionStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), value: 'not a pick' }));

        expect(stateFor().take()).toBeUndefined();
        expect(sessionStorage.getItem(KEY)).toBeNull();
    });

    it('drops a value older than it is good for', () => {
        sessionStorage.setItem(
            KEY,
            JSON.stringify({ savedAt: Date.now() - 1001, value: { plan: 'ppla_pro' } }),
        );

        expect(stateFor('ppsu_1', 1000).take()).toBeUndefined();
    });

    it('keeps one that is still within it', () => {
        sessionStorage.setItem(
            KEY,
            JSON.stringify({ savedAt: Date.now() - 500, value: { plan: 'ppla_pro' } }),
        );

        expect(stateFor('ppsu_1', 1000).take()).toEqual({ plan: 'ppla_pro' });
    });

    it('drops one saved in the future, which a clock change made meaningless', () => {
        sessionStorage.setItem(
            KEY,
            JSON.stringify({ savedAt: Date.now() + 5000, value: { plan: 'ppla_pro' } }),
        );

        expect(stateFor().take()).toBeUndefined();
    });

    it.each([
        ['not JSON', 'not json at all'],
        ['no envelope', JSON.stringify({ plan: 'ppla_pro' })],
        ['no value', JSON.stringify({ savedAt: Date.now() })],
        ['a value the caller refuses', JSON.stringify({ savedAt: Date.now(), value: { plan: 7 } })],
    ])('drops %s', (_, stored) => {
        sessionStorage.setItem(KEY, stored);

        expect(stateFor().take()).toBeUndefined();
    });

    it('forgets the value when asked to', () => {
        const state = stateFor();
        state.save({ plan: 'ppla_pro' });

        state.clear();

        expect(sessionStorage.getItem(KEY)).toBeNull();
    });

    it('tells the caller when storage refuses a write, and carries on', () => {
        const onSaveFailed = vi.fn();
        vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
            throw new Error('denied');
        });

        const state = createRedirectState<Pick>({
            keyPrefix: 'test_state:',
            id: 'ppsu_1',
            parse: toPick,
            onSaveFailed,
        });

        expect(() => state.save({ plan: 'ppla_pro' })).not.toThrow();
        expect(onSaveFailed).toHaveBeenCalledWith(expect.any(Error));
    });

    it('reads nothing where storage refuses to be read', () => {
        vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
            throw new Error('denied');
        });

        expect(stateFor().take()).toBeUndefined();
    });
});
