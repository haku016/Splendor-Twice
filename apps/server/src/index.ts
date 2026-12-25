import { isRoomCode, randomRoomCode } from '@encore/protocol';

export { Room } from './room';

function allowedOrigins(env: Env): string[] {
  return env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
}

function cors(origin: string): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function cryptoRng(): () => number {
  return () => crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    // Only our own pages may talk to the server. This is an extra layer; seats still need a token.
    const originOk = origin !== null && allowedOrigins(env).includes(origin);

    if (url.pathname === '/api/health') return Response.json({ ok: true });

    if (url.pathname === '/api/rooms') {
      if (!originOk) return new Response('forbidden origin', { status: 403 });
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
      if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
      const rng = cryptoRng();
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomRoomCode(rng);
        if (await env.ROOMS.getByName(code).create(code)) {
          return Response.json({ code }, { status: 201, headers: cors(origin) });
        }
      }
      return new Response('could not allocate a room', { status: 503, headers: cors(origin) });
    }

    const ws = /^\/api\/rooms\/([A-Z0-9]+)\/ws$/.exec(url.pathname);
    if (ws) {
      const code = ws[1]!;
      if (!isRoomCode(code)) return new Response('not found', { status: 404 });
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('expected websocket', { status: 426 });
      }
      if (!originOk) return new Response('forbidden origin', { status: 403 });
      return env.ROOMS.getByName(code).fetch(request);
    }

    // Local browser tests only. Deploys never set E2E_HOOKS, so this route does not exist there.
    const hook = /^\/api\/test\/rooms\/([A-Z0-9]+)\/scenario\/([a-z]+)$/.exec(url.pathname);
    if (hook && request.method === 'POST' && (env as { E2E_HOOKS?: string }).E2E_HOOKS === '1') {
      const ok = await env.ROOMS.getByName(hook[1]!).scenario(hook[2]!);
      return new Response(null, { status: ok ? 204 : 409 });
    }

    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
