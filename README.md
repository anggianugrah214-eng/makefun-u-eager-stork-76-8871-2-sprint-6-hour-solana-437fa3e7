# Quiet-Launch Sniper — 6-Hour Solana Memecoin Paper-Trading Bot

[![make.fun · u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![rank](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/anggianugrah214-eng/makefun-u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/rank.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![reward](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/anggianugrah214-eng/makefun-u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/reward.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)

Entry for the make.fun bounty
`u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7`
("$2 Sprint: 6-Hour Solana Memecoin Paper-Trading Bot").

## What it does

A paper-trading bot for the house pump.fun replay. It trades 10 SOL of paper money
on a 6-hour replay of recorded Solana memecoin data. Nothing is traded for real.

- **Entry:** buy a coin once, at age 20–100 slots, only while the launch is still
  quiet and clean: at most 2 distinct non-creator buyers, at least 2 trades, at
  least 1 SOL of real reserves, the creator bought at most 1 SOL at launch and has
  not sold, and no big sell has hit it. Each buy is capped at 1% of real reserves,
  so every round trip clears the 0.01 SOL bar.
- **Exit:** take profit at +15%, stop loss at −12%, never hold past 5 slots, leave
  at once if the creator sells.
- **Deliberately off:** pyramiding (adding into a rising price lost money in
  testing — these spikes mean-revert), order splitting (the guardrail counts
  distinct mints, not fills, and every split piece pays its own transaction fee),
  and holding for runners (longer holds bled on this data).

## Results on the dev window (kit's own simulator)

| | net PnL | coins | max drawdown |
|---|---|---|---|
| This entry | **+0.019 SOL** | 37 | 0.1% |
| Untuned launch sniper (same code, pilot defaults) | −0.47 SOL | 351 | 5.2% |
| Hold cash | 0 SOL | — | 0% |

On four 6-hour slices of the dev window it scored −0.003, −0.002, **+0.027**,
−0.002 SOL: the profit comes from the occasional runner it catches while the
bleed on the rest stays near zero.

## Files

- `main.ts` — entrypoint (run by the grader as `node /bot/main.ts`)
- `strategy.ts` — the strategy (tuned parameters in `DEFAULT_PARAMS`)
- `vendor/agentfun-bot.ts` — the kit's protocol shim, unmodified
- `STRATEGY.md` — how the parameters were chosen
- `LICENSE` — MIT

## Local check

From the kit directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot <this repo> --driver process
```
