import { describe, expect, it } from 'vitest';
import { roomSocketUrl } from '../src/net/api';
import { loadSession, saveSession } from '../src/net/session';

describe('session storage', () => {
  it('keeps one token per room and can forget it', () => {
    saveSession('ABCDEF', 'tok');
    expect(loadSession('ABCDEF')).toBe('tok');
    expect(loadSession('GHJKLM')).toBeNull();
    saveSession('ABCDEF', null);
    expect(loadSession('ABCDEF')).toBeNull();
  });

  it('ignores corrupted entries', () => {
    localStorage.setItem('encore.session.ABCDEF', '{oops');
    expect(loadSession('ABCDEF')).toBeNull();
  });
});

describe('server urls', () => {
  it('uses wss for https servers and ws for local ones', () => {
    expect(roomSocketUrl('ABCDEF', 'https://encore.example.workers.dev')).toBe('wss://encore.example.workers.dev/api/rooms/ABCDEF/ws');
    expect(roomSocketUrl('ABCDEF', 'http://localhost:8787')).toBe('ws://localhost:8787/api/rooms/ABCDEF/ws');
  });
});
