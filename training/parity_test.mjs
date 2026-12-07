// 核对浏览器推理与 Python 训练结果是否一致：node training/parity_test.mjs
import { readFileSync } from 'node:fs';
import { setNormMap } from '../site/js/text.js';
import { IntentModel } from '../site/js/intent.js';

const root = new URL('../', import.meta.url);
const read = p => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
setNormMap(read('tools/norm_char_map.json'));
const model = new IntentModel(read('site/models/intent.json'));
const { cases } = read('training/parity_cases.json');

const TOL = 1e-4; // 导出权重保留 6 位小数，误差应在 1e-5 量级
let worst = 0, failed = 0;
for (const c of cases) {
  const js = model.proba(c.text);
  if (c.proba === null || js === null) {
    const ok = c.proba === null && js === null;
    if (!ok) failed++;
    console.log(`${ok ? 'ok ' : 'BAD'} 空输入 ${JSON.stringify(c.text)}`);
    continue;
  }
  const d = Math.max(...js.map((v, i) => Math.abs(v - c.proba[i])));
  worst = Math.max(worst, d);
  if (d > TOL) failed++;
  const top = model.predict(c.text);
  console.log(`${d > TOL ? 'BAD' : 'ok '} ${d.toExponential(1)}  ${top.display.padEnd(2, '　')} ${c.text}`);
}
console.log(`\n最大误差 ${worst.toExponential(2)}，${failed ? `${failed} 条不一致` : '全部一致'}`);
process.exit(failed ? 1 : 0);
