// atlas.html の開発サーバーで testCatalog() を呼ぶ。通常のセーブ・配置には触れない。
import { catalog, studyById } from '/src/aquarium/StudyCatalog.ts';
import { STUDY_SCALE, sizeRatio } from '/src/aquarium/AquaCreatureSize.ts';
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
    if(!row.original && (row.group==='カニ'||row.group==='生き物')){
      const rule=STUDY_SCALE[row.id.split(':')[1]];
      check(rule && row.mm===rule.mm && row.scale===sizeRatio(rule),'基準個体の縮尺');
    }
    for (const detail of [1,1.65]) {
      const {tri,shape}=withCellScale(detail,row.build);
      check(tri.triCount && tri.index.every(i=>i<tri.vertexCount),'三角形');
      check(tri.pos.every(Number.isFinite) && tri.nrm.every(Number.isFinite),'非有限値');
      check(!tri.bone || tri.bone.every(i=>i<25),'骨格');
      if(row.school){
        check(row.world==='home' && row.habitat?.length && row.motion==='paddle','遊泳比較の水域');
        check(tri.bone.includes(1) && tri.bone.includes(0) && tri.bone.every(i=>i<2),'遊泳比較の尾');
        for(let j=0;j<tri.index.length;j+=3){
          const a=tri.bone[tri.index[j]];
          check(a===tri.bone[tri.index[j+1]] && a===tri.bone[tri.index[j+2]],'尾と体にまたがる面');
        }
      }
      if(row.joint) {
        check(tri.bone.includes(0) && tri.bone.includes(1),'固定部と可動部');
        check(row.joint.pivot.every(Number.isFinite) && Number.isFinite(row.joint.amount) && row.joint.amount!==0,'可動範囲');
        for(let axis=0;axis<3;axis++) {
          let min=Infinity,max=-Infinity;
          for(let i=0;i<tri.vertexCount;i++)if(tri.bone[i]===1) {
            const v=tri.pos[3*i+axis];
            min=Math.min(min,v);
            max=Math.max(max,v);
          }
          const x=row.joint.grip[axis];
          check(x>=min-1 && x<=max+1,'可動部の外接箱と把持点');
        }
      }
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
