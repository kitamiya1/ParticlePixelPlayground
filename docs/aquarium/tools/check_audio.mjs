import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../../../', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL('src/aquarium/audio/' + file, root), 'utf8'));
const catalog = read('catalog.json'), releases = read('releases.json');
const dir = new URL('public/audio/', root);
const files = new Set(existsSync(dir) ? readdirSync(dir) : []);
let count = 0, bytes = 0;
for (const [id, row] of Object.entries(catalog)) {
  if (!/^[A-Za-z0-9-]+$/.test(id) || row.length !== 6 || !row[0] || !row[1] || !row[3] ||
      !['sfx', 'ambience', 'music'].includes(row[2]) || ![2,3,4].includes(row[4]) ||
      !['', 'loop', 'short'].includes(row[5])) throw Error('音響台帳の不整合 ' + id);
}
for (const [id, clips] of Object.entries(releases)) {
  if (!Object.hasOwn(catalog, id) || !Array.isArray(clips)) throw Error('未登録の音 ' + id);
  const music = catalog[id][2] === 'music';
  for (const c of clips) {
    const name = c.file?.split('/').pop();
    if (!name || !/^[A-Za-z0-9-]+\.(mp3|flac)$/.test(name) || c.file !== './audio/' + name ||
        !name.startsWith(id + '-') || !files.delete(name) || !name.endsWith(music ? '.mp3' : '.flac') ||
        !['medium', music ? 'small-music' : 'small-sfx'].includes(c.model) ||
        !Number.isInteger(c.seed) || !(c.seconds > 0) || !c.revision || !c.license ||
        (c.closeAt !== undefined && (id !== 'shut' || !(c.closeAt > 0 && c.closeAt < c.seconds))) ||
        typeof c.approved !== 'boolean') throw Error('公開記録を確認 ' + id);
    const buffer = readFileSync(new URL(name, dir));
    if (c.bytes !== buffer.length || c.sha256 !== createHash('sha256').update(buffer).digest('hex'))
      throw Error('サイズかハッシュの不一致 ' + name);
    count++;
    bytes += c.bytes;
  }
}
if (files.size) throw Error('台帳にないファイル ' + [...files].join(', '));
console.log('音響台帳 ' + Object.keys(catalog).length + '項目、公開音源 ' + count + '件、' + bytes + 'B');
