import { describe, expect, it } from 'vitest';
import {
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  isRoomCode,
  isValidPin,
  nameKey,
  normalizeName,
  parseClientMessage,
  randomRoomCode,
} from '../src/index';

const ok = (raw: unknown) => parseClientMessage(JSON.stringify(raw));

describe('client messages', () => {
  it('accepts every message type', () => {
    expect(ok({ t: 'hello', v: PROTOCOL_VERSION }).ok).toBe(true);
    expect(ok({ t: 'hello', v: PROTOCOL_VERSION, token: 'a'.repeat(43) }).ok).toBe(true);
    expect(ok({ t: 'join', name: 'Lan', pin: '123456' }).ok).toBe(true);
    expect(ok({ t: 'start' }).ok).toBe(true);
    expect(ok({ t: 'abandon' }).ok).toBe(true);
    expect(ok({ t: 'ping' }).ok).toBe(true);
    expect(
      ok({ t: 'action', actionId: 'abcdef12', expectedVersion: 3, action: { type: 'takeDifferent', gems: ['red', 'blue', 'white'] } })
        .ok,
    ).toBe(true);
    expect(ok({ t: 'action', actionId: 'abcdef12', expectedVersion: 0, action: { type: 'discard', tokens: { red: 1, gold: 1 } } }).ok).toBe(
      true,
    );
  });

  it('rejects oversized, malformed and unknown messages', () => {
    expect(parseClientMessage('x'.repeat(MAX_MESSAGE_BYTES + 1))).toEqual({ ok: false, code: 'TOO_LARGE' });
    expect(parseClientMessage('{nope')).toEqual({ ok: false, code: 'BAD_JSON' });
    expect(ok({ t: 'steal' })).toEqual({ ok: false, code: 'BAD_SCHEMA' });
    expect(ok({ t: 'join', name: 'Lan', pin: '12345' }).ok).toBe(false);
    expect(ok({ t: 'join', name: 'x'.repeat(200), pin: '123456' }).ok).toBe(false);
    expect(ok({ t: 'action', actionId: 'abcdef12', expectedVersion: -1, action: { type: 'pass' } }).ok).toBe(false);
    expect(ok({ t: 'action', actionId: 'abcdef12', expectedVersion: 1, action: { type: 'takeSame', gem: 'purple' } }).ok).toBe(false);
    expect(ok({ t: 'action', actionId: 'abcdef12', expectedVersion: 1, action: { type: 'buy' } }).ok).toBe(false);
    expect(ok({ t: 'action', actionId: 'short', expectedVersion: 1, action: { type: 'pass' } }).ok).toBe(false);
  });

  it('never accepts a player id from the client', () => {
    const res = ok({ t: 'action', actionId: 'abcdef12', expectedVersion: 1, playerId: 'p2', action: { type: 'pass' } });
    expect(res.ok && 'playerId' in res.msg).toBe(false);
  });
});

describe('room codes, names and PINs', () => {
  it('builds 6-character codes without look-alike characters', () => {
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[O0I1]/);
    let n = 0;
    const rng = () => (n++ * 0.137) % 1;
    const code = randomRoomCode(rng);
    expect(code).toHaveLength(6);
    expect(isRoomCode(code)).toBe(true);
    expect(isRoomCode('ABC0EF')).toBe(false);
    expect(isRoomCode('abcdef')).toBe(false);
  });

  it('normalises names for display and comparison', () => {
    expect(normalizeName('  Minh   Nguyệt ')).toBe('Minh Nguyệt');
    expect(normalizeName('Nguye\u0302\u0303n')).toBe('Nguyễn');
    expect(nameKey('LAN')).toBe(nameKey('lan'));
  });

  it('accepts exactly six digits as a PIN', () => {
    expect(isValidPin('012345')).toBe(true);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('12345a')).toBe(false);
  });
});
