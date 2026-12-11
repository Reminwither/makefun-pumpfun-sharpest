// One-off dev-window analysis: buyer/flow distributions for threshold picking.
import { loadDataset } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const L = 1e9;

interface T { slot: number; buy: boolean; sol: number; user: string; price: number }
const tapes = new Map<string, T[]>();
let trades = 0;
let maxSlot = 0;
const buyerCounts: number[] = []; // distinct buy wallets per 50-slot window
const buyTradeCounts: number[] = []; // buy trades per 50-slot window
const netSols: number[] = [];

for (const e of ds.events) {
  if (e.slot > maxSlot) maxSlot = e.slot;
  if (e.event !== 'TradeEvent') continue;
  trades++;
  const mint = e.mint;
  let arr = tapes.get(mint);
  if (arr === undefined) { arr = []; tapes.set(mint, arr); }
  const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
  arr.push({ slot: e.slot, buy: e.is_buy, sol: Number(e.sol_amount) / L, user: e.user, price });
  // sliding 50-slot window ending now
  const from = e.slot - 50;
  let buys = 0, net = 0;
  const users = new Set<string>();
  for (let i = arr.length - 1; i >= 0; i--) {
    const t = arr[i]!;
    if (t.slot <= from) break;
    if (t.buy) { buys++; users.add(t.user); net += t.sol; }
    else net -= t.sol;
  }
  if (arr.length >= 10) {
    buyTradeCounts.push(buys);
    buyerCounts.push(users.size);
    netSols.push(net);
  }
}

const pct = (a: number[], p: number) => {
  if (a.length === 0) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
};
const countAtLeast = (a: number[], t: number) => a.filter((x) => x >= t).length;

console.log(`events ${ds.events.length} trades ${trades} mints ${tapes.size} slots ${ds.batches[0]?.slot}..${maxSlot} endSlot ${ds.endSlot}`);
console.log(`windows sampled ${buyTradeCounts.length}`);
console.log('buy-trades/50slots  p50/p90/p99/max:', pct(buyTradeCounts, 0.5), pct(buyTradeCounts, 0.9), pct(buyTradeCounts, 0.99), Math.max(...buyTradeCounts));
console.log('distinct-buyers/50slots p50/p90/p99/max:', pct(buyerCounts, 0.5), pct(buyerCounts, 0.9), pct(buyerCounts, 0.99), Math.max(...buyerCounts));
console.log('net SOL/50slots p50/p90/p99/max:', pct(netSols, 0.5).toFixed(2), pct(netSols, 0.9).toFixed(2), pct(netSols, 0.99).toFixed(2), Math.max(...netSols).toFixed(2));
for (const t of [10, 20, 30, 42]) console.log(`  buy-trades>=${t}: ${countAtLeast(buyTradeCounts, t)} (${(100*countAtLeast(buyTradeCounts,t)/buyTradeCounts.length).toFixed(2)}%)`);
for (const t of [8, 10, 20, 42]) console.log(`  distinct-buyers>=${t}: ${countAtLeast(buyerCounts, t)} (${(100*countAtLeast(buyerCounts,t)/buyerCounts.length).toFixed(2)}%)`);
for (const t of [5, 20, 35]) console.log(`  net>=${t} SOL: ${countAtLeast(netSols, t)} (${(100*countAtLeast(netSols,t)/netSols.length).toFixed(2)}%)`);

// Reserve distribution at trade time
const rqs: number[] = [];
for (const e of ds.events) if (e.event === 'TradeEvent') rqs.push(Number(e.real_quote_reserves) / L);
console.log('real SOL reserve p10/p50/p90:', pct(rqs, 0.1).toFixed(2), pct(rqs, 0.5).toFixed(2), pct(rqs, 0.9).toFixed(2));
console.log(`reserve in [10,300]: ${rqs.filter((x)=>x>=10&&x<=300).length} (${(100*rqs.filter((x)=>x>=10&&x<=300).length/rqs.length).toFixed(2)}%)`);
