import { useEffect, useState } from 'preact/hooks';
import { T } from './i18n/vi';
import { LocalGame } from './local/LocalGame';
import { LocalSetup } from './local/LocalSetup';
import { loadLocal, saveLocal, type LocalSave } from './local/storage';
import { parseRoute, type Route } from './router';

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

  if (route.name === 'local' && save) {
    return (
      <LocalGame
        key={save.state.players.map((p) => p.id).join() + save.state.turn}
        initial={save}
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
      <LocalSetup
        onStart={(s) => {
          saveLocal(s);
          setSave(s);
          go('#/local');
        }}
      />
    </div>
  );
}
