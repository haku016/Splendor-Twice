/** Hash routes so a reload on GitHub Pages never hits a 404. */
export type Route = { name: 'home' } | { name: 'local' } | { name: 'theme' } | { name: 'room'; code: string };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '');
  if (path === '/local') return { name: 'local' };
  if (path === '/theme') return { name: 'theme' };
  const room = /^\/room\/([A-Za-z0-9]{4,12})$/.exec(path);
  if (room) return { name: 'room', code: room[1]!.toUpperCase() };
  return { name: 'home' };
}
