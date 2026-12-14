// aquarium.html?trial=lab&nosave&dev=1 で await (await import('/docs/aquarium/tools/amphibian_contact_test.js')).testAmphibianContact()
export async function testAmphibianContact(a = window.__aqua) {
  const { AmphibiousContact, AmphibiousMotion } = await import('/src/aquarium/AmphibiousMotion.ts');
  const { CREATURE_SIZE } = await import('/src/aquarium/AquaCreatureSize.ts');
  const { FROG_CONTACT, FrogGrip } = await import('/src/aquarium/AquaFrog.ts');
  const { NEWT_CONTACT, NewtGrip } = await import('/src/aquarium/AquaNewt.ts');
  const { boxSd } = await import('/src/aquarium/AquaGrab.ts');
  const { TANK } = await import('/src/aquarium/aquaConst.ts');
  const check = (ok, label, details) => { if (!ok) throw new Error(`${label} ${JSON.stringify(details ?? {})}`); };
  const dt = 1 / 60, base = TANK.waterY + .7, runs = {};
  for (const [species, shape] of [['frog', FROG_CONTACT], ['newt', NEWT_CONTACT]]) {
    const size = CREATURE_SIZE[species], y = base + size * shape.clearance;
    let slope = 0, obstacles = [];
    const contactSolid = (x, y, z) => obstacles.reduce((d, b) => Math.min(d, boxSd(b.half, x - b.x, y - b.y, z - b.z)),
      (y - base - slope * z) / Math.hypot(1,slope));
    const world = {
      contactSolid,
      surfaceBelow: (x, y, z) => base + slope * z,
      contactNormal(x, y, z) {
        const d = .013;
        const n = [contactSolid(x+d,y,z)-contactSolid(x-d,y,z), contactSolid(x,y+d,z)-contactSolid(x,y-d,z),
          contactSolid(x,y,z+d)-contactSolid(x,y,z-d)];
        const l = Math.hypot(...n) || 1;
        return n.map(v => v/l);
      },
    };
    const motion = new AmphibiousMotion(world, shape);
    const animal = (patch = {}) => ({ x: 0, y, z: 0, heading: 0, pitch: 0, size,
      phase: 0, activity: 0, held: false, contact: new AmphibiousContact(), ...patch });
    const fits = f => motion.fits(f,f.x,f.y,f.z,f.heading,f.pitch);
    const advance = (f, n, tx, tz, speed, swimY) => {
      for (let i = 0; i < n; i++) {
        motion.move(f, dt, tx, tz, speed, swimY);
        check(fits(f), `${species} の移動姿勢がめり込む`, [i,f.x,f.y,f.z,f.pitch]);
      }
    };
    const head = species === 'frog' ? .2 : .30;
    obstacles = [{ x: .019 * size, y, z: head * size, half: [.021,.056,.026] }];
    check(!fits(animal()), `${species} の頭部が細い障害物を貫通`);
    const side = species === 'frog' ? .112 : .046;
    obstacles = [{ x: side * size, y, z: .02 * size, half: [.016,.041,.029] }];
    check(!fits(animal()), `${species} の側面が障害物を貫通`);
    if (species === 'newt') {
      const z = -.32, tail = animal({ phase: Math.PI / 2 - z / .33 * 4, activity: .95 });
      obstacles = [{ x: shape.bend(tail,z) * size, y, z: z*size, half: [.019,.036,.021] }];
      check(!fits(tail) && fits(animal()), '遊泳で曲がった尾の接触を判定');
    }
    obstacles = [];
    slope = .34;
    const onSlope = animal({ y: y + .02 * size });
    advance(onSlope, 55, 0, 1, .32);
    check(onSlope.z > .30 && onSlope.pitch > .19 && onSlope.contact.planted, `${species} の上り斜面`, onSlope);
    check(onSlope.contact.feet.every(v => Math.abs(v) < .05), `${species} の斜面での接地補正`, onSlope.contact.feet);
    slope = 0;
    const wall = { x: 0, y: base+.4, z: .8, half: [.47,.40,.09] };
    obstacles = [wall];
    const detour = animal({ z: -.42 });
    advance(detour, 400, 0, 2, .50);
    check(detour.z > 1.15, `${species} が岩の前から抜け出す`, detour);
    const shelf = { x: 0, y: base+.37, z: 0, half: [.62,.12,.62] };
    obstacles = [shelf];
    const drop = animal({ y: y+.49 });
    advance(drop, 8, 0, 0, 0);
    check(drop.contact.planted, `${species} が可動物に接地`, drop);
    shelf.x = 1.6;
    const start = drop.y;
    advance(drop, 6, 0, 0, 0);
    check(start - drop.y > .02 && drop.contact.fallSpeed < -.6 && !drop.contact.planted, `${species} が支持喪失で落下`, drop);
    advance(drop, 48, 0, 0, 0);
    check(Math.abs(drop.y-y) < .02 && drop.contact.planted, `${species} が下の足場に着地`, drop);
    const moving = animal();
    obstacles = [{ x: .20, y, z: 0, half: [.22,.18,.65] }];
    check(!fits(moving), `${species} の位置に可動物を重ねる`);
    for (let i = 0; i < 30 && !fits(moving); i++) {
      const start = [moving.x,moving.y,moving.z];
      motion.separate(moving,dt);
      check(Math.hypot(moving.x-start[0],moving.y-start[1],moving.z-start[2]) <= 1.8*dt+1e-6,
        `${species} の押し出しが一刻みの上限を越えた`);
    }
    check(fits(moving), `${species} が移動してきた物から押し出される`, moving);
    runs[species] = { scale: size, slopePitch: onSlope.pitch, detourZ: detour.z, fallDistance: start - drop.y };
  }
  const frozen = a.freeze, temporary = [];
  a.freeze = true;
  try {
    for (const [life, Grip] of [[a.frogs,FrogGrip],[a.newts,NewtGrip]]) {
      let f = life.animals.find(f => life.active(f));
      // 標準配置にこの種がいない場合は保存なしの検証場で標準倍率の実個体を使う。
      if(!f && a.world.stand.lab && a.save.saver.suspended){
        for(let x=-5;x<=7 && !f;x+=2) f=life.spawn(x,0,1,'lab-check',.1);
        if(f) temporary.push(()=>life.remove(f));
      }
      check(f, '標準倍率の個体がいる');
      const sample = { ...f, contact: new AmphibiousContact() }, grip = new Grip(life,sample);
      grip.onGrab();
      const p = grip.p, target = [p[0]+.12,p[1]+.13,p[2]];
      const reaction = grip.stepHeld(dt,p,target);
      check(reaction.force.every(Number.isFinite) && Math.hypot(...reaction.force) > .1, '把持時の反力', reaction);
      grip.onRelease();
      check(!sample.held && sample.state === 'flee', '解放後に逃走');
    }
  } finally { for(const remove of temporary) remove(); a.freeze = frozen; }
  return runs;
}
