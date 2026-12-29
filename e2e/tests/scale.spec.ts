import { expect, test } from '@playwright/test';
import { box, passCurtain, startLocalGame } from '../support/local';

/** Wide enough for the two-column table layout; narrower screens get the phone column. */
const WIDE = 900;

test.describe('the board scales to the screen', { tag: '@layout' }, () => {
  test('cards, card text and columns follow the screen size', async ({ page }, info) => {
    await startLocalGame(page);
    await passCurtain(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const vw = page.viewportSize()!.width;
    const vh = page.viewportSize()!.height;

    const card = await box(page, '.cards .card');
    const points = await page
      .locator('.cards .card .card-points')
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    // Points and cost grow with the card instead of staying phone-sized on a big card.
    expect(points, 'card points too small for the card').toBeGreaterThanOrEqual(card.width * 0.16);

    if (vw < WIDE) {
      // Phone: one column, four cards fill the row.
      const row = await box(page, '.cards');
      expect(row.width, 'card row does not fill the phone').toBeGreaterThanOrEqual(vw - 40);
    } else {
      // Laptop: the whole market is on screen without scrolling, next to the side panel.
      const market = await box(page, '.market');
      const bank = await box(page, '.bank');
      const dock = await box(page, '.dock');
      expect(market.bottom, 'market runs below the screen').toBeLessThanOrEqual(vh);
      expect(market.right, 'market and side panel overlap').toBeLessThanOrEqual(bank.left);
      expect(market.right, 'market and my seat overlap').toBeLessThanOrEqual(dock.left);
      expect(card.width, 'cards stay phone-sized on a laptop').toBeGreaterThanOrEqual(100);
      expect(dock.bottom, 'my seat runs below the screen').toBeLessThanOrEqual(vh);
    }
    await page.screenshot({ path: `test-results/shots/${info.project.name}-scale.png`, animations: 'disabled' });
  });

  test('a card sheet is fully on screen', async ({ page }) => {
    await startLocalGame(page);
    await passCurtain(page);
    await page.getByRole('button', { name: /^Thẻ .* cấp 1/ }).first().click();
    // Wait for the slide-in to finish before measuring.
    await page.locator('.sheet').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const sheet = await box(page, '.sheet');
    const vp = page.viewportSize()!;
    expect(sheet.top).toBeGreaterThanOrEqual(0);
    expect(sheet.bottom).toBeLessThanOrEqual(vp.height + 1);
    expect(sheet.left).toBeGreaterThanOrEqual(0);
    expect(sheet.right).toBeLessThanOrEqual(vp.width);
  });
});
