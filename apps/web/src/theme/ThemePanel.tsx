import { useState } from 'preact/hooks';
import { T } from '../i18n/vi';
import { THEME_KEYS } from './keys';
import { resizeImage } from './resize';
import { clearTheme, saveTheme, setFocus, type Focus } from './store';
import { bg, useTheme } from './ThemeContext';
import { ThemeError, readThemeZip, type RejectReason, type ThemeImport } from './zip';

const REASON: Record<RejectReason, string> = {
  NAME: 'tên file không đúng quy ước',
  TYPE: 'không phải ảnh PNG, JPG hoặc WebP',
  TOO_LARGE: 'ảnh lớn hơn 5 MB',
  DUPLICATE: 'trùng với một ảnh khác cùng tên',
  UNREADABLE: 'không đọc được ảnh',
};

const ERROR: Record<string, string> = {
  ZIP_TOO_LARGE: 'File zip lớn hơn 40 MB',
  ZIP_INVALID: 'File zip bị lỗi hoặc không đọc được',
  NO_IMAGES: 'Trong zip không có ảnh nào đúng tên quy ước',
  TOTAL_TOO_LARGE: 'Tổng dung lượng ảnh lớn hơn 40 MB',
};

const defaultRead = (file: Blob) => readThemeZip(file, { resize: resizeImage });

/** Import, preview, re-frame and delete a personal image pack. Everything stays on this device. */
export function ThemePanel({ read = defaultRead }: { read?: (file: Blob) => Promise<ThemeImport> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ThemeImport | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await read(file);
      await saveTheme(res.images);
      await theme.reload();
      setResult(res);
    } catch (e) {
      setError(e instanceof ThemeError ? (ERROR[e.code] ?? e.code) : 'Không lưu được bộ ảnh trên trình duyệt này');
    } finally {
      setBusy(false);
    }
  };

  const count = theme.customKeys.length;

  return (
    <section class="panel">
      <h2>{T.themeTitle}</h2>
      <p class="hint">
        {count > 0 ? `Đang dùng ${count}/${THEME_KEYS.length} ảnh của bạn.` : 'Đang dùng hình mặc định.'}
      </p>
      <label class="btn file-button">
        {busy ? 'Đang đọc…' : 'Nhập bộ ảnh'}
        <input
          type="file"
          accept=".zip,application/zip"
          aria-label="Nhập bộ ảnh"
          disabled={busy}
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            void onFile(input.files?.[0]).then(() => (input.value = ''));
          }}
        />
      </label>
      <p class="hint">{T.themeHelp}</p>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div role="status">
          <p>
            Đã nhập {Object.keys(result.images).length}/{THEME_KEYS.length} ảnh. Ảnh còn thiếu dùng hình mặc định.
          </p>
          {result.rejected.length > 0 && (
            <ul class="hint">
              {result.rejected.map((r) => (
                <li key={r.name}>
                  {r.name}: {REASON[r.reason]}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {count > 0 && (
        <>
          <details class="focus-editor">
            <summary>{T.themeAdjust}</summary>
            {theme.customKeys.sort().map((key) => (
              <FocusRow key={key} imageKey={key} />
            ))}
          </details>
          {confirmDelete ? (
            <div class="action-with-reason">
              <span class="reason">{T.themeDeleteConfirm}</span>
              <button
                type="button"
                class="btn primary"
                onClick={async () => {
                  await clearTheme();
                  await theme.reload();
                  setResult(null);
                  setConfirmDelete(false);
                }}
              >
                Xóa
              </button>
              <button type="button" class="btn" onClick={() => setConfirmDelete(false)}>
                {T.close}
              </button>
            </div>
          ) : (
            <button type="button" class="btn" onClick={() => setConfirmDelete(true)}>
              Xóa bộ ảnh
            </button>
          )}
        </>
      )}
    </section>
  );
}

function FocusRow({ imageKey }: { imageKey: string }) {
  const theme = useTheme();
  const img = theme.image(imageKey);
  const [focus, setLocal] = useState<Focus>(img.focus);
  const commit = async (f: Focus) => {
    await setFocus(imageKey, f);
    await theme.reload();
  };
  const shape = imageKey.startsWith('cards/') ? 'card' : imageKey.startsWith('nobles/') ? 'noble' : 'logo';
  return (
    <div class="focus-row">
      <span class={`focus-preview ${shape}`} style={bg({ ...img, focus })} aria-hidden="true" />
      <div class="focus-sliders">
        <span class="reason">{imageKey}</span>
        {(['x', 'y'] as const).map((axis) => (
          <input
            key={axis}
            type="range"
            min={0}
            max={100}
            value={focus[axis]}
            aria-label={`${axis === 'x' ? 'Vị trí ngang' : 'Vị trí dọc'} ${imageKey}`}
            onInput={(e) => setLocal({ ...focus, [axis]: Number((e.target as HTMLInputElement).value) })}
            onChange={(e) => void commit({ ...focus, [axis]: Number((e.target as HTMLInputElement).value) })}
          />
        ))}
      </div>
    </div>
  );
}
