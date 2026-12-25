import 'fake-indexeddb/auto';
import { fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App';

const token = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, còn`) });

describe('App navigation', () => {
  it('keeps the local game when visiting the image pack page and coming back', async () => {
    location.hash = '#/';
    render(<App />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    // Navigation goes through a hashchange event, which jsdom fires asynchronously.
    await screen.findByRole('button', { name: /^Đỏ, còn/ });
    fireEvent.click(token('Đỏ'));
    fireEvent.click(token('Đỏ'));
    fireEvent.click(screen.getByRole('button', { name: 'Lấy token' }));
    expect(token('Đỏ')).toHaveAccessibleName(/còn 2 viên/);

    location.hash = '#/theme';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByRole('button', { name: 'Quay lại' })).toBeInTheDocument();

    location.hash = '#/local';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByRole('button', { name: /^Đỏ, còn 2 viên/ })).toBeInTheDocument();
  });
});
