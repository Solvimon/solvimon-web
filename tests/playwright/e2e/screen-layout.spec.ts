import { test, expect, type Page } from '@playwright/test';
import { checkout, mountCheckout } from '../support/checkout';

/**
 * A screen renders in a shadow root inside whatever box the host gives it, which is often much
 * narrower than the window: the self-serve portal puts the checkout beside a brand column. The
 * content and the aside have to follow that box, so these mount the same screen in the same window
 * twice and change only the width of the host's container.
 */

/** Sizes the container the host mounts the screen in, as a host's own stylesheet would. */
async function hostContainerWidth(page: Page, width: number): Promise<void> {
    await page.addInitScript((px) => {
        window.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = `.screen-root { width: ${px}px; box-sizing: border-box; }`;
            document.head.append(style);
        });
    }, width);
}

async function mountCheckoutInContainer(page: Page, width: number) {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await hostContainerWidth(page, width);
    await mountCheckout(page, {
        configuration: { email: 'customer@example.com', countryCode: 'NL' },
    });

    await expect(checkout(page).form).toBeVisible();
    await expect(checkout(page).orderSummary).toBeVisible();

    const form = await checkout(page).form.boundingBox();
    const orderSummary = await checkout(page).orderSummary.boundingBox();
    if (!form || !orderSummary) throw new Error('The form and the order summary must be laid out.');

    return { form, orderSummary };
}

test.describe('Screen layout', () => {
    test('stacks the order summary under the form when the container is too narrow for both', async ({
        page,
    }) => {
        const { form, orderSummary } = await mountCheckoutInContainer(page, 480);

        expect(orderSummary.y).toBeGreaterThanOrEqual(form.y + form.height);
        // The form keeps the whole width rather than the sliver left beside a 20rem aside.
        expect(form.width).toBeGreaterThan(440);
    });

    test('puts the order summary beside the form when the container has room for both', async ({
        page,
    }) => {
        const { form, orderSummary } = await mountCheckoutInContainer(page, 900);

        expect(orderSummary.x).toBeGreaterThanOrEqual(form.x + form.width);
        expect(orderSummary.y).toBeLessThan(form.y + form.height);
    });

    test('shows the collapsed summary above the form when the container is narrow, not the window', async ({
        page,
    }) => {
        // The window stays wide in both: only the box the host mounts the screen in differs.
        await mountCheckoutInContainer(page, 480);
        await expect(checkout(page).narrowOrderSummary).toBeVisible();
    });

    test('leaves the collapsed summary off when the container has room for both columns', async ({
        page,
    }) => {
        await mountCheckoutInContainer(page, 900);
        await expect(checkout(page).narrowOrderSummary).toHaveCount(0);
    });
});
