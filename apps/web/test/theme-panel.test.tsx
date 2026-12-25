import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemePanel } from '../src/theme/ThemePanel';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { clearTheme } from '../src/theme/store';
import { readThemeZip } from '../src/theme/zip';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const read = (file: Blob) => readThemeZip(file, { resize: async (b) => b });

function zipFile(files: Record<string, Uint8Array>, name = 'pack.theme.zip'): File {
  return new File([zipSync(files)], name, { type: 'application/zip' });
}

function mount() {
  // jsdom lacks object URLs.
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  return render(
    <ThemeProvider>
      <ThemePanel read={read} />
    </ThemeProvider>,
  );
}

async function upload(file: File) {
  const input = screen.getByLabelText('Nhập bộ ảnh') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

describe('ThemePanel', () => {
  beforeEach(async () => {
    await clearTheme();
  });

  it('imports a zip, says what is missing, and keeps it after a reload', async () => {
    const view = mount();
    await upload(zipFile({ 'cards/red-1.png': PNG, 'nobles/03.png': PNG }));
    expect(await screen.findByText('Đã nhập 2/26 ảnh. Ảnh còn thiếu dùng hình mặc định.')).toBeInTheDocument();

    view.unmount();
    mount();
    expect(await screen.findByText(/Đang dùng 2\/26 ảnh của bạn/)).toBeInTheDocument();
  });

  it('deletes the imported pack', async () => {
    mount();
    await upload(zipFile({ 'cards/red-1.png': PNG }));
    await screen.findByText(/Đã nhập 1\/26/);
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ ảnh' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa' }));
    expect(await screen.findByText('Đang dùng hình mặc định.')).toBeInTheDocument();
  });

  it('explains a broken zip without changing the current pack', async () => {
    mount();
    await upload(new File([strToU8('nope')], 'bad.zip', { type: 'application/zip' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('File zip bị lỗi hoặc không đọc được');
    expect(screen.getByText('Đang dùng hình mặc định.')).toBeInTheDocument();
  });

  it('lists files it skipped and why', async () => {
    mount();
    await upload(zipFile({ 'cards/red-1.png': PNG, 'cards/blue-1.png': strToU8('fake'), 'notes.txt': strToU8('x') }));
    await screen.findByText(/Đã nhập 1\/26/);
    expect(screen.getByText(/cards\/blue-1.png: không phải ảnh PNG, JPG hoặc WebP/)).toBeInTheDocument();
    expect(screen.getByText(/notes.txt: tên file không đúng quy ước/)).toBeInTheDocument();
  });

  it('lets the player move the focus point of an imported picture', async () => {
    mount();
    await upload(zipFile({ 'nobles/01.png': PNG }));
    await screen.findByText(/Đã nhập 1\/26/);
    const slider = screen.getByLabelText('Vị trí dọc nobles/01') as HTMLInputElement;
    fireEvent.input(slider, { target: { value: '80' } });
    fireEvent.change(slider, { target: { value: '80' } });
    await waitFor(() => expect(slider.value).toBe('80'));
  });
});
