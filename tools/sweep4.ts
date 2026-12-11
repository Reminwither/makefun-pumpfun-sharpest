// Fourth sweep: entry quality at low exposure (target DD <= 15%).
import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(3);
const LOW: Partial<Params> = { smallStake: 0.1, bigStake: 0.16 };

const variants: { name: string; override: Partial<Params> }[] = [
  { name: 'low-base', override: {} },
  { name: 'net-30', override: { minNet: 30 } },
  { name: 'buyers-60', override: { minFlowBuyers: 60 } },
  { name: 'near-high', override: { maxDrawdown: 0.2 } },
  { name: 'runup-20', override: { maxRunup: 20 } },
  { name: 'bigflow-45', override: { bigFlow: 45 } },
  { name: 'quality', override: { minNet: 25, minFlowBuyers: 50, maxDrawdown: 0.25, maxRunup: 30 } },
  { name: 'quality2', override: { minNet: 25, maxDrawdown: 0.25, bigFlow: 45, maxRunup: 30 } },
  { name: 'younger', override: { maxAge: 1500 } },
  { name: 'age-100-2000', override: { minAge: 100, maxAge: 2000 } },
  { name: 'tp-1.5', override: { tp: 1.5 } },
  { name: 'sl-0.88', override: { sl: 0.88 } },
  { name: 'hold-150', override: { maxHold: 150 } },
];

for (const v of variants) {
  const p = { ...DEFAULT_PARAMS, ...LOW, ...v.override };
  const r = simulate(ds, hello, createStrategy(p));
  console.log(
    `${v.name.padEnd(15)} net ${sol(r.netPnl).padStart(7)}  dd ${r.maxDrawdown.toFixed(3)}  coins ${String(r.mints).padStart(3)}  trips ${String(r.trips.length).padStart(4)}  rej ${r.rejected}`
  );
}
