// make.fun entry: hot-momentum trading on the pump.fun bonding-curve replay.
// The grader runs `node /bot/main.ts`; the vendored SDK is the kit's makefun-bot.ts byte for byte.
import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
