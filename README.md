# Encore

A gem-collecting card game for 2–4 friends, played in the browser on phones or desktops.
The interface is in Vietnamese. The default look is original hand-drawn art with a
"romance movie night" mood: love letters, umbrellas in the rain, roses and clapperboards.

- **Play on one device**: pass the phone around; a curtain hides private cards between turns.
- **Play online**: create a room, share the 6-character code or link, join with a name and a
  6-digit PIN. Reloading, switching devices or losing the connection never loses the game.
- **Your own images**: import a zip of pictures. It stays on your device (IndexedDB) and is
  never uploaded.

## How it is built

```
packages/engine/    game rules in plain TypeScript, with tests
packages/protocol/  messages shared by the browser and the server
apps/web/           Vite + Preact interface (GitHub Pages)
apps/server/        Cloudflare Worker + one Durable Object per room
e2e/                Playwright tests with real browsers and a local server
.github/workflows/  CI on pull requests, deploy on push to main
```

The server owns the game. Each move is checked by the engine, stored in the room's Durable
Object, and only then sent to players. Every player gets their own view: deck order, the
random seed and other players' face-down reservations are never sent.

## Running it locally

Requires Node.js 26 and npm.

```sh
npm install
npm run dev -w @encore/server     # game server on http://localhost:8787
npm run dev -w @encore/web        # interface on http://localhost:5173
```

Checks:

```sh
npm run typecheck
npm test                 # engine, protocol, server (incl. Workers runtime), web
npm run check:credits    # every image in the repo has a CREDITS.md row
npx playwright install chromium
npm run e2e              # full games, reloads, server restart, dropped connections
```

## Image packs

The "Nhập bộ ảnh" button accepts a `.zip` with WebP, PNG or JPG files named:

| Path | What it is |
|---|---|
| `nobles/01` … `nobles/10` | noble tiles |
| `cards/{white,blue,green,red,black}-{1,2,3}` | card art by bonus colour and tier |
| `token/logo` | the logo in the middle of every token |

Missing files fall back to the default art. Images are resized on the device and you can
adjust the crop so faces stay visible. Images change only the look, never the rules or the
cards. Keep personal packs out of the repo: `theme-private/` and `*.theme.zip` are ignored.

## Deploying

Pushing to `main` runs all checks, deploys the server with Wrangler, then builds the
interface with the server's address and publishes it to GitHub Pages.

One-time setup:

1. In Cloudflare, create an account API token from the **Edit Cloudflare Workers** template,
   limited to your one account, and make sure the workers.dev subdomain is enabled.
2. In the GitHub repository, add the secrets `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` (Settings → Secrets and variables → Actions).
3. In Settings → Pages, set the source to **GitHub Actions**.

If the Pages address is not `https://<user>.github.io`, add it to `ALLOWED_ORIGINS` in
`apps/server/wrangler.jsonc`.

## Disclaimer

This is a personal, non-commercial fan project made for a small group of
friends. It is not affiliated with, sponsored by, or endorsed by TWICE,
JYP Entertainment, or the publisher of Splendor. All names and trademarks
belong to their respective owners.

This repository does not include album covers or logos. Players may import
their own image pack, which is stored only on their device. Sources and
licenses for any photos included in this repository are listed in CREDITS.md.

If you own any content here and would like it removed, please open an issue.
