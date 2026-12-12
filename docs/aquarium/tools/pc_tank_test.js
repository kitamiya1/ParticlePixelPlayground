// pc-tank.html?nosave から実行。端末の保存には触れない。
import {createPc,readPc,movePc,carePc,advancePc,discoverPc,activePc,beacon,MAX_ABSENCE,LIMIT} from '/src/aquarium/PcWorld.ts';
import {emptyLayout,mapPoint} from '/src/aquarium/AquaField.ts';
import {ApartmentField} from '/src/aquarium/ApartmentField.ts';
import {AquaComputer,keyboardSensors} from '/src/aquarium/AquaComputer.ts';

export function testPc() {
  const check=(ok,why)=>{if(!ok)throw new Error(why);};
  const s=createPc('care',10000), data=()=>JSON.stringify(s), first=s.selected;
  check(!readPc(data(),'creative')&&!readPc('{"version":1}','care'),'種類と保存領域');
  const bad=structuredClone(s);
  activePc(bad).organ='home:sawagani';
  check(!readPc(JSON.stringify(bad),'care'),'世界を越えた部品を拒否');
  const point=beacon(0);
  check(!discoverPc(s,0,0)&&discoverPc(s,point.x,point.z)&&!discoverPc(s,point.x,point.z),'接触と重複防止');
  const act=action=>carePc(s,action,'clay','wing','pc:c2',()=>.01);
  act('harvest');act('breed');
  const baby=activePc(s);
  check(baby.parents[0]===first && baby.variant && !baby.growth,'出生');
  act('feed');
  check(movePc(s,1)&&!movePc(s,1)&&s.tanks[0].residents.length===2,'移動');
  check(!advancePc(s,2300)&&!baby.growth,'時計逆行');
  check(advancePc(s,100000000)===MAX_ABSENCE && baby.growth===1,'長期離席');
  const resumed=readPc(data(),'care');
  check(resumed && !advancePc(resumed,100000000) && JSON.stringify(resumed)===data(),'再加算なし');
  act('sell');check(s.selected===baby.id,'最後の一匹を保持');
  movePc(s,0);act('sell');check(s.coins===58,'変異の価値');
  const free=createPc('creative',10000);
  for(let i=0;i<15;i++)carePc(free,'buy','firefly','wing','');
  check(free.tanks[0].residents.length===LIMIT && activePc(free).organ==='wing','上限と器官');
  const layout=emptyLayout();
  layout.objects['home:computer']={t:[3,4,5],r:[0,47,0],s:[1.1,1,.8]};
  const field=new ApartmentField(layout);
  const pc=field.shapes.find(s=>s.id==='home:computer');
  const {min,max}=pc.pieces.find(p=>p.detail).box;
  const tip={p:mapPoint(pc.matrix,(min[0]+max[0])/2,max[1],(min[2]+max[2])/2),r:.008,skip:null};
  const sensors=keyboardSensors(field);
  check(sensors.length===1 && sensors[0](tip) && !sensors[0]({...tip,skip:{}}) && !sensors[0]({...tip,p:[0,0,0]}),'編集した机上のキーと空いた鋏');
  const panel=new AquaComputer(field,()=>{},true);
  panel.press([tip]);
  check(panel.open && document.querySelector('iframe').src.endsWith('pc-tank.html?nosave'),'仮想水槽を開く');
  return '時刻、領域、個体、売買、水槽、器官、キーボード接触を確認';
}
