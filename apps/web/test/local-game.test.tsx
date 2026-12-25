import { fireEvent, render, screen, within } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { playerView, setupGame, type GameState } from '@encore/engine';
import { LocalGame } from '../src/local/LocalGame';
import { LocalSetup } from '../src/local/LocalSetup';
import { loadLocal, newLocalSave, type LocalSave } from '../src/local/storage';
import { Board } from '../src/ui/Board';

function save(curtain = true): LocalSave {
  const s = setupGame(
    [
      { id: 'p1', name: 'Lan' },
      { id: 'p2', name: 'Minh' },
    ],
    5,
  );
  s.players.sort((a, b) => a.id.localeCompare(b.id));
  return newLocalSave(s, curtain);
}

const token = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, còn`) });

describe('LocalSetup', () => {
  it('starts with two players and allows up to four', () => {
    const onStart = vi.fn();
    render(<LocalSetup onStart={onStart} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    const add = screen.getByRole('button', { name: 'Thêm người chơi' });
    fireEvent.click(add);
    fireEvent.click(add);
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    expect(add).toBeDisabled();
  });

  it('creates a game with the typed names, filling blanks and de-duplicating', () => {
    const onStart = vi.fn();
    render(<LocalSetup onStart={onStart} />);
    const [a, b] = screen.getAllByRole('textbox');
    fireEvent.input(a!, { target: { value: '  Lan ' } });
    fireEvent.input(b!, { target: { value: 'lan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    const started = onStart.mock.calls[0]![0] as LocalSave;
    const names = started.state.players.map((p) => p.name).sort();
    expect(names).toEqual(['Lan', 'lan (2)']);
  });
});

describe('LocalGame', () => {
  it('hides the table behind a curtain until the current player taps', () => {
    render(<LocalGame initial={save()} onExit={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Tới lượt Lan' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lấy token' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tôi là người này' }));
    expect(screen.queryByRole('heading', { name: 'Tới lượt Lan' })).toBeNull();
  });

  it('takes three gems through select-then-confirm and passes the turn', () => {
    render(<LocalGame initial={save(false)} onExit={() => {}} />);
    fireEvent.click(token('Trắng'));
    fireEvent.click(token('Lam'));
    const confirm = screen.getByRole('button', { name: 'Lấy token' });
    expect(confirm).toBeDisabled();
    expect(screen.getByText('Chọn đủ số màu khác nhau còn trong kho')).toBeInTheDocument();
    fireEvent.click(token('Lục'));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(screen.getByText(/Lan lấy Trắng, Lam, Lục/)).toBeInTheDocument();
    expect(screen.getByText(/Lượt của/)).toHaveTextContent('Minh');
  });

  it('shows the curtain for the next player after a move', () => {
    render(<LocalGame initial={save(true)} onExit={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tôi là người này' }));
    fireEvent.click(token('Đỏ'));
    fireEvent.click(token('Đỏ'));
    fireEvent.click(screen.getByRole('button', { name: 'Lấy token' }));
    expect(screen.getByRole('heading', { name: 'Tới lượt Minh' })).toBeInTheDocument();
  });

  it('saves after every move so a reload continues the game', () => {
    render(<LocalGame initial={save(false)} onExit={() => {}} />);
    fireEvent.click(token('Đỏ'));
    fireEvent.click(token('Đỏ'));
    fireEvent.click(screen.getByRole('button', { name: 'Lấy token' }));
    const saved = loadLocal();
    expect(saved?.state.turn).toBe(1);
    expect(saved?.state.players[0]!.tokens.red).toBe(2);
  });

  it('opens a card sheet with buy and reserve buttons that explain why they are off', () => {
    render(<LocalGame initial={save(false)} onExit={() => {}} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Thẻ .* cấp 1/ })[0]!);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Mua' })).toBeDisabled();
    expect(within(dialog).getByText(/Còn thiếu \d+ viên/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Giữ thẻ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/Lan giữ thẻ .* cấp 1 và nhận 1 vàng/)).toBeInTheDocument();
  });

  it('requires returning exactly the excess tokens', () => {
    const initial = save(false);
    const p = initial.state.players[0]!;
    p.tokens = { white: 2, blue: 2, green: 2, red: 2, black: 2, gold: 0 };
    for (const g of ['white', 'blue', 'green', 'red', 'black'] as const) initial.state.bank[g] -= 2;
    render(<LocalGame initial={initial} onExit={() => {}} />);
    fireEvent.click(token('Trắng'));
    fireEvent.click(token('Lam'));
    fireEvent.click(token('Lục'));
    fireEvent.click(screen.getByRole('button', { name: 'Lấy token' }));

    const dialog = screen.getByRole('dialog', { name: /Trả lại 3 viên/ });
    const confirm = within(dialog).getByRole('button', { name: 'Trả token' });
    expect(confirm).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Trả thêm 1 Đỏ' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Trả thêm 1 Đỏ' }));
    expect(confirm).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Trả thêm 1 Đen' }));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/Lượt của/)).toHaveTextContent('Minh');
  });
});

describe('noble choice', () => {
  it('asks to pick one of two qualifying nobles, then passes the turn', () => {
    const initial = save(false);
    const s = initial.state;
    s.nobles = ['n-pair-0', 'n-triple-0', 'n-pair-2'];
    // white 4, blue 4, green 3 qualifies for n-pair-0 and n-triple-0.
    const want: Record<string, number> = { white: 4, blue: 4, green: 3 };
    for (const [gem, n] of Object.entries(want)) {
      for (let i = 0; i < n; i++) {
        const id = `c1-${gem}-${i}`;
        for (const t of [1, 2, 3] as const) {
          s.decks[t] = s.decks[t].filter((x) => x !== id);
          s.market[t] = s.market[t].map((x) => (x === id ? s.decks[t].shift() ?? null : x));
        }
        s.players[0]!.purchased.push(id);
      }
    }
    render(<LocalGame initial={initial} onExit={() => {}} />);
    fireEvent.click(token('Đỏ'));
    fireEvent.click(token('Đỏ'));
    fireEvent.click(screen.getByRole('button', { name: 'Lấy token' }));
    const dialog = screen.getByRole('dialog', { name: /Chọn một/ });
    const choices = within(dialog).getAllByRole('button');
    expect(choices).toHaveLength(2);
    fireEvent.click(choices[0]!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/[Mm]ột quý tộc ghé thăm Lan/)).toBeInTheDocument();
    expect(screen.getByText(/Lượt của/)).toHaveTextContent('Minh');
  });
});

describe('Board privacy', () => {
  it("shows another player's face-down reservation as a card back", () => {
    const s: GameState = save().state;
    const hidden = s.decks[3].shift()!;
    s.players[0]!.reserved.push({ cardId: hidden, fromDeck: true });
    s.current = 1;
    render(
      <Board view={playerView(s, 'p2')} me="p2" legal={[]} check={() => null} onAction={() => {}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Lan/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Thẻ úp')).toBeInTheDocument();
    expect(dialog.innerHTML).not.toContain(hidden);
  });
});
