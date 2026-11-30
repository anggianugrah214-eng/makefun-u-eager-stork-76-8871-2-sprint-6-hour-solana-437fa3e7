// Entrypoint: the grader runs `node /bot/main.ts`.
//
// It wires the quiet-launch sniper strategy into the kit's replay shim and
// hands the shim control: the shim reads each replay batch from stdin,
// calls the strategy's onBatch with the batch and the current state, and
// writes the strategy's orders back as one reply per batch. Nothing else
// runs here; all trading logic lives in strategy.ts.
import { runBot } from "./vendor/agentfun-bot.ts";
import { createQuietSniper, DEFAULT_PARAMS } from "./strategy.ts";

runBot(createQuietSniper(DEFAULT_PARAMS));
