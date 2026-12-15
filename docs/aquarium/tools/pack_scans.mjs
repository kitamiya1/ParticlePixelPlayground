// bake_scans.py の出力（scans.json）を本編のデータへ分ける。
//   node docs/aquarium/tools/pack_scans.mjs <scans.json>
//   node docs/aquarium/tools/pack_scans.mjs <propScans.json> propScans   … 追加の配置素材を src/aquarium/scan/propScans.json だけに書く（小石は触らない）
// - 小石の 8 種（pebble0〜7）→ src/aquarium/scan/pebbleScans.ts（景色の小石が同期で使う）
// - 配置用の自然物 → src/aquarium/scan/natureScans.json（ScanMesh.loadNatureScans が別のチャンクで読む）
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src) throw new Error('scans.json を指定してください');
const all = JSON.parse(fs.readFileSync(src, 'utf8'));
const keep = ({ tris, verts, min, max, pos, col, idx, ell, grid }) => ({ tris, verts, min, max, pos, col, idx, ...(ell && !grid ? { ell } : {}), ...(grid ? { grid } : {}) });
const chunk = process.argv[3];
if (chunk) {
  const out = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, keep(v)]));
  const file = path.resolve('src/aquarium/scan', chunk + '.json');
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(chunk, Object.keys(out).length, 'tris', Object.values(out).reduce((a, r) => a + r.tris, 0), 'bytes', fs.statSync(file).size);
  process.exit(0);
}
const pebbles = Object.keys(all).filter(k => /^pebble\d$/.test(k)).sort().map(k => keep(all[k]));
const nature = Object.fromEntries(Object.entries(all).filter(([k]) => !/^pebble\d$/.test(k)).map(([k, v]) => [k, keep(v)]));
const dir = path.resolve('src/aquarium/scan');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'pebbleScans.ts'),
  '// 生成物（docs/aquarium/tools/pack_scans.mjs）。Poly Haven（CC0 1.0）の石のスキャン 8 種を [-1, 1] の箱に収めた軽いメッシュ。\n' +
  "import type { ScanRecord } from '../ScanMesh';\n\n" +
  `export const PEBBLE_SCANS: ScanRecord[] = ${JSON.stringify(pebbles)};\n`);
fs.writeFileSync(path.join(dir, 'natureScans.json'), JSON.stringify(nature));
const sum = (o) => Object.values(o).reduce((a, r) => a + r.tris, 0);
console.log('pebbles', pebbles.length, 'tris', pebbles.reduce((a, r) => a + r.tris, 0), 'nature', Object.keys(nature).length, 'tris', sum(nature),
  'bytes', fs.statSync(path.join(dir, 'natureScans.json')).size);
