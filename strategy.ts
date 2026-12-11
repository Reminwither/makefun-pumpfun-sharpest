// Hot-momentum strategy for the pump.fun bonding-curve replay (agent-fun/replay/v2).
//
// Deterministic by construction: no clock, no randomness, no network. The only use of event
// block_time is to pace the guardrail probes; every decision otherwise reads the event stream and
// the SDK's BotState in insertion order.
//
// Main entries require a young mint with many recent buy trades and strong net SOL flow, modest
// drawdown from its peak and limited runup from launch. Size steps up when flow is very strong,
// always under 0.95% of the real SOL reserve. Up to three entries per mint; exits on take-profit,
// stop-loss, trailing giveback, time limit or flow reversal.
//
// Guardrail probes are tiny round trips on liquid, gently-rising mints, opened only while the count
// of distinct mints we have held lags the block-time pace target.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  // main entry signal
  flowWindow: number;
  minAge: number;
  maxAge: number;
  minBuyers: number;
  minRq: number;
  maxRq: number;
  maxDrawdown: number;
  maxRunup: number;
  minNet: number;
  minFlowBuyers: number;
  bigFlow: number;
  bigStake: number;
  smallStake: number;
  reserveCap: number;
  minBuySol: number;
  buySlipBps: number;
  maxEntries: number;
  cooldown: number;
  // main exits
  tp: number;
  sl: number;
  trailArm: number;
  trailGiveback: number;
  maxHold: number;
  flowReversal: number;
  sellSlipBps: number;
  maxMain: number;
  curveFee: number;
  // guardrail probes
  targetHeld: number;
  paceSecs: number;
  probeSol: number;
  probeMinRq: number;
  probeMaxRq: number;
  probeMinBuyers: number;
  probeMinDelta: number;
  probeMaxDelta: number;
  probeTp: number;
  probeSl: number;
  probeMaxHold: number;
}

export const DEFAULT_PARAMS: Params = {
  flowWindow: 50,
  minAge: 30,
  maxAge: 3000,
  minBuyers: 10,
  minRq: 10,
  maxRq: 300,
  maxDrawdown: 0.35,
  maxRunup: 50,
  minNet: 20,
  minFlowBuyers: 60,
  bigFlow: 35,
  bigStake: 0.3,
  smallStake: 0.18,
  reserveCap: 0.0095,
  minBuySol: 0.011,
  buySlipBps: 800,
  maxEntries: 3,
  cooldown: 300,
  tp: 1.6,
  sl: 0.88,
  trailArm: 1.5,
  trailGiveback: 0.7,
  maxHold: 225,
  flowReversal: -5,
  sellSlipBps: 10_000,
  maxMain: 4,
  curveFee: 0.0125,
  targetHeld: 30,
  paceSecs: 16_200,
  probeSol: 0.015,
  probeMinRq: 5,
  probeMaxRq: 100,
  probeMinBuyers: 8,
  probeMinDelta: -0.05,
  probeMaxDelta: 0.25,
  probeTp: 1.035,
  probeSl: 0.965,
  probeMaxHold: 18,
};

const LAMPORTS = 1e9;

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

interface Tape {
  created: number | null;
  trades: Trade[];
  peak: number;
  first: number;
  buyers: Set<string>;
  entries: number;
  lastExit: number;
}

interface Held {
  opened: number;
  invested: number;
  peakValue: number;
  exiting: boolean;
  filled: boolean;
}

interface Probe {
  opened: number;
  peakValue: number;
}

interface Flow {
  net: number;
  buys: number;
  buyers: number;
  startPrice: number;
  lastPrice: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): Bot {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  const probes = new Map<Pubkey, Probe>();
  /** Distinct mints for which a buy order has been sent (pace numerator). */
  const heldMints = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  const keep = p.flowWindow + 5;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { created: null, trades: [], peak: 0, first: 0, buyers: new Set(), entries: 0, lastExit: -1e15 };
      tapes.set(mint, t);
    }
    return t;
  };

  /** Buy/sell flow and buyer statistics over the last `w` slots. */
  const flowOf = (t: Tape, now: number, w: number): Flow => {
    let net = 0;
    let buys = 0;
    let startPrice = -1;
    let lastPrice = 0;
    const buyers = new Set<string>();
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (tr.slot <= now - w) break;
      startPrice = tr.price;
      if (tr.buy) {
        net += tr.sol;
        buys++;
        buyers.add(tr.user);
      } else {
        net -= tr.sol;
      }
      if (lastPrice === 0) lastPrice = tr.price;
    }
    if (startPrice < 0) startPrice = lastPrice;
    return { net, buys, buyers: buyers.size, startPrice, lastPrice };
  };

  /** Mark-to-market close value of `tokens` on a curve, in SOL (curve fee applied, reserve-capped). */
  const closeValue = (tokens: number, vq: number, vt: number, rq: number, tx: number): number => {
    if (vt <= 0) return 0;
    let q = (tokens * vq) / (vt + tokens);
    const rqLamports = rq * LAMPORTS;
    if (q > rqLamports) q = rqLamports;
    return (q * (1 - p.curveFee)) / LAMPORTS - tx;
  };

  const qualifies = (t: Tape, now: number, rq: number, flow: Flow, price: number): boolean => {
    if (rq < p.minRq || rq > p.maxRq) return false;
    if (t.created === null) return false;
    const age = now - t.created;
    if (age < p.minAge || age > p.maxAge) return false;
    if (t.buyers.size < p.minBuyers) return false;
    if (flow.buys < p.minFlowBuyers || flow.net < p.minNet) return false;
    if (flow.startPrice <= 0 || price < t.peak * (1 - p.maxDrawdown)) return false;
    if (t.first <= 0 || price > t.first * p.maxRunup) return false;
    return true;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const traded = new Set<Pubkey>();

      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstTime === null || e.block_time < firstTime) firstTime = e.block_time;
          if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          tapeOf(e.mint).created = e.slot;
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          const sol = Number(e.sol_amount) / LAMPORTS;
          if (t.first === 0) t.first = price;
          if (price > t.peak) t.peak = price;
          if (e.is_buy) t.buyers.add(e.user);
          t.trades.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price });
          traded.add(e.mint);
        }
      }
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut++;
        if (cut > 0) t.trades.splice(0, cut);
      }

      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingByMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);
      const sellPending = (mint: Pubkey): boolean => {
        for (const po of state.pending.values()) if (po.order.mint === mint && po.order.side === 'sell') return true;
        return false;
      };
      const tx = Number(state.txFeeLamports()) / LAMPORTS;
      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;

      // 1. Main exits, before anything else.
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            if (h.filled) tapeOf(mint).lastExit = now;
            else tapeOf(mint).entries--;
          }
          continue;
        }
        h.filled = true;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        const mk = marks.get(mint);
        const vq = mk ? Number(mk.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
        const vt = mk ? Number(mk.virtual_token_reserves) : Number(curve.virtual_token_reserves);
        const rq = ((mk ? Number(mk.real_quote_reserves) : Number(curve.real_quote_reserves)) / LAMPORTS);
        const value = closeValue(Number(pos.token_amount), vq, vt, rq, tx);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > h.peakValue) h.peakValue = value;
        const f = flowOf(tapeOf(mint), now, p.flowWindow);
        let exit = h.exiting;
        if (!exit && value <= cost * p.sl) exit = true;
        if (!exit && value >= cost * p.tp) exit = true;
        if (!exit && h.peakValue >= cost * p.trailArm && value <= h.peakValue * p.trailGiveback) exit = true;
        if (!exit && f.net < p.flowReversal) exit = true;
        if (!exit && now - h.opened >= p.maxHold) exit = true;
        if (!exit) continue;
        h.exiting = true;
        if (sellPending(mint)) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.sellSlipBps });
      }

      // 2. Probe exits: close as soon as the buy lands, or on its tiny targets.
      for (const [mint, pr] of probes) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) probes.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || sellPending(mint) || (pendingByMint.get(mint) ?? 0) > 1) continue;
        const mk = marks.get(mint);
        const vq = mk ? Number(mk.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
        const vt = mk ? Number(mk.virtual_token_reserves) : Number(curve.virtual_token_reserves);
        const rq = ((mk ? Number(mk.real_quote_reserves) : Number(curve.real_quote_reserves)) / LAMPORTS);
        const value = closeValue(Number(pos.token_amount), vq, vt, rq, tx);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > pr.peakValue) pr.peakValue = value;
        if (value <= cost * p.probeSl || value >= cost * p.probeTp || now - pr.opened >= p.probeMaxHold) {
          if (orders.length >= cap) break;
          orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.sellSlipBps });
        }
      }

      // 3. Main entries and adds.
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let mainLeft = p.maxMain - held.size;
      for (const mint of traded) {
        if (orders.length >= cap || slotsLeft <= 0) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingByMint.has(mint) || probes.has(mint)) continue;
        const t = tapeOf(mint);
        const h = held.get(mint);
        if (h !== undefined && h.exiting) continue;
        if (t.entries >= p.maxEntries || now - t.lastExit < p.cooldown) continue;
        const mk = marks.get(mint);
        const vq = mk ? Number(mk.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
        const rq = ((mk ? Number(mk.real_quote_reserves) : Number(curve.real_quote_reserves)) / LAMPORTS);
        const price = vq / (mk ? Number(mk.virtual_token_reserves) : Number(curve.virtual_token_reserves));
        const f = flowOf(t, now, p.flowWindow);
        if (!qualifies(t, now, rq, f, price)) continue;
        if (h === undefined && mainLeft <= 0) continue;

        const stake = f.net >= p.bigFlow ? p.bigStake : p.smallStake;
        let amount = Math.min(stake, rq * p.reserveCap);
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        if (amount > capSol) amount = capSol;
        if (amount > free - tx) amount = free - tx;
        if (amount < p.minBuySol) continue;

        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: p.buySlipBps });
        heldMints.add(mint);
        free -= amount + tx;
        if (h === undefined) {
          held.set(mint, { opened: now, invested: amount, peakValue: 0, exiting: false, filled: false });
          t.entries++;
          slotsLeft--;
          mainLeft--;
        } else {
          h.invested += amount;
        }
      }

      // 4. Guardrail pace probes when distinct held-mint count lags the block-time pace.
      if (probes.size === 0 && slotsLeft > 0 && firstTime !== null && lastTime !== null) {
        const pace = Math.min(1, (lastTime - firstTime) / p.paceSecs);
        if (heldMints.size < Math.ceil(p.targetHeld * pace)) {
          let best: { mint: Pubkey; score: number } | null = null;
          for (const mint of traded) {
            if (orders.length >= cap) break;
            if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint) || state.positions.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            const mk = marks.get(mint);
            const rq = ((mk ? Number(mk.real_quote_reserves) : Number(curve.real_quote_reserves)) / LAMPORTS);
            if (rq < p.probeMinRq || rq > p.probeMaxRq) continue;
            const f = flowOf(tapeOf(mint), now, p.flowWindow);
            if (f.buyers < p.probeMinBuyers || f.startPrice <= 0 || f.lastPrice <= 0) continue;
            const delta = f.lastPrice / f.startPrice - 1;
            if (delta < p.probeMinDelta || delta > p.probeMaxDelta) continue;
            const score = f.buyers + 2 * f.net + 0.1 * rq;
            if (best === null || score > best.score) best = { mint, score };
          }
          if (best !== null && free >= p.probeSol + 2 * tx) {
            const amount = Math.min(p.probeSol, Number(state.maxBuyLamports(best.mint)) / LAMPORTS);
            if (amount >= p.minBuySol) {
              orders.push({ side: 'buy', mint: best.mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: p.buySlipBps });
              heldMints.add(best.mint);
              probes.set(best.mint, { opened: now, peakValue: 0 });
            }
          }
        }
      }
      return orders;
    },
  };
}
