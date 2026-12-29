import { expect, test, type Browser } from '@playwright/test';
import { restartServer, scenario } from '../support/server';
import {
  activeSeat,
  createRoom,
  dockCoversNothing,
  fillJoin,
  joinRoom,
  newPlayer,
  noHorizontalScroll,
  playStep,
  openBrowser,
  seatOf,
  startGame,
  chooseAction,
  perform,
  waitView,
  welcomeCount,
  whoseTurn,
  type Player,
} from '../support/online';

const NAMES = ['Lan', 'Minh Nguyệt', 'Hà', 'Quân'];

async function room(browser: Browser, n: number, opts: object) {
  const players: Player[] = [];
  for (const name of NAMES.slice(0, n)) players.push(await newPlayer(browser, name, '135790', opts));
  const code = await createRoom(players[0]!);
  for (const p of players.slice(1)) await joinRoom(p, code);
  await startGame(players);
  return { code, players };
}

/** Pick the browser options of the current project (viewport, touch, user agent). */
function deviceOptions(info: { project: { use: Record<string, unknown> } }) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = info.project.use;
  return { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } as object;
}

test.describe('online', () => {
  test.describe.configure({ timeout: 6 * 60_000 });

  test('lobby: create, share code, join and start', { tag: '@layout' }, async ({ browser }, info) => {
    const opts = deviceOptions(info);
    const host = await newPlayer(browser, 'Lan', '135790', opts);
    const code = await createRoom(host);
    await expect(host.page.getByRole('heading', { name: `Phòng ${code}` })).toBeVisible();
    await expect(host.page.getByRole('button', { name: 'Bắt đầu ván' })).toBeDisabled();
    await noHorizontalScroll(host.page);
    await host.page.screenshot({ path: `test-results/shots/${info.project.name}-lobby.png`, fullPage: true, animations: 'disabled' });

    const guest = await newPlayer(browser, 'Minh Nguyệt', '246802', opts);
    await guest.page.goto(`/#/room/${code}`);
    await guest.page.screenshot({ path: `test-results/shots/${info.project.name}-join.png`, fullPage: true, animations: 'disabled' });
    await fillJoin(guest);
    await expect(host.page.locator('.seat-list li')).toHaveCount(2);
    await expect(guest.page.getByText('Chờ chủ phòng bắt đầu ván')).toBeVisible();
    await startGame([host, guest]);
    for (const p of [host, guest]) await expect(p.page.locator('.dock')).toBeVisible();
    await host.context.close();
    await guest.context.close();
  });

  for (const n of [2, 4]) {
    test(`${n} players play a full game to the end screen`, { tag: n === 2 ? ['@layout'] : [] }, async ({ browser }, info) => {
      const { players } = await room(browser, n, deviceOptions(info));
      let steps = 0;
      while (players[0]!.view()!.status === 'playing') {
        if (steps % 15 === 0) {
          const turn = whoseTurn(players);
          await noHorizontalScroll(turn.page);
          await dockCoversNothing(turn.page);
          if (steps === 30) {
            await turn.page.evaluate(() => window.scrollTo(0, 0));
            await turn.page.screenshot({ path: `test-results/shots/${info.project.name}-online-${n}p.png`, fullPage: true, animations: 'disabled' });
          }
        }
        await playStep(players);
        steps++;
        expect(steps, 'game did not finish').toBeLessThan(600);
      }
      const final = players[0]!.view()!;
      expect(final.status).toBe('finished');
      for (const p of players) {
        await expect(p.page.getByRole('dialog', { name: /thắng!|Đồng hạng nhất/ })).toBeVisible();
        await noHorizontalScroll(p.page);
      }
      // Everyone saw the same result.
      const scores = (v = players[0]!.view()!) => v.game!.players.map((x) => x.purchased.length).join();
      for (const p of players) expect(scores(p.view()!)).toBe(scores());
      for (const p of players) await p.context.close();
    });
  }
  test('reload keeps seat, tokens and turn: my turn, their turn, discard and noble choice', async ({ browser }, info) => {
    const { code, players } = await room(browser, 2, deviceOptions(info));
    const check = async (p: Player, expectTurn: boolean) => {
      const before = p.view()!;
      const seat = seatOf(p);
      const w = welcomeCount(p.page);
      await p.page.reload();
      await expect.poll(() => welcomeCount(p.page)).toBeGreaterThan(w);
      const after = await waitView(p, (v) => v.you === seat && v.version === before.version);
      expect(after.game).toEqual(before.game);
      // Straight back to the board: no name or PIN asked.
      await expect(p.page.getByLabel('Tên của bạn')).toHaveCount(0);
      await expect(p.page.locator('.dock')).toBeVisible();
      if (expectTurn) await expect(p.page.getByText('Lượt của bạn').first()).toBeVisible();
    };

    const turn = whoseTurn(players);
    const idle = players.find((p) => p !== turn)!;
    await check(turn, true);
    await check(idle, false);

    // Discard phase: 10 tokens, then take three more.
    let v = turn.view()!;
    await scenario(code, 'discard');
    for (const p of players) await waitView(p, (x) => x.version > v.version);
    v = turn.view()!;
    await perform(turn.page, v, seatOf(turn), chooseAction(v, seatOf(turn), 'take'));
    await waitView(turn, (x) => x.game!.phase === 'discard');
    await check(turn, true);
    await expect(turn.page.getByRole('heading', { name: /Bạn có quá 10 token/ })).toBeVisible();
    await playStep(players);

    // Noble choice: the next player qualifies for two nobles at once.
    const chooser = whoseTurn(players);
    v = chooser.view()!;
    await scenario(code, 'nobles');
    for (const p of players) await waitView(p, (x) => x.version > v.version);
    v = chooser.view()!;
    await perform(chooser.page, v, seatOf(chooser), chooseAction(v, seatOf(chooser), 'take'));
    let phase = (await waitView(chooser, (x) => x.version > v.version)).game!.phase;
    if (phase === 'discard') {
      await playStep(players);
      phase = chooser.view()!.game!.phase;
    }
    expect(phase).toBe('chooseNoble');
    await check(chooser, true);
    await expect(chooser.page.getByRole('heading', { name: 'Hai quý tộc muốn ghé thăm. Chọn một' })).toBeVisible();
    await playStep(players);
    expect(chooser.view()!.game!.players.find((p) => p.id === seatOf(chooser))!.nobles).toHaveLength(1);
    for (const p of players) await p.context.close();
  });

  test('closing the browser and everyone leaving at once does not lose the game', async ({ browser }, info) => {
    const opts = deviceOptions(info);
    const { code, players } = await room(browser, 3, opts);
    for (let i = 0; i < 4; i++) await playStep(players);
    const before = players[0]!.view()!;
    const seats = players.map(seatOf);
    const storage = await Promise.all(players.map((p) => p.context.storageState()));
    for (const p of players) await p.context.close();
    for (const [i, p] of players.entries()) {
      await openBrowser(p, browser, opts, storage[i]);
      await p.page.goto(`/#/room/${code}`);
    }
    for (const [i, p] of players.entries()) {
      // Everyone is back in their own seat and sees the whole table online again.
      const v = await waitView(p, (x) => x.you === seats[i] && x.seats.every((s) => s.online));
      expect(v.version).toBe(before.version);
    }
    await playStep(players);
    for (const p of players) await p.context.close();
  });

  test('cleared storage: back in with name and PIN; the old tab is told', async ({ browser }, info) => {
    const { players } = await room(browser, 2, deviceOptions(info));
    const p = players[1]!;
    const seat = seatOf(p);
    // Another browser (e.g. Zalo's in-app browser) with no stored session.
    const other = await newPlayer(browser, p.name, p.pin, deviceOptions(info));
    await other.page.goto(p.page.url());
    await expect(other.page.getByText('Ván đã bắt đầu. Nhập đúng tên và PIN bạn đã đặt để vào lại ghế.')).toBeVisible();
    await fillJoin(other, '000000');
    await expect(other.page.getByText('Sai PIN cho tên này')).toBeVisible();
    await fillJoin(other);
    await waitView(other, (v) => v.you === seat);
    await expect(p.page.getByText('Bạn đang mở phòng này ở nơi khác')).toBeVisible();
    await playStep([players[0]!, other]);
    await other.context.close();
    for (const x of players) await x.context.close();
  });

  test('five wrong PINs lock the seat for a while', async ({ browser }, info) => {
    const opts = deviceOptions(info);
    const host = await newPlayer(browser, 'Lan', '135790', opts);
    const code = await createRoom(host);
    const intruder = await newPlayer(browser, 'Lan', '999999', opts);
    await intruder.page.goto(`/#/room/${code}`);
    for (let i = 0; i < 4; i++) {
      await fillJoin(intruder);
      await expect(intruder.page.getByText('Sai PIN cho tên này')).toBeVisible();
    }
    await fillJoin(intruder);
    await expect(intruder.page.getByText(/Sai PIN quá nhiều lần. Thử lại sau \d+ phút/)).toBeVisible();
    // Even the right PIN is refused while locked.
    await fillJoin(intruder, '135790');
    await expect(intruder.page.getByText(/Sai PIN quá nhiều lần/)).toBeVisible();
    await host.context.close();
    await intruder.context.close();
  });

  test('a server restart mid-game keeps the game and everyone reconnects', async ({ browser }, info) => {
    const { players } = await room(browser, 2, deviceOptions(info));
    for (let i = 0; i < 3; i++) await playStep(players);
    const before = players.map((p) => p.view()!);
    const counts = players.map((p) => welcomeCount(p.page));
    await restartServer();
    for (const [i, p] of players.entries()) {
      await expect.poll(() => welcomeCount(p.page), { timeout: 30_000 }).toBeGreaterThan(counts[i]!);
      await expect(p.page.getByRole('status').filter({ hasText: 'Đã kết nối' })).toBeVisible();
      const v = await waitView(p, (x) => x.version === before[i]!.version);
      expect(v.game).toEqual(before[i]!.game);
    }
    await playStep(players);
    for (const p of players) await p.context.close();
  });

  test('a connection that drops right after sending a move counts the move once', async ({ browser }, info) => {
    const { players } = await room(browser, 2, deviceOptions(info));
    const turn = whoseTurn(players);
    const idle = players.find((p) => p !== turn)!;
    const seat = seatOf(turn);
    let cutNext = false;
    let cuts = 0;
    await turn.page.routeWebSocket(/\/api\/rooms\/[A-Z0-9]+\/ws$/, (ws) => {
      const server = ws.connectToServer();
      let cut = false;
      ws.onMessage((m) => {
        server.send(m);
        if (cutNext && typeof m === 'string' && (JSON.parse(m) as { t: string }).t === 'action') {
          // The server receives the move, but the player never hears back.
          cutNext = false;
          cut = true;
          cuts++;
          setTimeout(() => {
            ws.close({ code: 4000, reason: 'network drop' });
            server.close();
          }, 30);
        }
      });
      server.onMessage((m) => {
        if (!cut) ws.send(m);
      });
    });
    await turn.page.reload();
    await expect(turn.page.locator('.dock')).toBeVisible();
    await expect(turn.page.getByRole('status').filter({ hasText: 'Đã kết nối' })).toBeVisible();

    const v = idle.view()!;
    const tokensBefore = v.game!.players.find((p) => p.id === seat)!.tokens;
    const action = chooseAction(v, seat, 'take');
    expect(action.type).toBe('takeDifferent');
    cutNext = true;
    await perform(turn.page, v, seat, action);
    await expect.poll(() => cuts).toBe(1);
    await waitView(idle, (x) => x.version === v.version + 1);
    // The player reconnects and resends the same move; it must not apply twice.
    await expect(turn.page.getByRole('status').filter({ hasText: 'Đã kết nối' })).toBeVisible({ timeout: 20_000 });
    await idle.page.waitForTimeout(1500);
    const after = idle.view()!;
    expect(after.version).toBe(v.version + 1);
    const tokensAfter = after.game!.players.find((p) => p.id === seat)!.tokens;
    const gained = Object.keys(tokensAfter).reduce((s, k) => s + tokensAfter[k as keyof typeof tokensAfter] - tokensBefore[k as keyof typeof tokensBefore], 0);
    expect(gained).toBe(action.type === 'takeDifferent' ? action.gems.length : 2);
    expect(activeSeat(after)).not.toBe(seat);
    for (const p of players) await p.context.close();
  });

  test('two tabs on one seat do not fight over the connection', async ({ browser }, info) => {
    const { players } = await room(browser, 2, deviceOptions(info));
    const p = players[0]!;
    const tab2 = await p.context.newPage();
    await tab2.goto(p.page.url());
    await expect(p.page.getByText('Bạn đang mở phòng này ở nơi khác')).toBeVisible();
    await expect(tab2.locator('.dock')).toBeVisible();
    // Neither tab grabs the seat back on its own.
    await tab2.waitForTimeout(12_000);
    await expect(p.page.getByText('Bạn đang mở phòng này ở nơi khác')).toBeVisible();
    await expect(tab2.getByText('Bạn đang mở phòng này ở nơi khác')).toHaveCount(0);
    await expect(tab2.getByRole('status').filter({ hasText: 'Đã kết nối' })).toBeVisible();
    // Only an explicit tap moves it.
    await p.page.getByRole('button', { name: 'Chơi ở tab này' }).click();
    await expect(tab2.getByText('Bạn đang mở phòng này ở nơi khác')).toBeVisible();
    await expect(p.page.locator('.dock')).toBeVisible();
    for (const x of players) await x.context.close();
  });
});
