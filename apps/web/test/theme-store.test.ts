import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearTheme, loadTheme, saveTheme, setFocus } from '../src/theme/store';

const blob = (s: string) => new Blob([s], { type: 'image/webp' });

describe('theme store (IndexedDB)', () => {
  beforeEach(async () => {
    await clearTheme();
  });

  it('starts empty', async () => {
    expect(await loadTheme()).toEqual({});
  });

  it('saves images with a centred focus and loads them back', async () => {
    await saveTheme({ 'cards/red-1': blob('a'), 'nobles/01': blob('b') });
    const loaded = await loadTheme();
    expect(Object.keys(loaded).sort()).toEqual(['cards/red-1', 'nobles/01']);
    expect(loaded['cards/red-1']!.focus).toEqual({ x: 50, y: 30 });
    expect(await loaded['cards/red-1']!.blob.text()).toBe('a');
  });

  it('replaces the previous pack on a new import', async () => {
    await saveTheme({ 'cards/red-1': blob('a') });
    await saveTheme({ 'nobles/02': blob('c') });
    expect(Object.keys(await loadTheme())).toEqual(['nobles/02']);
  });

  it('remembers a focus point per image', async () => {
    await saveTheme({ 'cards/red-1': blob('a') });
    await setFocus('cards/red-1', { x: 20, y: 80 });
    expect((await loadTheme())['cards/red-1']!.focus).toEqual({ x: 20, y: 80 });
  });

  it('clears everything', async () => {
    await saveTheme({ 'cards/red-1': blob('a') });
    await clearTheme();
    expect(await loadTheme()).toEqual({});
  });
});
