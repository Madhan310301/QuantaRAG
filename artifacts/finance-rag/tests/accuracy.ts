/** Prints how the app does on the hand-made answer key. Run with: pnpm run accuracy */
import fs from 'node:fs';
import path from 'node:path';
import { ask } from '../src/engine/answer';
import { judge, type Check } from '../src/engine/score';
import { loadHcltech } from './load';

const checks = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'questions-hcltech.json'), 'utf8')) as Check[];
const docs = await loadHcltech();
const tally = { right: 0, refused: 0, wrong: 0 };
for (const check of checks) {
  const answers = ask(check.ask, { docs });
  const verdict = judge(check, answers);
  tally[verdict]++;
  if (verdict !== 'right') console.log(`${verdict}: ${check.ask}\n   ${answers[0].headline} ${answers[0].reason}`);
}
console.log(`${checks.length} questions: ${tally.right} right, ${tally.refused} not answered, ${tally.wrong} wrong`);
