import type { Page } from '@playwright/test';

export const LOCAL_NAMES = ['Lan', 'Minh Nguyệt'];

/** Start a two-player pass-and-play game and reveal the first player's board. */
export async function startLocalGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Tên người chơi 1').fill(LOCAL_NAMES[0]!);
  await page.getByLabel('Tên người chơi 2').fill(LOCAL_NAMES[1]!);
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
}

export async function passCurtain(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Tôi là người này' }).click();
}

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };

export async function box(page: Page, selector: string): Promise<Box> {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
  });
}
