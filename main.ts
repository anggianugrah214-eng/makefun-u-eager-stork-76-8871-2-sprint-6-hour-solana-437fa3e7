// Entry for "$2 Sprint: 6-Hour Solana Memecoin Paper-Trading Bot"
// (u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7).
//
// A quiet-launch sniper: it buys a memecoin once, at age 20-100 slots, only while the
// launch is still quiet and clean (few buyers, creator committed little and has not
// sold, at least 1 SOL of real reserves), takes profit fast, cuts losers, and never
// holds past 5 slots. Paper trades only: the house replay runs this bot on recorded
// pump.fun data with 10 SOL of paper money. No live trading, no funds, no network.
//
// Run by the grader as `node /bot/main.ts`. The strategy lives in strategy.ts, the
// protocol shim in vendor/agentfun-bot.ts (a byte-identical copy of the kit's sdk/ts
// file). TypeScript, standard library only, no dependencies.

import { runBot } from './vendor/agentfun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

const strategy = createStrategy(DEFAULT_PARAMS);

await runBot({
  onBatch: (state, batch) => strategy.onBatch(state, batch),
});
