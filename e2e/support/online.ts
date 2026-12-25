import { CARD_BY_ID, legalActions, stateFromView, type Action, type Gem } from '@encore/engine';
import { GEM_NAME, type RoomView } from '@encore/protocol';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

/*
 * Drives online games through the real UI. Each page's latest room view is read from the
 * WebSocket frames it receives, so the test knows exactly what that player is allowed to see;
 * moves are then made by tapping, never by sending messages behind the UI's back.
 */

export interface Player {
  name: string;
  pin: string;
  context: BrowserContext;
  page: Page;
  /** Latest room view this page received. */
  view(): RoomView | null;
}

const latest = new WeakMap<Page, RoomView>();
const welcomes = new WeakMap<Page, number>();

/** How many times this page has been (re)admitted by the server. */
export function welcomeCount(page: Page): number {
  return welcomes.get(page) ?? 0;
}

/** Start recording room views for a page. Call before it navigates. */
export function watch(page: Page): void {
  page.on('websocket', (ws) => {
    ws.on('framereceived', (f) => {
      if (typeof f.payload !== 'string') return;
      try {
        const msg = JSON.parse(f.payload) as { t: string; room?: RoomView };
        if (msg.t === 'room' && msg.room) latest.set(page, msg.room);
        if (msg.t === 'welcome') welcomes.set(page, welcomeCount(page) + 1);
      } catch {
        // not ours
      }
    });
  });
}

export async function newPlayer(browser: Browser, name: string, pin = '135790', useOptions = {}): Promise<Player> {
  const context = await browser.newContext(useOptions);
  const page = await context.newPage();
  watch(page);
  return { name, pin, context, page, view: () => latest.get(page) ?? null };
}

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

/** Give a player a fresh browser, optionally with what the old one had stored. */
export async function openBrowser(p: Player, browser: Browser, useOptions = {}, storageState?: StorageState): Promise<void> {
  p.context = await browser.newContext({ ...useOptions, ...(storageState ? { storageState } : {}) });
  const page = await p.context.newPage();
  p.page = page;
  watch(page);
  p.view = () => latest.get(page) ?? null;
}

export async function createRoom(host: Player): Promise<string> {
  await host.page.goto('/');
  await host.page.getByRole('button', { name: 'Tạo phòng online' }).click();
  await host.page.waitForURL(/#\/room\/[A-Z0-9]{6}$/, { timeout: 15_000 });
  const code = /#\/room\/([A-Z0-9]{6})$/.exec(host.page.url())![1]!;
  await fillJoin(host);
  return code;
}

export async function fillJoin(p: Player, pin = p.pin): Promise<void> {
  await p.page.getByLabel('Tên của bạn').fill(p.name);
  await p.page.getByLabel('PIN 6 số').fill(pin);
  await p.page.getByRole('button', { name: 'Vào phòng' }).click();
}

export async function joinRoom(p: Player, code: string): Promise<void> {
  await p.page.goto(`/#/room/${code}`);
  await fillJoin(p);
  await expect(p.page.getByRole('heading', { name: `Phòng ${code}` })).toBeVisible();
  await expect(p.page.locator('.seat-list')).toContainText(p.name);
}

export async function startGame(players: Player[]): Promise<void> {
  const host = players[0]!;
  await expect(host.page.locator('.seat-list li')).toHaveCount(players.length);
  await host.page.getByRole('button', { name: 'Bắt đầu ván' }).click();
  for (const p of players) await waitView(p, (v) => v.status === 'playing' && v.game !== null);
}

export async function waitView(p: Player, pred: (v: RoomView) => boolean, timeout = 15_000): Promise<RoomView> {
  await expect.poll(() => {
    const v = p.view();
    return v !== null && pred(v);
  }, { timeout }).toBe(true);
  return p.view()!;
}

export function seatOf(p: Player): string {
  return p.view()!.you!;
}

export function activeSeat(v: RoomView): string {
  return v.game!.players[v.game!.current]!.id;
}

export function whoseTurn(players: Player[]): Player {
  const v = players[0]!.view()!;
  return players.find((p) => seatOf(p) === activeSeat(v))!;
}

/** A simple strategy that finishes games: buy the best card, otherwise take gems. */
export function chooseAction(v: RoomView, seat: string, prefer: 'buy' | 'take' = 'buy'): Action {
  const legal = legalActions(stateFromView(v.game!), seat);
  const pick = (type: Action['type']) => legal.filter((a) => a.type === type);
  if (v.game!.phase === 'discard' || v.game!.phase === 'chooseNoble') return legal[0]!;
  const buys = pick('buy').sort((a, b) => points(b) - points(a));
  const takes = [...pick('takeDifferent').filter((a) => a.type === 'takeDifferent' && a.gems.length === 3), ...pick('takeSame'), ...pick('takeDifferent')];
  const order = prefer === 'buy' ? [...buys, ...takes] : [...takes, ...buys];
  return order[0] ?? pick('reserveVisible')[0] ?? legal[0]!;
}

function points(a: Action): number {
  return a.type === 'buy' ? CARD_BY_ID[a.cardId]!.points * 10 + CARD_BY_ID[a.cardId]!.tier : 0;
}

const gemButton = (page: Page, g: Gem | 'gold') => page.getByRole('button', { name: new RegExp(`^${GEM_NAME[g]}, còn`) });

/** Perform an action by tapping, the way a person would. Does not wait for the server. */
export async function perform(page: Page, v: RoomView, seat: string, action: Action): Promise<void> {
  switch (action.type) {
    case 'takeDifferent':
      for (const g of action.gems) await gemButton(page, g).click();
      await page.getByRole('button', { name: 'Lấy token' }).click();
      return;
    case 'takeSame':
      await gemButton(page, action.gem).click();
      await gemButton(page, action.gem).click();
      await page.getByRole('button', { name: 'Lấy token' }).click();
      return;
    case 'buy':
    case 'reserveVisible': {
      const mine = v.game!.players.find((p) => p.id === seat)!;
      if (action.type === 'buy' && mine.reserved.some((r) => r.cardId === action.cardId)) {
        // Reserved cards are bought with the button beside the picture in the "held cards" sheet.
        await page.locator('.dock-head').getByRole('button', { name: /^Giữ \d\/3$/ }).click();
        const row = page.locator('.sheet-actions').filter({ has: page.locator(`[data-card="${action.cardId}"]`) });
        await row.getByRole('button', { name: /^Mua/ }).click();
        return;
      }
      await page.locator(`.cards [data-card="${action.cardId}"]`).click();
      await page.getByRole('button', { name: action.type === 'buy' ? /^Mua/ : 'Giữ thẻ' }).click();
      return;
    }
    case 'discard':
      for (const [g, n] of Object.entries(action.tokens)) {
        for (let i = 0; i < (n ?? 0); i++) await page.getByRole('button', { name: `Trả thêm 1 ${GEM_NAME[g as Gem]}` }).click();
      }
      await page.getByRole('button', { name: 'Trả token' }).click();
      return;
    case 'chooseNoble':
      await page.locator(`[data-noble="${action.nobleId}"]`).click();
      return;
    case 'pass':
      await page.getByRole('button', { name: 'Bỏ lượt' }).click();
      return;
    case 'reserveDeck':
      throw new Error('bot does not reserve from decks');
  }
}

/** One full turn step for whoever is active; resolves when every page saw the new version. */
export async function playStep(players: Player[], prefer: 'buy' | 'take' = 'buy'): Promise<void> {
  const turn = whoseTurn(players);
  const v = turn.view()!;
  // The screen must show the same version the bot decided on before anything is tapped.
  await expect(turn.page.locator('[data-room-version]').first()).toHaveAttribute('data-room-version', String(v.version), { timeout: 10_000 });
  const action = chooseAction(v, seatOf(turn), prefer);
  try {
    await expect(turn.page.getByText('Lượt của bạn').first()).toBeVisible({ timeout: 5_000 });
  } catch (e) {
    const dump = players.map((p) => {
      const x = p.view()!;
      return { name: p.name, version: x.version, you: x.you, current: activeSeat(x), phase: x.game!.phase, order: x.game!.players.map((q) => q.id) };
    });
    throw new Error(`${turn.name}'s screen does not show its turn. Views: ${JSON.stringify(dump)}; action ${JSON.stringify(action)}`, { cause: e });
  }
  await perform(turn.page, v, seatOf(turn), action);
  for (const p of players) await waitView(p, (x) => x.version > v.version);
}

export async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

/** The fixed dock must not cover the bank or the confirm button. */
export async function dockCoversNothing(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const dockTop = await page.locator('.dock').evaluate((el) => el.getBoundingClientRect().top);
  const lastBottom = await page.locator('.bank .token').last().evaluate((el) => el.getBoundingClientRect().bottom);
  expect(lastBottom, 'token bank hidden under the dock').toBeLessThanOrEqual(dockTop);
}
