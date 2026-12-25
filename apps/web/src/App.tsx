import { useEffect, useState } from 'preact/hooks';
import { T } from './i18n/vi';
import { LocalGame } from './local/LocalGame';
import { LocalSetup } from './local/LocalSetup';
import { OnlinePanel } from './online/OnlinePanel';
import { OnlineRoom } from './online/OnlineRoom';
import { loadLocal, saveLocal, type LocalSave } from './local/storage';
import { parseRoute, type Route } from './router';
import { ThemePanel } from './theme/ThemePanel';

function useRoute(): [Route, (hash: string) => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return [route, (hash) => (location.hash = hash)];
}

export function App() {
  const [route, go] = useRoute();
  const [save, setSave] = useState<LocalSave | null>(() => loadLocal());

  if (route.name === 'theme') {
    return (
      <div class="home">
        <button type="button" class="btn back-button" onClick={() => (history.length > 1 ? history.back() : go('#/'))}>
          {T.back}
        </button>
        <ThemePanel />
      </div>
    );
  }

  if (route.name === 'room') {
    return <OnlineRoom key={route.code} code={route.code} onExit={() => go('#/')} />;
  }

  // The running game keeps its own state and saves every move; re-read it when returning to it.
  const current = route.name === 'local' ? (loadLocal() ?? save) : null;
  if (route.name === 'local' && current) {
    return (
      <LocalGame
        key={current.state.players.map((p) => p.id).join()}
        initial={current}
        onExit={() => {
          setSave(loadLocal());
          go('#/');
        }}
      />
    );
  }

  return (
    <div class="home">
      <header>
        <h1>{T.appName}</h1>
        <p class="tagline">{T.tagline}</p>
      </header>
      {save && save.state.phase !== 'finished' && (
        <button type="button" class="btn primary" onClick={() => go('#/local')}>
          {T.continueGame}
        </button>
      )}
      <OnlinePanel onRoom={(code) => go(`#/room/${code}`)} />
      <LocalSetup
        onStart={(s) => {
          saveLocal(s);
          setSave(s);
          go('#/local');
        }}
      />
      <ThemePanel />
    </div>
  );
}
