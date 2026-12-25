/** Browser resizer: decode, shrink to fit phones, re-encode as WebP (JPEG fallback). */
export async function resizeImage(blob: Blob, key: string): Promise<Blob> {
  const max = key === 'token/logo' ? 256 : 640;
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
    const encode = (type: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
    const webp = await encode('image/webp');
    if (webp && webp.type === 'image/webp') return webp;
    const jpeg = await encode(key === 'token/logo' ? 'image/png' : 'image/jpeg');
    if (!jpeg) throw new Error('encode failed');
    return jpeg;
  } finally {
    bitmap.close();
  }
}
