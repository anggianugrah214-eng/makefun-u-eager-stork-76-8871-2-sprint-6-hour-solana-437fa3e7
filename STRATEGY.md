# Strategy notes

## The data

The kit's dev window is 24 hours of recorded pump.fun bonding-curve events
(2–3 Nov 2026): 1,222 coins, 35 completed. Its shape drives everything:

- The median coin spikes about +17% in its first 3 slots, then bleeds back to
  its create price. Buying the launch and holding loses to the bleed plus the
  2.5% round-trip curve fees.
- Only the top ~5% of coins run more than +300% within 100 slots. The profit
  has to come from catching one of those, while the bleed on the rest stays tiny.
- The guardrail needs round trips of at least 0.01 SOL on at least 20 distinct
  coins, and the buy cap is 1% of a coin's real SOL reserves — so a coin needs
  at least 1 SOL of real reserves for its buy to count.

## What was tried (kit simulator, full dev window)

| Variant | Net PnL | Coins |
|---|---|---|
| Launch sniper, pilot defaults (age 0–3) | −0.474 SOL | 351 |
| Momentum pilot, defaults | −9.489 SOL | 47 |
| Reversion pilot, defaults | −4.073 SOL | 198 |
| Buy at age 20 only, pilot filters | −0.013 SOL | 33 |
| Age 20–30, max 2 buyers | −0.021 SOL | 86 |
| Age 20–60, quiet filters, max hold 5 | +0.021 SOL | 33 |
| **Shipped: age 20–100, quiet filters, max hold 5** | **+0.019 SOL** | **37** |

Quiet filters (shipped): age 20–100 slots, at most 2 distinct non-creator
buyers, at least 2 trades, real reserves ≥ 1 SOL, creator's launch buy ≤ 1 SOL,
creator has not sold, no big sell. Exit: +15% take profit, −12% stop loss,
max hold 5 slots, exit on creator sell. No order splitting (each split piece
pays its own transaction fee; the guardrail counts mints, not fills).

## What did not work

- **Pyramiding / adds:** adding into a rising price diluted the one runner and
  lost money on every variant tried.
- **Longer holds / trailing stops:** the runners give their gains back within
  tens of slots; holds past 5 slots bled.
- **Buying the launch (age 0–3):** by the time a buy fills (2-slot latency)
  the opening spike is over and the bleed has started.
- **Momentum on mature coins:** mature coins on this window mostly bleed.
- **Completion riders** (buying coins near 20–40 SOL of real reserves): most
  high-reserve coins dump instead of completing.

## Robustness

- Both halves of the dev window: −0.005 / +0.024 SOL.
- Four 6-hour slices: −0.003, −0.002, +0.027, −0.002 SOL; 4, 4, 20, 6 coins.
  The profit is concentrated in the slice that held a runner; the other slices
  lose almost nothing. Max drawdown on the full window: 0.1%.
- Deterministic: no clock, no randomness, no I/O; iteration only over
  insertion-ordered maps fed by the batch stream. The grader executes each entry
  twice and requires identical action logs.
