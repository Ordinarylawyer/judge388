// 全パターンの期待結果とエンジン出力を照合する: node tests/engine.mjs
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
globalThis.J388 = {};
['data.js', 'engine.js', 'presets.js'].forEach((f) => require(path.join(here, '..', 'site', 'js', 'engine', f)));
const J = globalThis.J388;
let fail = 0;
for (const p of J.PRESETS) {
  const r = J.engine.evaluate(p.build());
  const ok = r.verdict === p.expect;
  const missing = p.refs.filter((id) => {
    const all = new Set([...r.stepRefs, ...r.effectRefs, ...Object.values(r.reqs).flatMap((q) => q.refs)]);
    return !all.has(id);
  });
  const unknown = Object.values(r.reqs).flatMap((q) => q.refs).concat(r.stepRefs, r.effectRefs).filter((id) => !J.CASES[id]);
  const st = Object.values(r.reqs).map((q) => q.id + ':' + q.status).join(' ');
  if (!ok || missing.length || unknown.length) fail++;
  console.log((ok && !missing.length && !unknown.length ? 'PASS' : 'FAIL'), p.id, p.title, '=>', r.verdict, '(expect ' + p.expect + ')', st,
    missing.length ? ' missing refs:' + missing : '', unknown.length ? ' unknown:' + unknown : '');
}
// 売却後の所有関係の検査
const afterChecks = [
  ['p33', ['A'], ['Y']],        // 建物全体が売却され、土地はAのまま
  ['p42', ['B', 'X'], ['A']],   // 土地のA持分のみ売却
  ['p03', ['X'], ['Y']],
  ['p22', ['X'], ['B']]
];
for (const [id, land, bldg] of afterChecks) {
  const r = J.engine.evaluate(J.PRESETS.find((p) => p.id === id).build());
  const ok = JSON.stringify(r.after.land) === JSON.stringify(land) && JSON.stringify(r.after.bldg) === JSON.stringify(bldg);
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', id, 'after', JSON.stringify(r.after));
}
console.log(`engine: ${fail ? 'FAIL ' + fail : 'PASS'}`);
process.exit(fail ? 1 : 0);
