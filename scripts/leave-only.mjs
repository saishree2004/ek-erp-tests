// Runs a subset of the leave flow: npm run test:leave:only -- D1 D2 E [extra playwright args, e.g. --headed to watch]
// leave-plan, leave-baseline and leave-restore run anyway (Playwright runs dependencies and teardown in full);
// z-final ("Leave flow end:") is added so the balance and no-Pending checks cover this subset.
import { spawnSync } from 'node:child_process';

const NAMES = ['BUG-001', 'A', 'B', 'C', 'D1', 'D2', 'E'];
const args = process.argv.slice(2);
const picked = args.filter((a) => !a.startsWith('-'));
const rest = args.filter((a) => a.startsWith('-'));
const unknown = picked.filter((n) => !NAMES.includes(n));
if (!picked.length || unknown.length) {
  console.error(`Usage: npm run test:leave:only -- <${NAMES.join('|')}>... [--max-failures=1] [--headed]${unknown.length ? `\nUnknown: ${unknown.join(', ')}` : ''}`);
  process.exit(2);
}
const titles = picked.map((n) => (n === 'BUG-001' ? 'BUG-001:' : `Scenario ${n}:`));
const grep = [...titles, 'Leave flow end:'].join('|');
console.log(`Leave subset: ${picked.join(', ')} (+ plan, baseline, z-final, restore). --grep "${grep}"`);
const run = spawnSync('npx', ['--no-install', 'playwright', 'test', '--project=leave-flow', '--grep', grep, ...rest], { stdio: 'inherit', env: { ...process.env, ALLOW_LEAVE_RUN: '1' } });
process.exit(run.status ?? 1);
