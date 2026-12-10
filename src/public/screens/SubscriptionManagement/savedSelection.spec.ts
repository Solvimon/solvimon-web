import { clearSavedSelection, saveSelection, takeSavedSelection } from './savedSelection';

const KEY = 'solvimon_subscription_management_redirect_selection:ppsu_1';

describe('savedSelection', () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.restoreAllMocks();
    });

    it('gives back the choice that was saved for the subscription', () => {
        saveSelection('ppsu_1', { pricingPlanId: 'ppla_2', enabledPricingIds: ['pri_1', 'pri_2'] });

        expect(takeSavedSelection('ppsu_1')).toEqual({
            pricingPlanId: 'ppla_2',
            enabledPricingIds: ['pri_1', 'pri_2'],
        });
    });

    it('keeps one subscription out of another', () => {
        saveSelection('ppsu_1', { pricingPlanId: 'ppla_2', enabledPricingIds: [] });

        expect(takeSavedSelection('ppsu_2')).toBeUndefined();
        expect(takeSavedSelection('ppsu_1')).toMatchObject({ pricingPlanId: 'ppla_2' });
    });

    it('gives it back once, so a later visit starts on the subscription', () => {
        saveSelection('ppsu_1', { pricingPlanId: 'ppla_2', enabledPricingIds: [] });

        expect(takeSavedSelection('ppsu_1')).toBeDefined();
        expect(takeSavedSelection('ppsu_1')).toBeUndefined();
    });

    it('drops a choice older than an hour rather than restoring it', () => {
        sessionStorage.setItem(
            KEY,
            JSON.stringify({
                savedAt: Date.now() - 60 * 60 * 1000 - 1,
                pricingPlanId: 'ppla_2',
                enabledPricingIds: [],
            }),
        );

        expect(takeSavedSelection('ppsu_1')).toBeUndefined();
    });

    it('drops one saved in the future, which no clock change makes trustworthy', () => {
        sessionStorage.setItem(
            KEY,
            JSON.stringify({ savedAt: Date.now() + 1000, enabledPricingIds: [] }),
        );

        expect(takeSavedSelection('ppsu_1')).toBeUndefined();
    });

    it.each([
        ['not JSON', 'not json at all'],
        ['the wrong shape', JSON.stringify({ savedAt: Date.now() })],
        [
            'pricing ids that are not strings',
            JSON.stringify({ savedAt: 1, enabledPricingIds: [1] }),
        ],
        [
            'a plan id that is not a string',
            JSON.stringify({ savedAt: Date.now(), pricingPlanId: 7, enabledPricingIds: [] }),
        ],
    ])('drops %s', (_, stored) => {
        sessionStorage.setItem(KEY, stored);

        expect(takeSavedSelection('ppsu_1')).toBeUndefined();
    });

    it('clears what it read, so a reload does not restore it again', () => {
        saveSelection('ppsu_1', { enabledPricingIds: ['pri_1'] });
        takeSavedSelection('ppsu_1');

        expect(sessionStorage.getItem(KEY)).toBeNull();
    });

    it('forgets the choice when asked to', () => {
        saveSelection('ppsu_1', { enabledPricingIds: ['pri_1'] });
        clearSavedSelection('ppsu_1');

        expect(takeSavedSelection('ppsu_1')).toBeUndefined();
    });

    it('works where storage refuses to be read or written', () => {
        vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
            throw new Error('denied');
        });
        vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
            throw new Error('denied');
        });

        expect(() => saveSelection('ppsu_1', { enabledPricingIds: [] })).not.toThrow();
        expect(takeSavedSelection('ppsu_1')).toBeUndefined();
    });
});
