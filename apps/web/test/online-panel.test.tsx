import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { OnlinePanel } from '../src/online/OnlinePanel';

describe('OnlinePanel', () => {
  it('creates a room and opens it', async () => {
    const onRoom = vi.fn();
    render(<OnlinePanel onRoom={onRoom} createRoom={async () => 'K7MQ2D'} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phòng online' }));
    await waitFor(() => expect(onRoom).toHaveBeenCalledWith('K7MQ2D'));
  });

  it('says so when the server cannot be reached', async () => {
    render(<OnlinePanel onRoom={() => {}} createRoom={() => Promise.reject(new Error('down'))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phòng online' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tạo được phòng');
  });

  it('accepts a typed code in any case and rejects malformed ones', () => {
    const onRoom = vi.fn();
    render(<OnlinePanel onRoom={onRoom} />);
    const input = screen.getByLabelText('Mã phòng');
    const join = screen.getByRole('button', { name: 'Vào phòng' });
    fireEvent.input(input, { target: { value: 'k7mq0d' } });
    expect(join).toBeDisabled();
    fireEvent.input(input, { target: { value: ' k7mq2d ' } });
    fireEvent.click(join);
    expect(onRoom).toHaveBeenCalledWith('K7MQ2D');
  });
});
