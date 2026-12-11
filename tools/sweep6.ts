// Sixth sweep: diversity-focused low-DD variants.
import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(3);
const LOW: Partial<Params> = { smallStake: 0.1, bigStake: 0.16, sl: 0.88 };

const variants: { name: string; override: Partial<Params> }[] = [
  { name: 'finalist-C', override: { minFlowBuyers: 60 } },
  { name: 'diverse-35', override: { minFlowBuyers: 35, minNet: 15, bigFlow: 25 } },
  { name: 'diverse-30', override: { minFlowBuyers: 30, minNet: 15, bigFlow: 25 } },
  { name: 'diverse-45', override: { minFlowBuyers: 45, minNet: 15, bigFlow: 25 } },
  { name: 'diverse-35-tp1.6', override: { minFlowBuyers: 35, minNet: 15, bigFlow: 25, tp: 1.6 } },
  { name: 'diverse-35-maxe2', override: { minFlowBuyers: 35, minNet: 15, bigFlow: 25, maxEntries: 2 } },
  { name: 'diverse-35-cooldown150', override: { minFlowBuyers: 35, minNet: 15, bigFlow: 25, cooldown: 150 } },
  { name: 'buyers60-maxe2', override: { minFlowBuyers: 60, maxEntries: 2 } },
  { name: 'buyers60-tp1.6', override: { minFlowBuyers: 60, tp: 1.6 } },
];

for (const v of variants) {
  const p = { ...DEFAULT_PARAMS, ...LOW, ...v.override };
  const r = simulate(ds, hello, createStrategy(p));
  const sorted = [...r.perMint.values()].sort((a, b) => (a > b ? -1 : 1));
  const top3 = sorted.slice(0, 3).reduce((a, b) => a + b, 0n);
  const share = r.netPnl > 0n ? (Number(top3) / Number(r.netPnl)).toFixed(2) : 'n/a';
  console.log(
    `${v.name.padEnd(22)} net ${sol(r.netPnl).padStart(7)}  dd ${r.maxDrawdown.toFixed(3)}  coins ${String(r.mints).padStart(3)}  trips ${String(r.trips.length).padStart(4)}  top3share ${share}`
  );
}
