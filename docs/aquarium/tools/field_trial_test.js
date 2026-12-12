// 開発サーバーの aquarium.html?trial=tide / reef / desk。編集前に少し歩いてから呼ぶ。
import { FIELD_TRIAL, FIELD_KEY, FIELD, baseLayout, loadDraft, saveDraft } from '/src/aquarium/AquaField.ts';

export function testTrial() {
  const id=FIELD_TRIAL;
  const {crab:c,world:w,camera,save,board}=window.__aqua;
  const check=(ok,what)=>{if(!ok)throw new Error(id+' '+what);};
  check(id && !FIELD.test && save.store.kind==='memory','試走専用セーブ');
  check(board.viewState==='min','ボード初期状態');
  check(Math.hypot(camera.pose.pos[0]-c.x,camera.pose.pos[2]-c.z)<10,'カメラ追従');
  if (id==='desk') {
    check(w.stand.props.length>=6 && c.y>4,'机の上');
  } else {
    const t=w.tanks.comparison;
    const [,y]=t.toLocal(c.x,c.y,c.z);
    check(t.placement.habitat===(id==='reef'?'marine':'brackish'),'水域');
    check(w.tanks.at(c.x,c.y+c.radius,c.z)===t && y<t.placement.bounds.waterY,'水槽の内部');
    check(id==='reef'?c.radius>1:c.shape.pressRadius.R>c.shape.pressRadius.L*2,'体格');
  }
  const regular='aqua.fieldLayout.v1';
  const before=localStorage.getItem(regular),old=sessionStorage.getItem(FIELD_KEY);
  const draft=baseLayout();
  draft.note='testTrial';
  try {
    saveDraft(draft);
    check(loadDraft().note===draft.note && sessionStorage.getItem(FIELD_KEY)!==null,'タブ内の下書き');
    check(localStorage.getItem(regular)===before && localStorage.getItem(FIELD_KEY)===null,'通常配置を保護');
  } finally {
    if(old===null)sessionStorage.removeItem(FIELD_KEY);
    else sessionStorage.setItem(FIELD_KEY,old);
  }
  return {id,position:[c.x,c.y,c.z],habitat:w.tanks.comparison?.placement.habitat};
}

// 魚を入れられない水深・水域、PC内専用の種では count=0。通常の配置に書き込まない。
export async function testSchool(id,count) {
  const {tanks,save}=window.__aqua;
  const t=tanks.comparison, fish=t.life.fish;
  const check=(ok,msg)=>{if(!ok)throw Error(id+' '+msg);};
  check(FIELD_TRIAL==='shoal' && save.store.kind==='memory','遊泳比較の保存');
  check(fish.length===count && !t.life.shrimp.length,'比較する個体数');
  check(count?t.previewFish?.id===id:!t.previewFish,'選択した種');
  check(!t.snapshot().residents.length && !t.snapshot().food.critters.length,'観察個体の隔離');
  if(!count)return 'empty';
  const phase=fish[0].phase;
  await new Promise(resolve=>setTimeout(resolve,1100));
  check(fish[0].phase!==phase,'遊泳の更新');
  const r=t.previewFish.scale*.64,b=t.placement.bounds;
  for(const f of fish)check(Math.abs(f.x)<=b.maxX-r+.001 && Math.abs(f.z)<=b.maxZ-r+.001 &&
    f.y>=t.placement.substrate+r-.001 && f.y<=b.waterY-r+.001,'遊泳域');
  return t.previewFish.label;
}
