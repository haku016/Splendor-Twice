import { CARDS, NOBLES } from './cards';
import { createRng, shuffle } from './rng';
import { SCHEMA_VERSION, TIERS, type GameState, type Tier, type TokenCounts } from './types';

export interface SeatInput {
  id: string;
  name: string;
}

const GEMS_PER_PLAYER_COUNT: Record<number, number> = { 2: 4, 3: 5, 4: 7 };
export const GOLD_SUPPLY = 5;

export function supplyFor(playerCount: number): TokenCounts {
  const n = GEMS_PER_PLAYER_COUNT[playerCount];
  if (n === undefined) throw new Error(`unsupported player count ${playerCount}`);
  return { white: n, blue: n, green: n, red: n, black: n, gold: GOLD_SUPPLY };
}

/** Build a new game. Seat order and the first player are randomised from the seed. */
export function setupGame(seats: readonly SeatInput[], seed: number): GameState {
  if (seats.length < 2 || seats.length > 4) throw new Error('a game needs 2 to 4 players');
  if (new Set(seats.map((s) => s.id)).size !== seats.length) throw new Error('player ids must be unique');

  const rng = createRng(seed);
  const order = shuffle(seats, rng);

  const decks = {} as Record<Tier, string[]>;
  const market = {} as Record<Tier, (string | null)[]>;
  for (const tier of TIERS) {
    const deck = shuffle(
      CARDS.filter((c) => c.tier === tier).map((c) => c.id),
      rng,
    );
    market[tier] = deck.splice(0, 4);
    decks[tier] = deck;
  }

  const nobles = shuffle(
    NOBLES.map((n) => n.id),
    rng,
  ).slice(0, seats.length + 1);

  return {
    schemaVersion: SCHEMA_VERSION,
    players: order.map((s) => ({
      id: s.id,
      name: s.name,
      tokens: { white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 0 },
      purchased: [],
      reserved: [],
      nobles: [],
    })),
    // Seats are already shuffled, so the first seat starts.
    startPlayer: 0,
    current: 0,
    phase: 'action',
    bank: supplyFor(seats.length),
    decks,
    market,
    nobles,
    finalRound: false,
    passesInRow: 0,
    turn: 0,
  };
}
