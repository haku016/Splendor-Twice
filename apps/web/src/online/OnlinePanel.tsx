import { isRoomCode } from '@encore/protocol';
import { useState } from 'preact/hooks';
import { T } from '../i18n/vi';
import { createRoom as defaultCreateRoom } from '../net/api';

/** Home-screen entry to online play: create a room or type a code. */
export function OnlinePanel({
  onRoom,
  createRoom = defaultCreateRoom,
}: {
  onRoom: (code: string) => void;
  createRoom?: () => Promise<string>;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const clean = code.trim().toUpperCase();

  return (
    <section class="panel online-panel" aria-labelledby="online-title">
      <h2 id="online-title">{T.online}</h2>
      <button
        type="button"
        class="btn primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          try {
            onRoom(await createRoom());
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? T.creatingRoom : T.createRoom}
      </button>
      {failed && (
        <p class="form-error" role="alert">
          {T.createRoomFailed}
        </p>
      )}
      <form
        class="join-code"
        onSubmit={(e) => {
          e.preventDefault();
          if (isRoomCode(clean)) onRoom(clean);
        }}
      >
        <label class="form-field">
          <span>{T.roomCode}</span>
          <input
            type="text"
            value={code}
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            spellcheck={false}
            placeholder={T.roomCodeHint}
            onInput={(e) => setCode(e.currentTarget.value)}
          />
        </label>
        <button type="submit" class="btn" disabled={!isRoomCode(clean)}>
          {T.joinRoom}
        </button>
      </form>
    </section>
  );
}
