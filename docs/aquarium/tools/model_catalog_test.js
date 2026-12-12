// atlas.html の開発サーバーで testCatalog() を呼ぶ。通常のセーブ・配置には触れない。
import { catalog, studyById } from '/src/aquarium/StudyCatalog.ts';
import { withCellScale } from '/src/render/pixelmesh/MeshBuild.ts';

export function testCatalog() {
  const ids = new Set();
  let max = 0;
  for (const row of catalog) {
    const check = (ok,what) => { if (!ok) throw new Error(row.id + ' ' + what); };
    check(!ids.has(row.id) && row.id.startsWith(row.world + ':'), 'ID');
    ids.add(row.id);
    check(studyById(row.world==='home'?'pc':'home',row.id)===undefined, '別世界から参照');
    check(row.mm>0 && row.scale>0, '寸法');
    for (const detail of [1,1.65]) {
      const {tri,shape}=withCellScale(detail,row.build);
      check(tri.triCount && tri.index.every(i=>i<tri.vertexCount),'三角形');
      check(tri.pos.every(Number.isFinite) && tri.nrm.every(Number.isFinite),'非有限値');
      check(!tri.bone || tri.bone.every(i=>i<25),'骨格');
      if(row.group==='カニ') {
        check(shape && tri.bone.includes(2) && tri.bone.includes(5),'両手');
        check(tri.col.some(c=>c>0 && c<245),'色の飽和');
      }
      max=Math.max(max,tri.triCount);
    }
  }
  if(catalog.filter(r=>r.group==='カニ').length!==17) throw new Error('カニの登録数');
  return {total:ids.size, newModels:catalog.filter(r=>!r.original).length, pc:catalog.filter(r=>r.world==='pc').length, max};
}
