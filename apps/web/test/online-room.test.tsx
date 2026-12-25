import { setupGame } from '@encore/engine';
import { playerView } from '@encore/engine';
import type { RoomView } from '@encore/protocol';
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import type { Snapshot } from '../src/net/client';
import { OnlineRoom, type RoomConnection } from '../src/online/OnlineRoom';

function fakeConnection() {
  let push: (s: Snapshot) => void = () => {};
  const conn: RoomConnection & { [k: string]: ReturnType<typeof vi.fn> } = {
    start: vi.fn(),
    stop: vi.fn(),
    join: vi.fn(),
    startGame: vi.fn(),
    abandon: vi.fn(),
    act: vi.fn(() => true),
    takeOver: vi.fn(),
  };
  const create = (_code: string, onChange: (s: Snapshot) => void) => {
    push = onChange;
    return conn;
  };
  return { conn, create, emit: (s: Partial<Snapshot>) => act(() => push({ ...base, ...s })) };
}

const base: Snapshot = { conn: 'open', room: null, seatId: null, pending: false, error: null, retryAfterMs: null };

const lobby = (seats: Array<[string, string, boolean]>, you: string | null): RoomView => ({
  code: 'ABCDEF',
  status: 'lobby',
  hostId: 's1',
  seats: seats.map(([id, name, online]) => ({ id, name, online })),
  version: 1,
  game: null,
  log: [],
  abandonedBy: null,
  you,
});

function playing(you: string, offline: string | null = null): RoomView {
  const state = setupGame(
    [
      { id: 's1', name: 'Lan' },
      { id: 's2', name: 'Minh' },
    ],
    7,
  );
  return {
    ...lobby(
      [
        ['s1', 'Lan', offline !== 's1'],
        ['s2', 'Minh', offline !== 's2'],
      ],
      you,
    ),
    status: 'playing',
    version: 5,
    game: playerView(state, you),
  };
}

describe('OnlineRoom', () => {
  it('asks a newcomer for a name and a 6-digit PIN', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    f.emit({ room: lobby([], null) });
    fireEvent.input(screen.getByLabelText('Tên của bạn'), { target: { value: 'Lan' } });
    fireEvent.input(screen.getByLabelText('PIN 6 số'), { target: { value: '12a4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vào phòng' }));
    expect(screen.getByText('PIN gồm đúng 6 chữ số')).toBeInTheDocument();
    expect(f.conn.join).not.toHaveBeenCalled();
    fireEvent.input(screen.getByLabelText('PIN 6 số'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vào phòng' }));
    expect(f.conn.join).toHaveBeenCalledWith('Lan', '123456');
  });

  it('explains a wrong PIN and a lockout', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    f.emit({ room: lobby([['s1', 'Lan', false]], null), error: 'WRONG_PIN' });
    expect(screen.getByText('Sai PIN cho tên này')).toBeInTheDocument();
    f.emit({ room: lobby([['s1', 'Lan', false]], null), error: 'LOCKED', retryAfterMs: 4 * 60_000 });
    expect(screen.getByText('Sai PIN quá nhiều lần. Thử lại sau 4 phút')).toBeInTheDocument();
  });

  it('shows the lobby; only the host can start, and only with two players', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    f.emit({ room: lobby([['s1', 'Lan', true]], 's1'), seatId: 's1' });
    expect(screen.getByRole('heading', { name: 'Phòng ABCDEF' })).toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Bắt đầu ván' });
    expect(start).toBeDisabled();
    expect(screen.getByText('Cần ít nhất 2 người để bắt đầu')).toBeInTheDocument();
    f.emit({
      room: lobby(
        [
          ['s1', 'Lan', true],
          ['s2', 'Minh', true],
        ],
        's1',
      ),
      seatId: 's1',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu ván' }));
    expect(f.conn.startGame).toHaveBeenCalled();
  });

  it('tells a guest to wait for the host', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    f.emit({
      room: lobby(
        [
          ['s1', 'Lan', true],
          ['s2', 'Minh', true],
        ],
        's2',
      ),
      seatId: 's2',
    });
    expect(screen.queryByRole('button', { name: 'Bắt đầu ván' })).toBeNull();
    expect(screen.getByText('Chờ chủ phòng bắt đầu ván')).toBeInTheDocument();
  });

  it('locks the board while offline and names offline players', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    const room = playing('s1');
    const me = room.game!.players[room.game!.current]!.id;
    const view = playing(me, me === 's1' ? 's2' : 's1');
    f.emit({ room: view, seatId: me });
    expect(screen.getByText(/đang offline/)).toBeInTheDocument();
    // Connected and on turn: the bank is usable.
    expect(screen.getAllByRole('button', { name: /trong kho/ }).some((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
    f.emit({ room: view, seatId: me, conn: 'offline' });
    expect(screen.getByText('Mất kết nối. Đang thử lại…')).toBeInTheDocument();
    const bank = screen.getAllByRole('button', { name: /trong kho/ });
    expect(bank.length).toBeGreaterThan(0);
    for (const b of bank) expect(b).toBeDisabled();
  });

  it('stops on "opened elsewhere" and lets the player take the seat back here', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    f.emit({ conn: 'replaced' });
    expect(screen.getByText('Bạn đang mở phòng này ở nơi khác')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chơi ở tab này' }));
    expect(f.conn.takeOver).toHaveBeenCalled();
  });

  it('reports a missing room and an abandoned game', () => {
    const f = fakeConnection();
    render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    f.emit({ conn: 'notFound' });
    expect(screen.getByText('Không tìm thấy phòng')).toBeInTheDocument();
    f.emit({ room: { ...playing('s1'), status: 'abandoned', abandonedBy: 'Minh' }, seatId: 's1' });
    expect(screen.getByText('Minh đã bỏ ván')).toBeInTheDocument();
  });

  it('stops the connection when leaving the screen', () => {
    const f = fakeConnection();
    const { unmount } = render(<OnlineRoom code="ABCDEF" onExit={() => {}} createConnection={f.create} />);
    expect(f.conn.start).toHaveBeenCalled();
    act(() => unmount());
    expect(f.conn.stop).toHaveBeenCalled();
  });
});
