// Quiet-launch sniper for the house pump.fun replay.
//
// The bot trades 10 SOL of paper money on recorded bonding-curve data. It
// buys a coin once, early but never at the open, and only while the launch
// still looks quiet and clean. It then gets out fast: take profit, stop
// loss, a short hold cap, or the moment the creator sells.
//
// How a batch is worked. First the batch's events are folded into the
// per-coin books, so the picture being judged already includes the
// batch's own trades. Then every known coin is judged on that updated
// picture: a coin is bought in the first batch where it is 20 to 100
// slots old and every one of these holds:
//   - at most 2 distinct non-creator buyers have bought it so far;
//   - at least 2 trades have printed;
//   - real SOL reserves hold at least 1 SOL;
//   - the creator's launch buy (the first buy by the creator) is at
//     most 1 SOL; a creator who buys more later is not penalised for it;
//   - the creator has not sold any of it.
// The buy is capped at 1% of the coin's real SOL reserves, so each round
// trip is big enough to count. One buy per coin, never an add.
//
// Exit. Once the buy fills, the position is left when any of these trips:
//   - the curve price rises 15% above the fill price (take profit);
//   - the curve price falls 12% below the fill price (stop loss);
//   - 5 slots have passed since the fill (max hold);
//   - a trade shows the creator selling (leave at once).
// The whole position is sold in one order; there is no splitting.
//
// Deterministic by construction: no clock, no randomness, no I/O. All
// per-coin state lives in insertion-ordered maps fed by the batch event
// stream, and every price comparison is exact bigint arithmetic on reserve
// ratios, so two runs over the same data emit the same orders.

export interface QuietSniperParams {
  /** Youngest age, in slots, at which a coin may be bought. */
  minAgeSlots: number;
  /** Oldest age, in slots, at which a coin may be bought. */
  maxAgeSlots: number;
  /** Most distinct non-creator buyers a quiet launch may have. */
  maxNonCreatorBuyers: number;
  /** Fewest trades a coin must have printed before it may be bought. */
  minTrades: number;
  /** Smallest real SOL reserves (lamports) a buyable coin must hold. */
  minRealSolLamports: bigint;
  /** Largest launch buy (lamports) the creator may have made. */
  maxCreatorLaunchBuyLamports: bigint;
  /** Take profit, in basis points above the fill price. */
  takeProfitBps: number;
  /** Stop loss, in basis points below the fill price. */
  stopLossBps: number;
  /** Most slots to hold a filled position. */
  maxHoldSlots: number;
  /** Widest price move accepted on any order, in basis points. */
  maxSlippageBps: number;
}

export const DEFAULT_PARAMS: QuietSniperParams = {
  minAgeSlots: 20,
  maxAgeSlots: 100,
  maxNonCreatorBuyers: 2,
  minTrades: 2,
  minRealSolLamports: 1_000_000_000n,
  maxCreatorLaunchBuyLamports: 1_000_000_000n,
  takeProfitBps: 1500,
  stopLossBps: 1200,
  maxHoldSlots: 5,
  maxSlippageBps: 10000,
};

/** Lamports in one SOL, for the reserve and size thresholds. */
const LAMPORTS_PER_SOL = 1_000_000_000n;

/** Basis points in a whole: 100% = 10000 bps. */
const BPS_WHOLE = 10000n;

/** What the strategy remembers about one coin. */
interface CoinRecord {
  /** Address that created the coin. */
  creator: string;
  /** Slot of the coin's CreateEvent, or -1 when it was never seen. */
  createdSlot: number;
  /** Non-creator addresses that have bought, each counted once. */
  buyers: Set<string>;
  /** Trades seen for this coin. */
  trades: number;
  /** SOL the creator spent on their first buy, null until they buy. */
  creatorLaunchBuy: bigint | null;
  /** True once any trade shows the creator selling. */
  creatorSold: boolean;
  /** True once the curve completes. */
  complete: boolean;
  /** True once the one buy order for this coin has been sent. */
  bought: boolean;
  /** Lamports paid on the buy fill, 0n until it fills. */
  entryQuote: bigint;
  /** Tokens received on the buy fill, 0n until it fills. */
  entryTokens: bigint;
  /** Slot the buy filled, -1 until it fills. */
  entrySlot: number;
  /** True while a sell order for this coin is in flight. */
  sellSent: boolean;
  /** True once the position has been fully sold. */
  closed: boolean;
}

function freshRecord(creator: string, createdSlot: number): CoinRecord {
  return {
    creator,
    createdSlot,
    buyers: new Set<string>(),
    trades: 0,
    creatorLaunchBuy: null,
    creatorSold: false,
    complete: false,
    bought: false,
    entryQuote: 0n,
    entryTokens: 0n,
    entrySlot: -1,
    sellSent: false,
    closed: false,
  };
}

/** The slice of a bonding curve the strategy reads: reserves and age. */
export interface CurveView {
  created_slot: number | null;
  virtual_token_reserves: bigint;
  virtual_quote_reserves: bigint;
  real_quote_reserves: bigint;
  complete: boolean;
}

/** An open position: the tokens held and what they cost. */
export interface PositionView {
  token_amount: bigint;
  cost_lamports: bigint;
}

/** The slice of replay state the strategy reads. */
export interface ReplayState {
  hello: {
    caps: { max_open_positions: number; max_orders_per_batch: number };
  };
  curves: Map<string, CurveView>;
  positions: Map<string, PositionView>;
  txFeeLamports(): bigint;
  maxBuyLamports(mint: string): bigint;
  committedPositionCount(): number;
  freeCashLamports(): bigint;
}

/** One replay event, in the shape the harness delivers it. */
export type ReplayEvent =
  | { event: "CreateEvent"; mint: string; creator: string; slot: number }
  | {
      event: "TradeEvent";
      mint: string;
      sol_amount: string;
      token_amount: string;
      is_buy: boolean;
      user: string;
      creator: string;
      slot: number;
      real_sol_reserves: string;
    }
  | { event: "CompleteEvent"; mint: string; slot: number };

/** One fill report for an order sent two slots earlier. */
export interface ReplayFill {
  client_id: string;
  mint: string;
  side: "buy" | "sell";
  status: "filled" | "rejected" | "failed";
  reason: string | null;
  decided_slot: number;
  slot: number;
  quote_lamports: string;
  token_amount: string;
}

/** One replay batch: the slot, its events and its fills. */
export interface ReplayBatch {
  seq: number;
  slot: number;
  events: ReplayEvent[];
  fills: ReplayFill[];
}

/** An order the strategy wants sent: a buy sized in SOL or a full sell. */
export type ReplayOrder =
  | {
      side: "buy";
      mint: string;
      quote_lamports: bigint;
      max_slippage_bps: number;
    }
  | {
      side: "sell";
      mint: string;
      token_amount: bigint;
      max_slippage_bps: number;
    };

/**
 * Build the quiet-launch sniper. The returned object has the single
 * onBatch method the replay shim calls once per batch; it answers with
 * the orders to send for that batch, in the order they were decided.
 */
export function createQuietSniper(params: QuietSniperParams = DEFAULT_PARAMS) {
  const books = new Map<string, CoinRecord>();

  function noteFill(fill: ReplayFill): void {
    const book = books.get(fill.mint);
    if (book === undefined) return;
    if (fill.side === "buy") {
      if (fill.status === "filled") {
        // The fill price is the true entry: what was paid per token.
        book.entryQuote = BigInt(fill.quote_lamports);
        book.entryTokens = BigInt(fill.token_amount);
        book.entrySlot = fill.slot;
      }
      // A failed or rejected buy still spends the coin's one buy.
    } else if (fill.status === "filled") {
      book.closed = true;
      book.sellSent = false;
    } else {
      // The sell did not go through; the exit is still wanted, so the
      // next batch may try again.
      book.sellSent = false;
    }
  }

  function noteTrade(event: Extract<ReplayEvent, { event: "TradeEvent" }>): void {
    let book = books.get(event.mint);
    if (book === undefined) {
      // A trade with no CreateEvent seen: the coin predates this replay
      // window, so its true age is unknown and it is never buyable.
      book = freshRecord(event.creator, -1);
      books.set(event.mint, book);
    }
    const sol = BigInt(event.sol_amount);
    book.trades += 1;
    if (event.is_buy) {
      if (event.user === book.creator) {
        // Only the creator's first buy counts as the launch buy; later
        // creator buys do not change the verdict.
        if (book.creatorLaunchBuy === null) book.creatorLaunchBuy = sol;
      } else {
        book.buyers.add(event.user);
      }
    } else if (event.user === book.creator) {
      book.creatorSold = true;
    }
  }

  return {
    onBatch(state: ReplayState, batch: ReplayBatch): ReplayOrder[] {
      const orders: ReplayOrder[] = [];
      const txFee = state.txFeeLamports();
      const orderCap = state.hello.caps.max_orders_per_batch;
      let cashLeft = state.freeCashLamports();
      let openSlots =
        state.hello.caps.max_open_positions - state.committedPositionCount();

      // First, learn from the fills: entries set the exit math, a filled
      // sell closes the coin, a failed sell frees it for another try.
      for (const fill of batch.fills) noteFill(fill);

      // Fold this batch's own events into the books, so the picture being
      // judged already includes this batch's trades.
      for (const event of batch.events) {
        if (event.event === "CreateEvent") {
          const existing = books.get(event.mint);
          if (existing === undefined) {
            books.set(event.mint, freshRecord(event.creator, event.slot));
          } else if (existing.createdSlot < 0) {
            // A late CreateEvent for a trade-first coin: now its age is
            // known, so the coin may be judged like any other.
            existing.creator = event.creator;
            existing.createdSlot = event.slot;
          }
          continue;
        }
        if (event.event === "CompleteEvent") {
          const book = books.get(event.mint);
          if (book !== undefined) book.complete = true;
          continue;
        }
        noteTrade(event);
      }

      // Judge every known coin on the updated picture. A coin is bought
      // in the first batch where it is old enough and the picture is
      // quiet and clean.
      for (const [mint, book] of books) {
        if (book.bought || book.complete) continue;
        if (book.createdSlot < 0) continue;
        const age = batch.slot - book.createdSlot;
        if (age < params.minAgeSlots || age > params.maxAgeSlots) continue;
        if (book.buyers.size > params.maxNonCreatorBuyers) continue;
        if (book.trades < params.minTrades) continue;
        if (
          book.creatorLaunchBuy !== null &&
          book.creatorLaunchBuy > params.maxCreatorLaunchBuyLamports
        ) {
          continue;
        }
        if (book.creatorSold) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (curve.real_quote_reserves < params.minRealSolLamports) continue;
        const amount = state.maxBuyLamports(mint);
        if (amount < LAMPORTS_PER_SOL / 100n) continue;
        if (orders.length >= orderCap) continue;
        if (openSlots <= 0) continue;
        if (cashLeft < amount + txFee) continue;
        orders.push({
          side: "buy",
          mint,
          quote_lamports: amount,
          max_slippage_bps: params.maxSlippageBps,
        });
        book.bought = true;
        cashLeft -= amount + txFee;
        openSlots -= 1;
      }

      // Finally, walk the open positions in the order they were opened and
      // sell any that has tripped an exit.
      for (const [mint, position] of state.positions) {
        const book = books.get(mint);
        if (book === undefined || book.closed || book.sellSent) continue;
        if (position.token_amount <= 0n) continue;
        const curve = state.curves.get(mint);
        let leave = false;
        if (book.creatorSold) {
          // The creator is out: leave at once, whatever the price.
          leave = true;
        }
        if (!leave && book.entryTokens > 0n && curve !== undefined) {
          const nowQuote = curve.virtual_quote_reserves;
          const nowTokens = curve.virtual_token_reserves;
          if (nowTokens > 0n) {
            // Compare current price to the fill price without dividing:
            // nowQuote / nowTokens against entryQuote / entryTokens.
            const left = nowQuote * book.entryTokens * BPS_WHOLE;
            const right = book.entryQuote * nowTokens;
            const up = BPS_WHOLE + BigInt(params.takeProfitBps);
            const down = BPS_WHOLE - BigInt(params.stopLossBps);
            if (left >= right * up) leave = true;
            else if (left <= right * down) leave = true;
          }
        }
        if (
          !leave &&
          book.entrySlot >= 0 &&
          batch.slot - book.entrySlot >= params.maxHoldSlots
        ) {
          leave = true;
        }
        if (!leave) continue;
        if (orders.length >= orderCap) break;
        orders.push({
          side: "sell",
          mint,
          token_amount: position.token_amount,
          max_slippage_bps: params.maxSlippageBps,
        });
        book.sellSent = true;
      }

      return orders;
    },
  };
}
