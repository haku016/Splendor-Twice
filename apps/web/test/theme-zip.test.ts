import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { THEME_KEYS, keyForPath } from '../src/theme/keys';
import { LIMITS, ThemeError, readThemeZip } from '../src/theme/zip';

// Smallest valid file headers for each accepted type.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const WEBP = new Uint8Array([...strToU8('RIFF'), 0, 0, 0, 0, ...strToU8('WEBP'), 0, 0]);

/** Resizer stub: jsdom has no canvas, so pass bytes through as a blob. */
const resize = async (blob: Blob) => blob;

function zip(files: Record<string, Uint8Array>): Blob {
  return new Blob([zipSync(files)], { type: 'application/zip' });
}

describe('theme keys', () => {
  it('lists 10 nobles, 15 cards and the token logo', () => {
    expect(THEME_KEYS).toHaveLength(26);
    expect(THEME_KEYS).toContain('nobles/01');
    expect(THEME_KEYS).toContain('nobles/10');
    expect(THEME_KEYS).toContain('cards/black-3');
    expect(THEME_KEYS).toContain('token/logo');
  });

  it('maps file paths to keys, allowing one wrapping folder and any case of extension', () => {
    expect(keyForPath('cards/red-2.png')).toBe('cards/red-2');
    expect(keyForPath('my pack/nobles/07.JPG')).toBe('nobles/07');
    expect(keyForPath('token/logo.webp')).toBe('token/logo');
    expect(keyForPath('cards/red-4.png')).toBeNull();
    expect(keyForPath('nobles/11.png')).toBeNull();
    expect(keyForPath('cards/red-2.gif')).toBeNull();
    expect(keyForPath('__MACOSX/cards/._red-2.png')).toBeNull();
  });
});

describe('readThemeZip', () => {
  it('accepts png, jpg and webp files and reports the rest as missing', async () => {
    const res = await readThemeZip(
      zip({ 'cards/red-1.png': PNG, 'nobles/01.jpg': JPG, 'token/logo.webp': WEBP }),
      { resize },
    );
    expect(Object.keys(res.images).sort()).toEqual(['cards/red-1', 'nobles/01', 'token/logo']);
    expect(res.missing).toHaveLength(23);
    expect(res.rejected).toEqual([]);
  });

  it('rejects a file whose content is not the image type it claims', async () => {
    const res = await readThemeZip(zip({ 'cards/red-1.png': strToU8('<script>alert(1)</script>') }), { resize });
    expect(res.images).toEqual({});
    expect(res.rejected).toEqual([{ name: 'cards/red-1.png', reason: 'TYPE' }]);
  });

  it('ignores unrelated files but tells the player about them', async () => {
    const res = await readThemeZip(zip({ 'readme.txt': strToU8('hi'), 'cards/red-1.png': PNG }), { resize });
    expect(Object.keys(res.images)).toEqual(['cards/red-1']);
    expect(res.rejected).toEqual([{ name: 'readme.txt', reason: 'NAME' }]);
  });

  it('keeps only the first file for a duplicated key', async () => {
    const res = await readThemeZip(zip({ 'cards/red-1.png': PNG, 'cards/red-1.jpg': JPG }), { resize });
    expect(Object.keys(res.images)).toEqual(['cards/red-1']);
    expect(res.rejected).toEqual([{ name: 'cards/red-1.jpg', reason: 'DUPLICATE' }]);
  });

  it('rejects an image that is too large before decompressing it', async () => {
    const big = new Uint8Array(LIMITS.perImage + 1);
    big.set(PNG);
    const res = await readThemeZip(zip({ 'cards/red-1.png': big }), { resize });
    expect(res.rejected).toEqual([{ name: 'cards/red-1.png', reason: 'TOO_LARGE' }]);
  });

  it('refuses a broken zip', async () => {
    await expect(readThemeZip(new Blob([strToU8('not a zip at all')]), { resize })).rejects.toMatchObject({
      code: 'ZIP_INVALID',
    });
  });

  it('refuses a zip file larger than the limit', async () => {
    const huge = { size: LIMITS.zipFile + 1 } as Blob;
    await expect(readThemeZip(huge, { resize })).rejects.toBeInstanceOf(ThemeError);
  });

  it('refuses a zip with no usable image', async () => {
    await expect(readThemeZip(zip({ 'readme.txt': strToU8('hi') }), { resize })).rejects.toMatchObject({
      code: 'NO_IMAGES',
    });
  });
});
