import { legalActions, tokenTotal, type Action } from '@encore/engine';
import { describe, expect, it } from 'vitest';
import {
  LOCK_MS,
  MAX_FAILS,
  abandon,
  act,
  applyScenario,
  join,
  migrate,
  newRecord,
  resume,
  roomView,
  start,
  type RoomRecord,
} from '../../src/core';

const NOW = 1_700_000_000_000;

async function lobby(names: string[]): Promise<{ r: RoomRecord; seats: string[]; tokens: string[] }> {
  let r = newRecord('ABCDEF', NOW);
  const seats: string[] = [];
  const tokens: string[] = [];
  for (const name of names) {
    const res = await join(r, name, '123456', NOW);
    if (!res.ok) throw new Error(res.code);
    r = res.record;
    seats.push(res.seatId);
    tokens.push(res.token);
  }
  return { r, seats, tokens };
}

async function playing(n = 2) {
  const l = await lobby(['Lan', 'Minh', 'Hà', 'Quân'].slice(0, n));
  const s = start(l.r, l.seats[0]!, 42, NOW);
  if (!s.ok) throw new Error(s.code);
  return { ...l, r: s.record };
}

function currentSeat(r: RoomRecord): string {
  return r.game!.players[r.game!.current]!.id;
}

function firstLegal(r: RoomRecord): Action {
  return legalActions(r.game!, currentSeat(r))[0]!;
}

/** Prefers buying (most expensive tier first) so simulated games actually finish. */
function greedy(r: RoomRecord): Action {
  const legal = legalActions(r.game!, currentSeat(r));
  return [...legal].reverse().find((a) => a.type === 'buy') ?? legal[0]!;
}

describe('joining', () => {
  it('seats new names and issues a session token, storing only hashes', async () => {
    const { r, seats, tokens } = await lobby(['Lan', 'Minh']);
    expect(r.seats.map((s) => s.name)).toEqual(['Lan', 'Minh']);
    expect(r.hostId).toBe(seats[0]);
    expect(tokens[0]!.length).toBeGreaterThanOrEqual(22); // >= 128 bits in base64url
    const json = JSON.stringify(r);
    expect(json).not.toContain(tokens[0]);
    expect(json).not.toContain('123456');
  });

  it('treats the same name (any case) as a returning player who must know the PIN', async () => {
    const { r, seats } = await lobby(['Lan']);
    const wrong = await join(r, 'LAN', '000000', NOW);
    expect(wrong).toMatchObject({ ok: false, code: 'WRONG_PIN' });
    const right = await join(r, ' lan ', '123456', NOW);
    expect(right.ok && right.seatId).toBe(seats[0]);
    expect(right.ok && right.record.seats).toHaveLength(1);
  });

  it('rotates the token on a PIN login so the old device loses the seat', async () => {
    const { r, tokens } = await lobby(['Lan']);
    const again = await join(r, 'Lan', '123456', NOW);
    if (!again.ok) throw new Error(again.code);
    expect(await resume(again.record, tokens[0]!)).toBeNull();
    expect(await resume(again.record, again.token)).toBe(again.seatId);
  });

  it('locks a seat for a while after too many wrong PINs', async () => {
    let { r } = await lobby(['Lan']);
    for (let i = 0; i < MAX_FAILS; i++) {
      const res = await join(r, 'Lan', '999999', NOW);
      expect(res.ok).toBe(false);
      r = res.record;
    }
    const locked = await join(r, 'Lan', '123456', NOW + 1000);
    expect(locked).toMatchObject({ ok: false, code: 'LOCKED' });
    expect(!locked.ok && locked.retryAfterMs).toBeGreaterThan(0);
    const later = await join(locked.record, 'Lan', '123456', NOW + LOCK_MS + 1);
    expect(later.ok).toBe(true);
  });

  it('rejects empty or overlong names and a fifth player', async () => {
    const r = newRecord('ABCDEF', NOW);
    expect(await join(r, '   ', '123456', NOW)).toMatchObject({ ok: false, code: 'NAME_INVALID' });
    expect(await join(r, 'x'.repeat(25), '123456', NOW)).toMatchObject({ ok: false, code: 'NAME_INVALID' });
    const { r: full } = await lobby(['A', 'B', 'C', 'D']);
    expect(await join(full, 'E', '123456', NOW)).toMatchObject({ ok: false, code: 'ROOM_FULL' });
  });

  it('lets only existing players back in once the game has started', async () => {
    const { r, seats } = await playing(2);
    expect(await join(r, 'Newcomer', '123456', NOW)).toMatchObject({ ok: false, code: 'GAME_STARTED' });
    const back = await join(r, 'Minh', '123456', NOW);
    expect(back.ok && back.seatId).toBe(seats[1]);
  });
});

describe('starting', () => {
  it('needs the host and at least two players', async () => {
    const one = await lobby(['Lan']);
    expect(start(one.r, one.seats[0]!, 1, NOW)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_PLAYERS' });
    const two = await lobby(['Lan', 'Minh']);
    expect(start(two.r, two.seats[1]!, 1, NOW)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    const ok = start(two.r, two.seats[0]!, 1, NOW);
    expect(ok.ok && ok.record.status).toBe('playing');
    expect(ok.ok && ok.record.game!.players).toHaveLength(2);
  });
});

describe('actions', () => {
  it('applies a legal action, bumps the version and logs it', async () => {
    const { r } = await playing(2);
    const seat = currentSeat(r);
    const res = act(r, seat, { actionId: 'action-0001', expectedVersion: r.version, action: firstLegal(r) }, NOW);
    expect(res.ack).toEqual({ t: 'ack', actionId: 'action-0001', ok: true });
    expect(res.changed).toBe(true);
    expect(res.record.version).toBe(r.version + 1);
    expect(res.record.log).toHaveLength(1);
  });

  it('returns the earlier result for a duplicate actionId without applying it twice', async () => {
    const { r } = await playing(2);
    const seat = currentSeat(r);
    const msg = { actionId: 'action-0001', expectedVersion: r.version, action: firstLegal(r) };
    const first = act(r, seat, msg, NOW);
    const again = act(first.record, seat, msg, NOW);
    expect(again.changed).toBe(false);
    expect(again.ack).toEqual(first.ack);
    expect(again.record.version).toBe(first.record.version);
  });

  it('rejects a stale version without changing anything', async () => {
    const { r } = await playing(2);
    const res = act(r, currentSeat(r), { actionId: 'action-0002', expectedVersion: r.version - 1, action: firstLegal(r) }, NOW);
    expect(res.ack).toMatchObject({ ok: false, code: 'STALE_VERSION' });
    expect(res.changed).toBe(false);
    expect(res.record).toEqual(r);
  });

  it('rejects out-of-turn and wrong-phase actions via the engine', async () => {
    const { r, seats } = await playing(2);
    const other = seats.find((s) => s !== currentSeat(r))!;
    const res = act(r, other, { actionId: 'action-0003', expectedVersion: r.version, action: { type: 'takeSame', gem: 'red' } }, NOW);
    expect(res.ack).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' });
    expect(res.record.game).toEqual(r.game);
    const phase = act(r, currentSeat(r), { actionId: 'action-0004', expectedVersion: r.version, action: { type: 'discard', tokens: {} } }, NOW);
    expect(phase.ack).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
  });

  it('refuses actions before the game starts', async () => {
    const { r, seats } = await lobby(['Lan', 'Minh']);
    const res = act(r, seats[0]!, { actionId: 'action-0005', expectedVersion: r.version, action: { type: 'pass' } }, NOW);
    expect(res.ack).toMatchObject({ ok: false, code: 'GAME_NOT_RUNNING' });
  });

  it('marks the room finished when the engine finishes the game', async () => {
    let { r } = await playing(2);
    for (let i = 0; i < 2000 && r.status === 'playing'; i++) {
      const res = act(r, currentSeat(r), { actionId: `auto-${String(i).padStart(6, '0')}`, expectedVersion: r.version, action: greedy(r) }, NOW);
      r = res.record;
    }
    expect(r.status).toBe('finished');
  });
});

describe('views', () => {
  it('builds a per-viewer game view and never leaks hidden cards or secrets', async () => {
    const { r, seats } = await playing(2);
    const seat = currentSeat(r);
    const res = act(r, seat, { actionId: 'action-0006', expectedVersion: r.version, action: { type: 'reserveDeck', tier: 3 } }, NOW);
    const hidden = res.record.game!.players.find((p) => p.id === seat)!.reserved[0]!.cardId;
    const other = seats.find((s) => s !== seat)!;
    for (const viewer of [other, null]) {
      const v = roomView(res.record, viewer, new Set([seat]));
      const json = JSON.stringify(v);
      expect(json).not.toContain(`"${hidden}"`);
      expect(json).not.toMatch(/pinHash|tokenHash|salt|seed/);
      expect(v.you).toBe(viewer);
    }
    const mine = roomView(res.record, seat, new Set([seat]));
    expect(JSON.stringify(mine)).toContain(`"${hidden}"`);
    expect(mine.seats.find((s) => s.id === seat)!.online).toBe(true);
    expect(mine.seats.find((s) => s.id === other)!.online).toBe(false);
  });

  it('keeps the discard phase for the right seat after a reconnect', async () => {
    let { r } = await playing(2);
    // Give the current player 10 tokens, then take 3 more to force a discard.
    const seat = currentSeat(r);
    const p = r.game!.players.find((x) => x.id === seat)!;
    p.tokens = { white: 2, blue: 2, green: 2, red: 2, black: 2, gold: 0 };
    for (const g of ['white', 'blue', 'green', 'red', 'black'] as const) r.game!.bank[g] -= 2;
    r = act(r, seat, { actionId: 'action-0007', expectedVersion: r.version, action: { type: 'takeDifferent', gems: ['white', 'blue', 'green'] } }, NOW).record;
    expect(r.game!.phase).toBe('discard');
    const restored = migrate(JSON.parse(JSON.stringify(r)));
    const view = roomView(restored, seat, new Set());
    expect(view.game!.phase).toBe('discard');
    expect(view.game!.players[view.game!.current]!.id).toBe(seat);
  });
});

describe('abandon and migration', () => {
  it('lets a seated player abandon a running game', async () => {
    const { r, seats } = await playing(2);
    const res = abandon(r, seats[1]!, NOW);
    expect(res.ok && res.record.status).toBe('abandoned');
    expect(res.ok && res.record.abandonedBy).toBe('Minh');
  });

  it('upgrades and validates stored records', async () => {
    const { r } = await lobby(['Lan']);
    expect(migrate(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(() => migrate({ schemaVersion: 999 })).toThrow();
    expect(() => migrate(null)).toThrow();
  });
});

describe('test scenarios (local end-to-end runs only)', () => {
  it('brings the current player to 10 tokens so the next take forces a discard', async () => {
    const { r } = await playing(2);
    const res = applyScenario(r, 'discard', NOW);
    if (!res.ok) throw new Error(res.code);
    const seat = currentSeat(res.record);
    const p = res.record.game!.players.find((x) => x.id === seat)!;
    expect(tokenTotal(p.tokens)).toBe(10);
    expect(res.record.version).toBe(r.version + 1);
    const take = legalActions(res.record.game!, seat).find((a) => a.type === 'takeDifferent' && a.gems.length === 3)!;
    const after = act(res.record, seat, { actionId: 'scenario-take', expectedVersion: res.record.version, action: take }, NOW);
    expect(after.record.game!.phase).toBe('discard');
  });

  it('qualifies the current player for two nobles so the turn ends in a choice', async () => {
    const { r } = await playing(2);
    const res = applyScenario(r, 'nobles', NOW);
    if (!res.ok) throw new Error(res.code);
    const seat = currentSeat(res.record);
    const take = legalActions(res.record.game!, seat).find((a) => a.type === 'takeDifferent')!;
    const after = act(res.record, seat, { actionId: 'scenario-nobles', expectedVersion: res.record.version, action: take }, NOW);
    expect(after.record.game!.phase).toBe('chooseNoble');
  });

  it('keeps every card and token accounted for', async () => {
    const { r } = await playing(4);
    for (const name of ['discard', 'nobles'] as const) {
      const res = applyScenario(r, name, NOW);
      if (!res.ok) throw new Error(res.code);
      const g = res.record.game!;
      const cards = [
        ...Object.values(g.decks).flat(),
        ...Object.values(g.market).flat().filter((c) => c !== null),
        ...g.players.flatMap((p) => [...p.purchased, ...p.reserved.map((x) => x.cardId)]),
      ];
      expect(new Set(cards).size).toBe(90);
      for (const t of ['white', 'blue', 'green', 'red', 'black', 'gold'] as const) {
        const total = g.bank[t] + g.players.reduce((s, p) => s + p.tokens[t], 0);
        const before = r.game!.bank[t] + r.game!.players.reduce((s, p) => s + p.tokens[t], 0);
        expect(total).toBe(before);
      }
    }
  });

  it('refuses unknown scenarios and rooms that are not playing', async () => {
    const { r } = await playing(2);
    expect(applyScenario(r, 'nope', NOW)).toMatchObject({ ok: false });
    const { r: lobbyRoom } = await lobby(['Lan', 'Minh']);
    expect(applyScenario(lobbyRoom, 'discard', NOW)).toMatchObject({ ok: false, code: 'GAME_NOT_RUNNING' });
  });
});
