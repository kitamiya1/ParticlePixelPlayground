// node docs/aquarium/tools/home_time_test.js  (Node 24)
import assert from 'node:assert/strict';
import { DAY_SECONDS as day, houseClock, visitDue, refillBag, homeHint } from '../../../src/aquarium/AquaHomeTime.ts';

const halfMinute = day / 2880;
assert.match(houseClock(0).label, /春.*1日目（月） 05:30/);
assert.match(houseClock(day*7).label, /夏.*8日目（月）/);
assert.match(houseClock(day*28).label, /春.*29日目（月）/);
const noon = day * 390 / 1440, midnight = day * 1110 / 1440;
assert.ok(houseClock(noon).windowGain > houseClock(midnight).windowGain);
assert.deepEqual(new Set(Array.from({length:56},(_,i)=>houseClock(i*day).weather)),
  new Set(['晴れ','曇り','雨','雪']));
const visit = day * (6 + 330/1440);
assert.match(houseClock(visit).label, /日目（日） 11:00/);
assert.ok(!visitDue(0, visit-halfMinute));
assert.ok(visitDue(visit-halfMinute, visit));
assert.ok(!visitDue(visit, visit));
assert.ok(!visitDue(visit, visit+halfMinute));
assert.ok(visitDue(visit, visit+day*7));
const empty = {bodyHeld:false,sealHeld:false,left:0,phi:0,open:true};
for (const patch of [{bodyHeld:true},{sealHeld:true},{phi:1},{left:1}]) {
  const b = {...empty,...patch};
  assert.equal(refillBag(b, 8), false);
  assert.deepEqual(b,{...empty,...patch});
}
const bag = {...empty};
assert.ok(refillBag(bag,8));
assert.deepEqual(bag,{...empty,left:8});
const life = {distance:{},food:{},carried:0,dug:0,filled:0};
assert.match(homeHint(life,0),/歩いて/);
life.distance.walk=1;
assert.match(homeHint(life,0),/小石/);
Object.assign(life,{carried:1,dug:1,filled:1,food:{leaf:{amount:1}}});
assert.match(homeHint(life,3),/写真/);
console.log('home_time OK');
