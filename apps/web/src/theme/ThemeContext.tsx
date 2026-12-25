import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { defaultArtUrl } from './default-art';
import { DEFAULT_FOCUS, loadTheme, type Focus, type StoredImage } from './store';

export interface ThemeImage {
  url: string;
  focus: Focus;
  custom: boolean;
}

export interface Theme {
  image: (key: string) => ThemeImage;
  customKeys: string[];
  /** Re-read IndexedDB after an import, delete or focus change. */
  reload: () => Promise<void>;
}

const fallback: Theme = {
  image: (key) => ({ url: defaultArtUrl(key), focus: DEFAULT_FOCUS, custom: false }),
  customKeys: [],
  reload: async () => {},
};

const ThemeCtx = createContext<Theme>(fallback);

export function useTheme(): Theme {
  return useContext(ThemeCtx);
}

/** Theme changes only pictures; card data and rules never depend on it. */
export function ThemeProvider({
  children,
  load = loadTheme,
}: {
  children: ComponentChildren;
  load?: () => Promise<Record<string, StoredImage>>;
}) {
  const [images, setImages] = useState<Record<string, { url: string; focus: Focus }>>({});

  const reload = async () => {
    const stored = await load();
    setImages((old) => {
      for (const v of Object.values(old)) URL.revokeObjectURL(v.url);
      const next: Record<string, { url: string; focus: Focus }> = {};
      for (const [k, v] of Object.entries(stored)) next[k] = { url: URL.createObjectURL(v.blob), focus: v.focus };
      return next;
    });
  };

  useEffect(() => {
    void reload();
  }, []);

  const theme: Theme = {
    image: (key) => {
      const c = images[key];
      return c ? { url: c.url, focus: c.focus, custom: true } : fallback.image(key);
    },
    customKeys: Object.keys(images),
    reload,
  };
  return <ThemeCtx.Provider value={theme}>{children}</ThemeCtx.Provider>;
}

export function bg(img: ThemeImage): Record<string, string> {
  return { backgroundImage: `url("${img.url}")`, backgroundPosition: `${img.focus.x}% ${img.focus.y}%` };
}
