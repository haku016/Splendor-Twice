import { applyAction, legalActions, stateFromView, type Action } from '@encore/engine';
import { NAME_MAX, isValidPin, type RoomView } from '@encore/protocol';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { T, serverErrorText } from '../i18n/vi';
import { roomLink, roomSocketUrl } from '../net/api';
import { RoomClient, browserDeps, type Snapshot } from '../net/client';
import { loadSession, saveSession } from '../net/session';
import { Board } from '../ui/Board';

/** What this screen needs from a connection; tests pass a fake. */
export interface RoomConnection {
  start(): void;
  stop(): void;
  join(name: string, pin: string): void;
  startGame(): void;
  abandon(): void;
  act(action: Action): boolean;
  takeOver(): void;
}

export type CreateConnection = (code: string, onChange: (s: Snapshot) => void) => RoomConnection;

export const defaultConnection: CreateConnection = (code, onChange) =>
  new RoomClient({
    url: roomSocketUrl(code),
    token: loadSession(code),
    deps: browserDeps(),
    onToken: (t) => saveSession(code, t),
    onChange,
  });

const INITIAL: Snapshot = { conn: 'connecting', room: null, seatId: null, pending: false, error: null, retryAfterMs: null };

export function OnlineRoom({
  code,
  onExit,
  createConnection = defaultConnection,
}: {
  code: string;
  onExit: () => void;
  createConnection?: CreateConnection;
}) {
  const [snap, setSnap] = useState<Snapshot>(INITIAL);
  const conn = useRef<RoomConnection | null>(null);

  useEffect(() => {
    const c = createConnection(code, setSnap);
    conn.current = c;
    c.start();
    return () => {
      c.stop();
      conn.current = null;
    };
  }, [code]);

  const c = () => conn.current!;
  const { room } = snap;

  if (snap.conn === 'notFound') {
    return (
      <Notice title={T.notFoundTitle} hint={T.notFoundHint}>
        <button type="button" class="btn primary" onClick={onExit}>
          {T.backHome}
        </button>
      </Notice>
    );
  }
  if (snap.conn === 'replaced') {
    return (
      <Notice title={T.replacedTitle} hint={T.replacedHint}>
        <button type="button" class="btn primary" onClick={() => c().takeOver()}>
          {T.useHere}
        </button>
        <button type="button" class="btn" onClick={onExit}>
          {T.backHome}
        </button>
      </Notice>
    );
  }
  if (snap.conn === 'reload') {
    return (
      <Notice title={T.reloadTitle} hint={T.reloadHint}>
        <button type="button" class="btn primary" onClick={() => location.reload()}>
          {T.reloadButton}
        </button>
      </Notice>
    );
  }
  if (!room) {
    return (
      <Notice title={T.lobbyTitle(code)} hint={snap.conn === 'offline' ? T.offline : T.connecting}>
        <button type="button" class="btn" onClick={onExit}>
          {T.backHome}
        </button>
      </Notice>
    );
  }
  if (room.status === 'abandoned') {
    return (
      <Notice title={T.abandonedTitle(room.abandonedBy ?? '?')} hint="">
        <button type="button" class="btn primary" onClick={onExit}>
          {T.backHome}
        </button>
      </Notice>
    );
  }

  const seated = snap.seatId !== null && room.seats.some((s) => s.id === snap.seatId);
  if (!seated) return <JoinForm room={room} snap={snap} onJoin={(n, p) => c().join(n, p)} onExit={onExit} />;
  if (room.status === 'lobby') return <Lobby room={room} snap={snap} onStart={() => c().startGame()} onExit={onExit} />;
  return <OnlineBoard room={room} snap={snap} conn={c()} onExit={onExit} />;
}

function Notice({ title, hint, children }: { title: string; hint: string; children?: preact.ComponentChildren }) {
  return (
    <div class="home notice">
      <h1>{title}</h1>
      {hint && <p class="hint">{hint}</p>}
      {children}
    </div>
  );
}

function ConnLine({ snap }: { snap: Snapshot }) {
  const text = snap.conn === 'open' ? (snap.pending ? T.sending : T.connected) : snap.conn === 'offline' ? T.offline : T.connecting;
  return (
    <p class={`conn conn-${snap.conn}`} role="status" data-room-version={snap.room?.version ?? ''}>
      <span class="conn-dot" aria-hidden="true" />
      {text}
    </p>
  );
}

function JoinForm({
  room,
  snap,
  onJoin,
  onExit,
}: {
  room: RoomView;
  snap: Snapshot;
  onJoin: (name: string, pin: string) => void;
  onExit: () => void;
}) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const started = room.status !== 'lobby';
  const error = snap.error ? serverErrorText(snap.error, snap.retryAfterMs) : null;

  return (
    <div class="home">
      <header>
        <h1>{T.lobbyTitle(room.code)}</h1>
        <p class="tagline">{started ? T.pinHintReturning : T.pinHint}</p>
      </header>
      <form
        class="panel join-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!isValidPin(pin)) {
            setPinError(true);
            return;
          }
          setPinError(false);
          onJoin(name, pin);
        }}
      >
        <label class="form-field">
          <span>{T.yourName}</span>
          <input
            type="text"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="nickname"
            required
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <label class="form-field">
          <span>{T.pin}</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onInput={(e) => setPin(e.currentTarget.value)}
          />
        </label>
        {pinError && <p class="form-error">{T.pinInvalid}</p>}
        {error && (
          <p class="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn primary" disabled={snap.conn !== 'open'}>
          {T.enterRoom}
        </button>
      </form>
      <ConnLine snap={snap} />
      <button type="button" class="btn" onClick={onExit}>
        {T.backHome}
      </button>
    </div>
  );
}

function ShareButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = roomLink(code);
    try {
      if (navigator.share) {
        await navigator.share({ title: T.appName, text: T.lobbyTitle(code), url });
        return;
      }
    } catch {
      // Cancelled or blocked; fall back to copying.
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt(T.shareLink, url);
    }
  };
  return (
    <>
      <button type="button" class="btn" onClick={() => void share()}>
        {T.shareLink}
      </button>
      {copied && (
        <p class="hint" role="status">
          {T.linkCopied}
        </p>
      )}
    </>
  );
}

function Lobby({ room, snap, onStart, onExit }: { room: RoomView; snap: Snapshot; onStart: () => void; onExit: () => void }) {
  const isHost = room.hostId === snap.seatId;
  const enough = room.seats.length >= 2;
  return (
    <div class="home lobby">
      <header>
        <h1>{T.lobbyTitle(room.code)}</h1>
        <p class="room-code" aria-label={T.roomCode}>
          {room.code}
        </p>
      </header>
      <ShareButton code={room.code} />
      <section class="panel" aria-label={T.players}>
        <p class="section-label">{T.seatsCount(room.seats.length)}</p>
        <ul class="seat-list">
          {room.seats.map((s) => (
            <li key={s.id} class={s.online ? 'online' : 'offline'}>
              <span class="conn-dot" aria-hidden="true" />
              <span class="seat-name">{s.name}</span>
              {s.id === snap.seatId && <span class="seat-tag">{T.you}</span>}
              {s.id === room.hostId && <span class="seat-tag">{T.host}</span>}
            </li>
          ))}
        </ul>
      </section>
      {isHost ? (
        <>
          <button type="button" class="btn primary" disabled={!enough || snap.conn !== 'open'} onClick={onStart}>
            {T.startGame}
          </button>
          {!enough && <p class="hint">{T.needTwo}</p>}
        </>
      ) : (
        <p class="hint">{T.waitingHost}</p>
      )}
      {snap.error && (
        <p class="form-error" role="alert">
          {serverErrorText(snap.error, snap.retryAfterMs)}
        </p>
      )}
      <p class="hint">{T.pinHint}</p>
      <ConnLine snap={snap} />
      <button type="button" class="btn" onClick={onExit}>
        {T.leaveRoom}
      </button>
    </div>
  );
}

function OnlineBoard({ room, snap, conn, onExit }: { room: RoomView; snap: Snapshot; conn: RoomConnection; onExit: () => void }) {
  const me = snap.seatId!;
  const view = room.game!;
  // Rebuild a playable state from my view so the UI can reuse the engine's checks.
  const local = useMemo(() => stateFromView(view), [room.version, view]);
  const legal = useMemo(() => legalActions(local, me), [local, me]);
  const offline = room.seats.filter((s) => !s.online && s.id !== me);
  const live = snap.conn === 'open' && !snap.pending;

  return (
    <Board
      view={view}
      me={me}
      legal={legal}
      check={(a) => {
        const r = applyAction(local, me, a);
        return r.ok ? null : r.error;
      }}
      onAction={(a) => {
        conn.act(a);
      }}
      interactive={live}
      lastMove={room.log[room.log.length - 1]}
      offlineIds={offline.map((s) => s.id)}
      status={
        <>
          <ConnLine snap={snap} />
          {offline.length > 0 && <p class="conn-note">{T.offlinePlayers(offline.map((s) => s.name).join(', '))}</p>}
          {snap.error && (
            <p class="form-error" role="alert">
              {serverErrorText(snap.error, snap.retryAfterMs)}
            </p>
          )}
        </>
      }
      menuItems={[
        { label: T.shareLink, onClick: () => void navigator.clipboard?.writeText(roomLink(room.code)) },
        { label: T.openTheme, onClick: () => (location.hash = '#/theme') },
        { label: T.leaveRoom, onClick: onExit },
        { label: T.abandonOnline, onClick: () => conn.abandon(), confirm: T.abandonOnlineConfirm },
      ]}
      endActions={[{ label: T.backHome, onClick: onExit }]}
    />
  );
}
