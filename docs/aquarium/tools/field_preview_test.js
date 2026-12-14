// Vite の aquarium.html?dev=1&nosave&fieldsample=1 で、使い捨てのブラウザコンテキストから実行。
import { FIELD_KEY, FIELD, emptyLayout } from '/src/aquarium/AquaField.ts';

export function checkFieldPreview() {
  const params=new URLSearchParams(location.search);
  if (!params.has('nosave') || !params.has('fieldsample') || FIELD.test || FIELD.local) throw Error('標準の検証専用');
  const editor=window.__fieldEd, {world,board}=window.__aqua;
  const saved=localStorage.getItem(FIELD_KEY);
  const assert=(ok,label)=>{ if (!ok) throw Error(label); };
  const id='prop:fieldSample', data=emptyLayout();
  const edit=()=>editor.importText(JSON.stringify(data));
  const distance=x=>world.contactSolid(x,10,0);
  board.openTab('field');
  editor.setActive(true);
  try {
    const initial=distance(0);
    assert(initial>0,'配置前の空間');
    data.objects[id]={t:[-12,21.34,-21],a:{climbMode:1,ceilingWalk:true}};
    edit();
    assert(distance(0)<-.5 && editor.ghosts.get(id)?.some(m=>m.parent),'描画と接触');
    assert(Math.abs(world.climbSolid(0,10.6,0))<.002 && world.ceilingAllowed(0,9.4,0),'上面と天井');
    data.objects[id].t[0]=-9;
    edit();
    assert(distance(0)>.5 && distance(3)<-.5,'移動前後');
    data.objects[id].a.climbMode=2;
    edit();
    assert(world.climbSolid(3,10.6,0)>.1 && !world.ceilingAllowed(3,9.4,0),'登攀禁止');
    data.objects[id].a.solid=false;
    edit();
    assert(distance(3)>.5,'衝突を無効化');
    editor.undo();
    assert(distance(3)<-.5,'取り消し');
    const clone=id+'~1';
    data.clones.push({id:clone,src:id,t:[-6,21.34,-21],r:[0,90,0],s:[1.5,1,1],a:{shape:2}});
    edit();
    assert(distance(6)<-.5 && world.contactSolid(6,10,.9)<0,'複製の回転と拡大');
    data.clones[0].a.fieldVisible=false;
    edit();
    assert(distance(6)>.5 && !editor.ghosts.get(clone)?.some(m=>m.parent),'非表示');
    data.clones=[];
    edit();
    assert(distance(6)>.5,'複製削除');
    const pipe=world.stand.drain;
    data.pipes.drain={pts:pipe.pts.map(([x,y,z])=>[x+2,y,z]),inner:pipe.inner};
    edit();
    assert(world.stand.drainAxis[0]===pipe.pts[0][0]+2,'配管の移動');
    editor.setActive(false);
    assert(world.stand.drainAxis[0]===pipe.pts[0][0] && distance(0)===initial,'編集終了');
    return true;
  } finally {
    editor.setActive(false);
    if (saved===null) localStorage.removeItem(FIELD_KEY);
    else localStorage.setItem(FIELD_KEY,saved);
  }
}
