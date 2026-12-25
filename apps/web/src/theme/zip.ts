import { unzipSync } from 'fflate';
import { THEME_KEYS, keyForPath } from './keys';

export const LIMITS = {
  zipFile: 40 * 1024 * 1024,
  perImage: 5 * 1024 * 1024,
  totalImages: 40 * 1024 * 1024,
} as const;

export type ThemeErrorCode = 'ZIP_TOO_LARGE' | 'ZIP_INVALID' | 'NO_IMAGES' | 'TOTAL_TOO_LARGE';

export class ThemeError extends Error {
  constructor(readonly code: ThemeErrorCode) {
    super(code);
  }
}

export type RejectReason = 'NAME' | 'TYPE' | 'TOO_LARGE' | 'DUPLICATE' | 'UNREADABLE';

export interface ThemeImport {
  images: Record<string, Blob>;
  missing: string[];
  rejected: { name: string; reason: RejectReason }[];
}

export interface ThemeDeps {
  /** Shrinks an image for phones. Injected so tests can run without a canvas. */
  resize: (image: Blob, key: string) => Promise<Blob>;
}

/** Detect the real image type from its first bytes; file extensions are not trusted. */
export function sniffImage(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Read a theme pack in the browser. Nothing is uploaded.
 * Sizes are checked from the zip directory before any entry is decompressed.
 */
export async function readThemeZip(file: Blob, deps: ThemeDeps): Promise<ThemeImport> {
  if (file.size > LIMITS.zipFile) throw new ThemeError('ZIP_TOO_LARGE');

  const rejected: ThemeImport['rejected'] = [];
  const wanted = new Map<string, string>(); // zip path -> key
  let declaredTotal = 0;

  let entries: Record<string, Uint8Array>;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    entries = unzipSync(data, {
      filter: (f) => {
        if (f.name.endsWith('/')) return false;
        const key = keyForPath(f.name);
        if (!key) {
          if (!f.name.startsWith('__MACOSX/')) rejected.push({ name: f.name, reason: 'NAME' });
          return false;
        }
        if ([...wanted.values()].includes(key)) {
          rejected.push({ name: f.name, reason: 'DUPLICATE' });
          return false;
        }
        if (f.originalSize > LIMITS.perImage) {
          rejected.push({ name: f.name, reason: 'TOO_LARGE' });
          return false;
        }
        declaredTotal += f.originalSize;
        if (declaredTotal > LIMITS.totalImages) throw new ThemeError('TOTAL_TOO_LARGE');
        wanted.set(f.name, key);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ThemeError) throw e;
    throw new ThemeError('ZIP_INVALID');
  }

  const images: Record<string, Blob> = {};
  for (const [name, bytes] of Object.entries(entries)) {
    const key = wanted.get(name)!;
    const type = sniffImage(bytes);
    if (!type) {
      rejected.push({ name, reason: 'TYPE' });
      continue;
    }
    try {
      images[key] = await deps.resize(new Blob([bytes as BlobPart], { type }), key);
    } catch {
      rejected.push({ name, reason: 'UNREADABLE' });
    }
  }

  if (Object.keys(images).length === 0 && rejected.every((r) => r.reason === 'NAME')) {
    throw new ThemeError('NO_IMAGES');
  }
  return { images, missing: THEME_KEYS.filter((k) => !(k in images)), rejected };
}
