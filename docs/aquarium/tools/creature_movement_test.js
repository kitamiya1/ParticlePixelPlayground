// aquarium.html?nosave&dev=1 のコンソールで実行。
// await (await import('/docs/aquarium/tools/creature_movement_test.js')).testCreatureMovement()
export async function testCreatureMovement(a = window.__aqua) {
  const { BottomFishLife, BOTTOM_BODY } = await import('/src/aquarium/AquaBottomFish.ts');
  const { TankPopulation } = await import('/src/aquarium/AquaPopulation.ts');
  const { FIELD_REG } = await import('/src/aquarium/AquaField.ts');
  const { boxSd } = await import('/src/aquarium/AquaGrab.ts');
  const check = (ok, label) => { if (!ok) throw new Error(label); };
  const dt = 1/60, floor = 1, threat = { x: 0, y: 1, z: 0, speed: 0 };
  let obstacles = [];
  const hard = (x,y,z) => obstacles.reduce((d,b) => Math.min(d,boxSd(b.half,x-b.x,y-b.y,z-b.z)),100);
  const solid = (x,y,z) => Math.min(y-floor,hard(x,y,z));
  const world = {
    groundAt: () => floor, surfaceBelow: () => floor, surfaceMaterial: () => 'sand',
    sandSolid: (x,y) => y-floor, hardSolid: hard, contactWithoutSubstrate: hard, contactSolid: solid,
    contactNormal(x,y,z) {
      const d=.01, n=[solid(x+d,y,z)-solid(x-d,y,z),solid(x,y+d,z)-solid(x,y-d,z),solid(x,y,z+d)-solid(x,y,z-d)];
      const len=Math.hypot(...n)||1;
      return n.map(v=>v/len);
    },
  };
  const entries = new Map(FIELD_REG);
  let life;
  const population = new TankPopulation({
    habitat: 'fresh', counts: { loach: 1, catfish: 1 },
    preySlots: { fish: [], shrimp: [] }, preyRespawn: a.population.preyRespawn,
    freshRespawn: a.population.fresh, planMax: a.population.fresh.planMax, distance: a.population.distance,
  });
  try { life = new BottomFishLife(world, () => 1, population); }
  finally {
    FIELD_REG.clear();
    for (const [id, entry] of entries) FIELD_REG.set(id,entry);
  }
  const result = {};
  const named = life.fish.filter((f,i,all) => all.findIndex(g => g.kind === f.kind) === i);
  for (const f of named) {
    life.fish.splice(0,life.fish.length,f);
    const kind = f.kind, r = BOTTOM_BODY[kind].height*f.size;
    const tick = () => life.update(dt,threat,false,[]);
    const valid = () => life.fits(f,f.x,f.y,f.z,f.heading,f.state==='burrow');
    const place = state => {
      obstacles = [];
      Object.assign(f,{heading:0,state});
      check(life.place(f,0,0),kind+' の初期配置');
      f.timer = 18;
    };
    place(kind==='loach' ? 'burrow' : 'rest');
    for (let i=0;i<60;i++) tick();
    check(f.x===0 && f.z===0 && !f.recovery.blockedFor,kind+' の潜砂・休息を停止扱いしない');
    if(kind==='loach') check(f.y<floor,'ドジョウが砂の中に入る');
    else check(f.y>floor+r,'ナマズは底の上で休む');
    f.timer=0;
    for (let i=0;i<150;i++) tick();
    check(f.state!=='burrow' && f.y>floor,kind+' が休息・潜砂から戻る');

    place('glide');
    f.tx=0; f.tz=5;
    obstacles=[{x:0,y:2.25,z:1.8,half:[.7,1.25,.07]}];
    let detoured=false, maxX=0;
    for (let i=0;i<840;i++) {
      tick();
      detoured ||= f.recovery.detourFor>0;
      maxX=Math.max(maxX,Math.abs(f.x));
      check(valid(),kind+' の頭・胴・尾が迂回時に収まる');
    }
    check(detoured && maxX>.65,kind+' が遮られた進路から迂回する');

    place('rest');
    const start=[f.x,f.y,f.z], b=BOTTOM_BODY[kind];
    const block={x:b.width*f.size+.2,y:f.y,z:0,half:[.18,.3,b.half*f.size*.75]};
    obstacles=[block];
    for(let i=0;i<30 && valid();i++) block.x-=.01;
    check(!valid(),kind+' に可動物を重ねる');
    const old = life.snapshot();
    life.restore(old);
    check(Math.hypot(f.x-start[0],f.y-start[1],f.z-start[2])<1e-6,kind+' の浅い重なりを保存位置から復帰');
    for(let i=0;i<120 && !valid();i++) {
      const pre=[f.x,f.y,f.z];
      tick();
      check(Math.hypot(f.x-pre[0],f.y-pre[1],f.z-pre[2])<=.026,kind+' の復帰が一刻みの上限内');
    }
    check(valid(),kind+' が可動物との重なりから復帰する');
    result[kind]={detour:detoured,lateralTravel:+maxX.toFixed(2),rest:true,restore:true};
  }

  // 実際の水槽の岩の縁。遠距離の刻みで頭が底床に近づき、姿勢を水平へ戻すと尾が岩に当たった。
  const real = a.bottomLife;
  const cat = real.spawn('catfish',-9,-7,1,'motion:rock-edge',0);
  check(cat,'実地回帰テスト用のナマズ');
  try {
    Object.assign(cat,{x:-6.220271,y:2.142,z:-5.264087,heading:2.507853,pitch:-.23608,
      state:'forage',timer:4,tx:-6.05,tz:-6.03});
    const start=[cat.x,cat.z];
    const far={x:32,y:4,z:26,speed:0};
    let distance=0;
    for (let i=0;i<720;i++) {
      real.update(dt,far,false,[]);
      distance=Math.max(distance,Math.hypot(cat.x-start[0],cat.z-start[1]));
    }
    check(distance>.75,'遠距離 LOD でナマズが岩の縁から抜ける');
    result.rockEdge=+distance.toFixed(2);
  } finally { real.remove(cat); }
  return result;
}
