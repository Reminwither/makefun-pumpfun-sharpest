// Fifth sweep: combine the best low-DD levers.
import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(3);
const LOW: Partial<Params> = { smallStake: 0.1, bigStake: 0.16 };

const variants: { name: string; override: Partial<Params> }[] = [
  { name: 'buyers60+sl88', override: { minFlowBuyers: 60, sl: 0.88 } },
  { name: 'buyers60+sl88+m3', override: { minFlowBuyers: 60, sl: 0.88, maxMain: 3 } },
  { name: 'buyers60+sl90', override: { minFlowBuyers: 60, sl: 0.9 } },
  { name: 'buyers70+sl88', override: { minFlowBuyers: 70, sl: 0.88 } },
  { name: 'buyers60+sl88+net25', override: { minFlowBuyers: 60, sl: 0.88, minNet: 25 } },
  { name: 'buyers60+sl88+dd25', override: { minFlowBuyers: 60, sl: 0.88, maxDrawdown: 0.25 } },
  { name: 'buyers60+sl88+bigflow45', override: { minFlowBuyers: 60, sl: 0.88, bigFlow: 45 } },
  { name: 'stake.11-.18+b60+sl88', override: { smallStake: 0.11, bigStake: 0.18, minFlowBuyers: 60, sl: 0.88 } },
  { name: 'stake.11-.18+b60+sl88+dd25', override: { smallStake: 0.11, bigStake: 0.18, minFlowBuyers: 60, sl: 0.88, maxDrawdown: 0.25 } },
];

for (const v of variants) {
  const p = { ...DEFAULT_PARAMS, ...LOW, ...v.override };
  const r = simulate(ds, hello, createStrategy(p));
  console.log(
    `${v.name.padEnd(27)} net ${sol(r.netPnl).padStart(7)}  dd ${r.maxDrawdown.toFixed(3)}  coins ${String(r.mints).padStart(3)}  trips ${String(r.trips.length).padStart(4)}  rej ${r.rejected}`
  );
}
