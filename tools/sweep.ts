// Screen parameter variants on the dev window with the local engine port.
//   node tools/sweep.ts <kit dir>
import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) { console.error('usage: node tools/sweep.ts <kit dir>'); process.exit(2); }
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(3);

const variants: { name: string; override: Partial<Params> }[] = [
  { name: 'base', override: {} },
  { name: 'low-exposure', override: { smallStake: 0.18, bigStake: 0.32, maxMain: 3 } },
  { name: 'tight-stops', override: { sl: 0.88, trailArm: 1.3, trailGiveback: 0.75, tp: 1.5 } },
  { name: 'wider-entries', override: { minFlowBuyers: 30, minNet: 15, minRq: 8, maxRq: 350, bigFlow: 25 } },
  { name: 'let-run', override: { tp: 2.2, maxHold: 400, sl: 0.86 } },
  { name: 'lower-dd-combo', override: { smallStake: 0.2, bigStake: 0.35, maxMain: 3, sl: 0.88, trailArm: 1.35, trailGiveback: 0.75 } },
  { name: 'wide-and-tight', override: { minFlowBuyers: 30, minNet: 15, bigFlow: 25, sl: 0.88, tp: 1.6, maxMain: 3 } },
  { name: 'wide-lowdd', override: { minFlowBuyers: 32, minNet: 18, bigFlow: 28, smallStake: 0.2, bigStake: 0.35, maxMain: 3, sl: 0.88, trailArm: 1.35, trailGiveback: 0.75 } },
];

for (const v of variants) {
  const p = { ...DEFAULT_PARAMS, ...v.override };
  const r = simulate(ds, hello, createStrategy(p));
  const wins = r.trips.filter((t) => t.pnl > 0n).length;
  const sorted = [...r.perMint.values()].sort((a, b) => (a > b ? -1 : 1));
  const top3 = sorted.slice(0, 3).reduce((a, b) => a + b, 0n);
  console.log(
    `${v.name.padEnd(16)} net ${sol(r.netPnl).padStart(7)}  dd ${r.maxDrawdown.toFixed(3)}  coins ${String(r.mints).padStart(3)}  trips ${String(r.trips.length).padStart(4)}  wins ${String(wins).padStart(3)}  top3 ${sol(top3).padStart(7)}  rej ${r.rejected}`
  );
}
