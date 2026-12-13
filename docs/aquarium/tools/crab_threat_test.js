// Vite の aquarium.html?crabtrial&nosave。開始地点・リアル初期個体で checkReactions()。
// 個体の行動だけを進め、本編の敵・セーブ・乱数列には触れない。
import { Crayfish } from '/src/aquarium/AquaCrayfish.ts';

export function checkReactions() {
  const { world, crab, enemy } = window.__aqua;
  const sense = enemy.buildSense(false);
  const trials = [];
  for (const [size,power,distance,expected] of [
    [1.3,0,1.6,'lunge'], [1.3,1,1.6,'retreat'], [1.3,1,1.25,'flee'],
    [1,1,1.25,'threat'], [.52,1,1.25,'lunge'],
  ]) {
    const heading = crab.heading;
    const x = crab.x + Math.sin(heading)*distance, z = crab.z + Math.cos(heading)*distance;
    const foe = new Crayfish(world,[x,0,z]);
    Object.assign(foe,{ present:true, heading:heading+Math.PI, cooldown:0, hunger:.28, state:'chase' });
    const states = new Set();
    const input = {...sense,size,display:{ heading,size,power }};
    for(let frame=0;frame<52;frame++){
      foe.update(1/60,input);
      states.add(foe.state);
      if(foe.state===expected)break;
    }
    trials.push({size,power,distance,expected,states:[...states]});
  }
  const failed = trials.filter(t=>!t.states.includes(t.expected));
  if(failed.length)throw Error(JSON.stringify(failed));
  return trials;
}
