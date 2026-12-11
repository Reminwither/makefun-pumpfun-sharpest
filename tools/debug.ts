// Diagnostic: entry-funnel counts on the dev window.
import { loadDataset } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const L = 1e9;
interface T { slot: number; buy: boolean; sol: number; user: string; price: number }
interface M { created: number | null; trades: T[]; peak: number; first: number; buyers: Set<string> }
const tapes = new Map<string, M>();
const c = { total: 0, reserve: 0, created: 0, age: 0, buyers: 0, flowBuys: 0, net: 0, drawdown: 0, runup: 0, all: 0 };

for (const e of ds.events) {
  if (e.event === 'CreateEvent') {
    let m = tapes.get(e.mint);
    if (!m) { m = { created: null, trades: [], peak: 0, first: 0, buyers: new Set() }; tapes.set(e.mint, m); }
    m.created = e.slot;
    continue;
  }
  if (e.event !== 'TradeEvent') continue;
  c.total++;
  const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
  const rq = Number(e.real_quote_reserves) / L;
  let m = tapes.get(e.mint);
  if (!m) { m = { created: null, trades: [], peak: 0, first: 0, buyers: new Set() }; tapes.set(e.mint, m); }
  if (m.first === 0) m.first = price;
  if (price > m.peak) m.peak = price;
  if (e.is_buy) m.buyers.add(e.user);
  m.trades.push({ slot: e.slot, buy: e.is_buy, sol: Number(e.sol_amount) / L, user: e.user, price });
  if (rq < 10 || rq > 300) continue; c.reserve++;
  if (m.created === null) continue; c.created++;
  const age = e.slot - m.created;
  if (age < 30 || age > 3000) continue; c.age++;
  if (m.buyers.size < 10) continue; c.buyers++;
  // flow 50
  let net = 0, buys = 0;
  for (let i = m.trades.length - 1; i >= 0; i--) {
    const t = m.trades[i]!;
    if (t.slot <= e.slot - 50) break;
    if (t.buy) { net += t.sol; buys++; } else net -= t.sol;
  }
  if (buys < 42) continue; c.flowBuys++;
  if (net < 20) continue; c.net++;
  if (price < m.peak * 0.65) continue; c.drawdown++;
  if (price > m.first * 50) continue; c.runup++;
  c.all++;
}
console.log(c);
