// node docs/aquarium/tools/nursery_test.js  (Node 24)
import assert from 'node:assert/strict';
import {CARE, CARE_KEY, advanceNursery, breedBee, openNursery, tend, freshNursery} from '../../../src/aquarium/AquaNursery.ts';

const c={light:true,fresh:true,substrate:1,depth:4,flow:.5};
const start=1000000, stored=new Map();
const store={getItem:k=>stored.get(k)??null, setItem:(k,v)=>stored.set(k,v)};
const write=openNursery(store,start),n=write.n;
assert.equal(tend(n,'harvest',0),false);
assert.ok(tend(n,'divide',2,()=>0));
assert.equal(n.beds[2].hue,1);
assert.ok(tend(n,'transplant',0));
assert.equal(new Set(n.beds.map(b=>b.slot)).size,3);
assert.ok(tend(n,'isolate',2));
assert.equal(breedBee(n,c,2,3,'試作'),false);
tend(n,'isolate',2);
assert.equal(breedBee(n,{...c,fresh:false},2,3,'試作'),false);
assert.equal(breedBee(n,c,1,2,'試作'),false);
assert.ok(breedBee(n,c,2,3,'深紅',()=>.5));
assert.equal(tend(n,'isolate',2),false);
assert.equal(breedBee(n,c,4,1,'重複'),false);
const expected=structuredClone(n.eggs.young);
assert.equal(advanceNursery(n,c,start-10000),0);
assert.equal(n.saved,start);
assert.equal(advanceNursery(n,{...c,fresh:false},start+180000),0);
assert.equal(n.eggs.seconds,CARE.hatch);
assert.ok(write.save());
assert.deepEqual([...stored.keys()],[CARE_KEY]);
const reload=openNursery(store,start);
const after=start+86400000*30;
const short=structuredClone(n);
advanceNursery(short,c,n.saved+CARE.offline*1000);
assert.equal(advanceNursery(reload.n,c,after),2);
assert.equal(reload.n.stock[4].name,'深紅');
assert.equal(reload.n.stock[4].father,3);
assert.equal(reload.n.stock[4].white,expected[0].white);
assert.deepEqual(reload.n,{...short,saved:after});
assert.ok(reload.save());
const again=openNursery(store,after);
assert.equal(advanceNursery(again.n,c,after),0);
assert.equal(again.n.stock.length,6);
assert.equal(write.save(),false);
assert.equal(openNursery(null,start).save(),false);
assert.ok(tend(again.n,'harvest',2));
for(let i=1;i<6;i++) {
  again.n.food=.75;again.n.waste=.09;
  assert.equal(breedBee(again.n,c,2,1,'紅葉'),i<=3);
  advanceNursery(again.n,c,after+i*120000);
}
assert.equal(again.n.stock.length,CARE.shrimp);
for(const broken of ['{',JSON.stringify({...again.n,stock:again.n.stock.concat(again.n.stock)}),
  JSON.stringify({...n,eggs:{seconds:0,young:expected}}),JSON.stringify({...n,beds:[n.beds[0],n.beds[0]]})]){
  stored.set(CARE_KEY,broken);
  assert.equal(openNursery(store,start).save(),false);
  assert.equal(stored.get(CARE_KEY),broken);
}
const dark=freshNursery(start);
advanceNursery(dark,{...c,light:false},start+720000);
assert.equal(dark.beds[0].growth,.72);
console.log('飼育記録、親・抱卵、株分け、移植、収穫、上限、時計と競合 OK');
