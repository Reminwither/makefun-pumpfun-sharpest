// Third sweep: exposure sizing for the drawdown target.
import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(3);

const variants: { name: string; override: Partial<Params> }[] = [
  { name: 'base', override: {} },
  { name: 'stake-.15-.25', override: { smallStake: 0.15, bigStake: 0.25 } },
  { name: 'stake-.12-.20', override: { smallStake: 0.12, bigStake: 0.2 } },
  { name: 'stake-.10-.16', override: { smallStake: 0.1, bigStake: 0.16 } },
  { name: 'stake-.08-.13', override: { smallStake: 0.08, bigStake: 0.13 } },
  { name: 'stake-.12-.20-m3', override: { smallStake: 0.12, bigStake: 0.2, maxMain: 3 } },
  { name: 'stake-.12-.20-m2', override: { smallStake: 0.12, bigStake: 0.2, maxMain: 2 } },
  { name: 'stake-.15-.25-m3', override: { smallStake: 0.15, bigStake: 0.25, maxMain: 3 } },
  { name: 'stake-.20-.35-m3', override: { smallStake: 0.2, bigStake: 0.35, maxMain: 3 } },
];

for (const v of variants) {
  const p = { ...DEFAULT_PARAMS, ...v.override };
  const r = simulate(ds, hello, createStrategy(p));
  console.log(
    `${v.name.padEnd(18)} net ${sol(r.netPnl).padStart(7)}  dd ${r.maxDrawdown.toFixed(3)}  coins ${String(r.mints).padStart(3)}  trips ${String(r.trips.length).padStart(4)}  rej ${r.rejected}`
  );
}
