import { expect, test, type Page } from '@playwright/test';

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

/** The fixed dock must never cover anything the player needs to tap. */
async function dockCoversNothing(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const dockTop = await page.locator('.dock').evaluate((el) => el.getBoundingClientRect().top);
  const lastBottom = await page
    .locator('.bank .token')
    .last()
    .evaluate((el) => el.getBoundingClientRect().bottom);
  expect(lastBottom, 'token bank hidden under the dock').toBeLessThanOrEqual(dockTop);
}

async function minTouchTargets(page: Page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button:not(.deck-button)')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => ({ text: b.getAttribute('aria-label') ?? b.textContent ?? '', r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 44 || r.height < 44)
      .map(({ text, r }) => `${text.slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, 'touch targets under 44px').toEqual([]);
}

const NAMES = ['Lan', 'Minh Nguyệt'];

/** Seat order is random, so read whose turn it is from the curtain. */
async function curtainName(page: Page): Promise<string> {
  const text = await page.getByRole('heading', { name: /^Tới lượt / }).textContent();
  return text!.replace('Tới lượt ', '');
}

const other = (name: string) => NAMES.find((n) => n !== name)!;

async function startTwoPlayerGame(page: Page) {
  await page.goto('/');
  await page.getByLabel('Tên người chơi 1').fill('Lan');
  await page.getByLabel('Tên người chơi 2').fill('Minh Nguyệt');
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
}

test('home screen fits the screen', { tag: '@layout' }, async ({ page }, info) => {
  await page.goto('/');
  await noHorizontalScroll(page);
  await page.screenshot({ path: `test-results/shots/${info.project.name}-home.png`, fullPage: true, animations: 'disabled' });
});

test('a few turns on one device without layout problems', { tag: '@layout' }, async ({ page }, info) => {
  await startTwoPlayerGame(page);
  const curtain = page.getByRole('button', { name: 'Tôi là người này' });
  await page.screenshot({ path: `test-results/shots/${info.project.name}-curtain.png`, animations: 'disabled' });
  const first = await curtainName(page);
  const second = other(first);
  await curtain.click();

  await noHorizontalScroll(page);
  await dockCoversNothing(page);
  await minTouchTargets(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `test-results/shots/${info.project.name}-board.png`, fullPage: true, animations: 'disabled' });

  // Turn 1: three different gems.
  for (const gem of ['Trắng', 'Lam', 'Lục']) await page.getByRole('button', { name: new RegExp(`^${gem}, còn`) }).click();
  await page.screenshot({ path: `test-results/shots/${info.project.name}-selecting.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Lấy token' }).click();
  await expect(page.getByRole('heading', { name: `Tới lượt ${second}` })).toBeVisible();
  await curtain.click();

  // Turn 2: reserve the first tier-1 card through its sheet.
  await page.getByRole('button', { name: /^Thẻ .* cấp 1/ }).first().click();
  await page.screenshot({ path: `test-results/shots/${info.project.name}-card-sheet.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Giữ thẻ' }).click();
  await expect(page.getByText(new RegExp(`${second} giữ thẻ`))).toHaveCount(1);
  await curtain.click();

  await noHorizontalScroll(page);
  await dockCoversNothing(page);

  // The opponent sheet shows the reserved card.
  await page.getByRole('button', { name: new RegExp(`^${second},`) }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: `test-results/shots/${info.project.name}-opponent.png`, animations: 'disabled' });
});

test('reload keeps the local game', { tag: '@layout' }, async ({ page }) => {
  await startTwoPlayerGame(page);
  const first = await curtainName(page);
  await page.getByRole('button', { name: 'Tôi là người này' }).click();
  await page.getByRole('button', { name: /^Đỏ, còn/ }).click();
  await page.getByRole('button', { name: /^Đỏ, còn/ }).click();
  await page.getByRole('button', { name: 'Lấy token' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: `Tới lượt ${other(first)}` })).toBeVisible();
  await page.getByRole('button', { name: 'Tôi là người này' }).click();
  await expect(page.getByRole('button', { name: /^Đỏ, còn 2 viên/ })).toBeVisible();
});

test('four players fit on the screen', { tag: '@layout' }, async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Thêm người chơi' }).click();
  await page.getByRole('button', { name: 'Thêm người chơi' }).click();
  const names = ['Nguyễn Thị Phương', 'Đạt', 'Hoàng Yến', 'Khánh Linh'];
  for (let i = 0; i < 4; i++) await page.getByLabel(`Tên người chơi ${i + 1}`).fill(names[i]!);
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await page.getByRole('button', { name: 'Tôi là người này' }).click();
  await noHorizontalScroll(page);
  await dockCoversNothing(page);
  await minTouchTargets(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `test-results/shots/${info.project.name}-four.png`, animations: 'disabled' });
});
