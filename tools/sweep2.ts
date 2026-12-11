// Second sweep: target drawdown reduction while preserving PnL.
import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(3);

const variants: { name: string; override: Partial<Params> }[] = [
  { name: 'base', override: {} },
  { name: 'trail-tight', override: { trailArm: 1.2, trailGiveback: 0.85 } },
  { name: 'trail-tighter', override: { trailArm: 1.15, trailGiveback: 0.9 } },
  { name: 'rev-2', override: { flowReversal: -2 } },
  { name: 'rev-0', override: { flowReversal: 0 } },
  { name: 'hold-120', override: { maxHold: 120 } },
  { name: 'tp-1.4', override: { tp: 1.4 } },
  { name: 'trail+rev', override: { trailArm: 1.2, trailGiveback: 0.85, flowReversal: -2 } },
  { name: 'trail+hold', override: { trailArm: 1.2, trailGiveback: 0.85, maxHold: 150 } },
  { name: 'trail+tp', override: { trailArm: 1.2, trailGiveback: 0.85, tp: 1.5 } },
  { name: 'trail+rev+hold', override: { trailArm: 1.2, trailGiveback: 0.85, flowReversal: -2, maxHold: 150 } },
  { name: 'all-tight', override: { trailArm: 1.2, trailGiveback: 0.88, flowReversal: -2, maxHold: 150, tp: 1.5, smallStake: 0.2, bigStake: 0.35, maxMain: 3 } },
];

for (const v of variants) {
  const p = { ...DEFAULT_PARAMS, ...v.override };
  const r = simulate(ds, hello, createStrategy(p));
  const sorted = [...r.perMint.values()].sort((a, b) => (a > b ? -1 : 1));
  const top3 = sorted.slice(0, 3).reduce((a, b) => a + b, 0n);
  console.log(
    `${v.name.padEnd(17)} net ${sol(r.netPnl).padStart(7)}  dd ${r.maxDrawdown.toFixed(3)}  coins ${String(r.mints).padStart(3)}  trips ${String(r.trips.length).padStart(4)}  top3 ${sol(top3).padStart(7)}`
  );
}
