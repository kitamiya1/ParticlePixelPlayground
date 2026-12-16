// Pages のビルド前に、配置ファイルの貼り付け間違い・重複・壊れた変換を検出する。
import { readFileSync } from 'node:fs';
import { readLandscape } from '../../../src/aquarium/LandscapeData.ts';
import {checkMedia} from './field_media.mjs';

const layout = JSON.parse(readFileSync(new URL('../../../src/aquarium/fieldStandard.json', import.meta.url),'utf8'));
function check(ok, message) {
  if (!ok) throw new Error('fieldStandard.json — ' + message);
}
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const point = v => Array.isArray(v) && v.length===3 && v.every(Number.isFinite);
check(layout?.format==='aqua-field' && [1,2].includes(layout.version),'配置の形式または版');
check(record(layout.objects) && Array.isArray(layout.clones) && record(layout.pipes),'objects / clones / pipes が必要です');
const ids = new Set();
function transform(id, obj) {
  check(record(obj) && id && !ids.has(id),'配置 ID ' + id);
  ids.add(id);
  for (const k of ['r','s','t']) if (k in obj) check(point(obj[k]),id+' '+k);
  if (obj.s) check(obj.s.every(n=>n>0),id+' 倍率');
  if (obj.a) check(record(obj.a) && Object.values(obj.a).every(v=>point(v) || Number.isFinite(v) || typeof v==='boolean' || typeof v==='string'),id+' 属性');
  if (obj.a && 'landscape' in obj.a) {
    check(typeof obj.a.landscape==='string',id+' 地形属性');
    readLandscape(obj.a.landscape);
  }
}
for (const [id,obj] of Object.entries(layout.objects)) transform(id,obj);
for (const c of layout.clones) {
  check(typeof c.src==='string' && c.id?.startsWith(c.src+'~') && /^[1-9]\d*$/.test(c.id.slice(c.src.length+1)),'複製の ID');
  transform(c.id,c);
}
for (const [id,p] of Object.entries(layout.pipes)) {
  check(record(p) && ['drain','ret','fall'].includes(id),'配管 '+id);
  if ('pts' in p) check(Array.isArray(p.pts) && p.pts.length>=2 && p.pts.every(point) &&
    p.pts.slice(1).every((v,i)=>v.some((n,j)=>Math.abs(n-p.pts[i][j])>1e-6)),id+' の折れ線');
  if ('inner' in p) check(Number.isFinite(p.inner) && p.inner>.05,id+' の半径');
}
await checkMedia(layout);
console.log('fieldStandard.json OK', ids.size);
