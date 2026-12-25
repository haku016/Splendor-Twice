import { expect, test, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { crc32, deflateSync } from 'node:zlib';

/** Encode a solid-colour RGB PNG so the browser has a real image to decode and resize. */
function png(width: number, height: number, rgb: [number, number, number]): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

async function uploadZip(page: Page, files: Record<string, Uint8Array>, name = 'pack.theme.zip') {
  await page.getByLabel('Nhập bộ ảnh').setInputFiles({
    name,
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(files)),
  });
}

test.describe('image pack', () => {
  test('import, survive a reload, show on cards, then delete', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Đang dùng hình mặc định.')).toBeVisible();
    await uploadZip(page, {
      'cards/red-1.png': png(1200, 1600, [220, 40, 80]),
      'cards/blue-1.png': png(300, 420, [40, 80, 220]),
      'cards/green-1.png': png(300, 420, [40, 180, 90]),
      'cards/white-1.png': png(300, 420, [240, 240, 240]),
      'cards/black-1.png': png(300, 420, [20, 20, 20]),
      'token/logo.png': png(512, 512, [255, 255, 255]),
    });
    await expect(page.getByText('Đã nhập 6/26 ảnh. Ảnh còn thiếu dùng hình mặc định.')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Đang dùng 6/26 ảnh của bạn.')).toBeVisible();

    await page.getByRole('button', { name: 'Bắt đầu' }).click();
    await page.getByRole('button', { name: 'Tôi là người này' }).click();
    const tier1Art = page.locator('section[aria-label="Cấp 1"] .card-art').first();
    await expect(tier1Art).toHaveCSS('background-image', /blob:/);
    const tier3Art = page.locator('section[aria-label="Cấp 3"] .card-art').first();
    await expect(tier3Art).toHaveCSS('background-image', /data:image\/svg/);
    await expect(page.locator('.token-logo').first()).toHaveAttribute('src', /^blob:/);

    // The big image was shrunk before storing.
    const stored = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res) => {
        const r = indexedDB.open('encore-theme');
        r.onsuccess = () => res(r.result);
      });
      const row = await new Promise<{ bytes: ArrayBuffer }>((res) => {
        const r = db.transaction('images').objectStore('images').get('cards/red-1');
        r.onsuccess = () => res(r.result);
      });
      const bmp = await createImageBitmap(new Blob([row.bytes]));
      return Math.max(bmp.width, bmp.height);
    });
    expect(stored).toBeLessThanOrEqual(640);

    await page.goto('/#/theme');
    await page.getByRole('button', { name: 'Xóa bộ ảnh' }).click();
    await page.getByRole('button', { name: 'Xóa', exact: true }).click();
    await expect(page.getByText('Đang dùng hình mặc định.')).toBeVisible();
  });

  test('a pack with missing pictures falls back per picture', async ({ page }) => {
    await page.goto('/');
    await uploadZip(page, { 'nobles/01.png': png(400, 400, [250, 200, 220]) });
    await expect(page.getByText('Đã nhập 1/26 ảnh. Ảnh còn thiếu dùng hình mặc định.')).toBeVisible();
  });

  test('a broken zip is refused with a clear message', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Nhập bộ ảnh').setInputFiles({
      name: 'broken.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(strToU8('this is not a zip')),
    });
    await expect(page.getByRole('alert')).toHaveText('File zip bị lỗi hoặc không đọc được');
  });
});
