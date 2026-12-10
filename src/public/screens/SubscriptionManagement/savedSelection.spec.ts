import { selectionAcrossRedirect } from './savedSelection';

const KEY = 'solvimon_subscription_management_redirect_selection:ppsu_1';

const store = (value: unknown) =>
    sessionStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), value }));

describe('selectionAcrossRedirect', () => {
    beforeEach(() => sessionStorage.clear());

    it('gives back the plan and the pricings that were saved', () => {
        const kept = selectionAcrossRedirect('ppsu_1');
        kept.save({ pricingPlanId: 'ppla_pro', enabledPricingIds: ['pri_1', 'pri_2'] });

        expect(kept.take()).toEqual({
            pricingPlanId: 'ppla_pro',
            enabledPricingIds: ['pri_1', 'pri_2'],
        });
    });

    it('takes a choice with no plan, which is a change of add-ons alone', () => {
        store({ enabledPricingIds: ['pri_1'] });

        expect(selectionAcrossRedirect('ppsu_1').take()).toEqual({ enabledPricingIds: ['pri_1'] });
    });

    it('keeps one subscription out of another', () => {
        selectionAcrossRedirect('ppsu_1').save({ enabledPricingIds: ['pri_1'] });

        expect(selectionAcrossRedirect('ppsu_2').take()).toBeUndefined();
    });

    it.each([
        ['no pricings at all', { pricingPlanId: 'ppla_pro' }],
        ['pricings that are not strings', { enabledPricingIds: [1] }],
        ['a plan that is not a string', { pricingPlanId: 7, enabledPricingIds: [] }],
        ['something that is not a choice', 'ppla_pro'],
    ])('refuses %s rather than restoring it', (_, value) => {
        store(value);

        expect(selectionAcrossRedirect('ppsu_1').take()).toBeUndefined();
    });
});
