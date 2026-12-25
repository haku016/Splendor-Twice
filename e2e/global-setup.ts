import { startControl, startServer, stopServer } from './support/server';

/** Runs in Playwright's main process; the returned function is the teardown. */
export default async function globalSetup() {
  await startServer({ fresh: true });
  const control = startControl();
  return async () => {
    control.close();
    await stopServer();
  };
}
