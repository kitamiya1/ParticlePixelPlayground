import type { DevParams } from '../../dev/DevParams';
import { Matrix4, Vector3 } from 'three';
import { clamp, smoothstep } from '../../core/math';
import type { CrabDimensions } from '../AquaCrabBody';
import { STUDY_SCALE, WORLD_PER_MM } from '../AquaCreatureSize';
import type { CreatureLab } from '../AquaCreatureLab';
import type { Limbs } from '../AquaLimbs';
import type { AquariumWorld } from '../AquariumWorld';
import type { CrabController } from '../CrabController';
import type { CrabRig } from '../CrabRig';
import type { CrabTravel } from '../crabModel';
import { loadSpecimen, specimens, slot } from './Specimen';
import { specimenShape } from './SpecimenRig';
import { Travel, travelProfiles } from './SpeciesMotion';
import { swimPose } from './Swimmer';
import { tubucaWave, type Wave } from './TubucaWave';
import { mountPlayControls } from './PlayControls';

import { CrabAbility, actions, type AbilityContext, type CrabSpecies } from '../CrabAbility';
import type { AquariumRenderer } from '../AquariumRenderer';
import { sandColumn } from './SandColumn';

export type PlayId = Exclude<CrabSpecies, 'sawagani'>;

// The main controller supplies displacement, floor contacts and both grips.
// Share the immutable scan, while each body owns its joints and action state.
export async function playable(params: URLSearchParams) {
  const id = params.get('play') as PlayId;
  if (!id || params.get('play')==='sawagani' || !Object.hasOwn(actions, id)) return null;
  return instantiate(id,await loadSpecimen(id,true),params);
}

export type PlayBody=ReturnType<typeof instantiate>;
export async function speciesFactory(id:PlayId) {
  const data=await loadSpecimen(id,true);
  return ()=>instantiate(id,data,new URLSearchParams());
}

function instantiate(id:PlayId,data:Awaited<ReturnType<typeof loadSpecimen>>,params:URLSearchParams) {
  const skill=new CrabAbility(id);
  const profile = travelProfiles[id], water = new Travel(profile);
  const blue = id === 'swimmer' && params.get('color') === 'blue';
  const variant = params.get('individual');
  const mm = STUDY_SCALE[id].mm * (variant === 'small' ? .8 : variant === 'large' ? 1.15 : 1);
  const scale = mm * WORLD_PER_MM / STUDY_SCALE[id].model;
  const motion = { phase: 0, control: 0, amount: 0, wave: undefined as Wave | undefined };
  let chains = data.chains, tri = data.tri, unit = scale;
  let depth = 0, yaw = 0, paddle = 1, poseTime = 0;
  let school:ReturnType<typeof sandColumn>|undefined;
  let refresh = (_width: number, _action: boolean, _sand: boolean, _note: string) => {};
  const point = new Vector3(), delta = new Matrix4(), tmp = new Matrix4();

  // 操作用。標本比較室と原本の歩行係数は変更しない。
  const tune = {
    walk: id==='soldier'?1.32:id==='sponge'?1.48:id==='box'?1.55:1,
    run: id==='soldier'?1.34:id==='sponge'?1.68:id==='box'?1.82:1,
    back: id==='soldier'?1.45:id==='sponge'?1.13:1,
    turn: id==='soldier'?3.3:id==='sponge'?2.2:id==='box'?1.35:profile.turn,
    jump: id==='soldier'?1.08:id==='sponge'||id==='box'?1.12:1,
    pitch: -3, swim: 1.85, ascent: 2.65, endurance: 5,
  };
  function register(dev:DevParams) {
    const cat='カニの移動', group=specimens[id][0], prefix='travel.'+id;
    const multiplier=(label:string)=>({cat,group,label,min:.5,max:3,step:.01,unit:'倍'});
    dev.bind(tune,prefix,{
      walk:multiplier('歩行倍率'), run:multiplier('走行倍率'), back:multiplier('後退補正'),
      turn:{cat,group,label:'旋回上限',min:.4,max:6,step:.05,unit:'rad/秒'},
      jump:{...multiplier('水中ジャンプ初速'),max:1.5},
    });
    if(id==='sponge') dev.bind(tune,prefix,{pitch:{cat,group,label:'背負いなしの前傾補正',min:-10,max:10,step:.5,unit:'°'}});
    if(profile.swim) dev.bind(tune,prefix,{
      swim:multiplier('遊泳倍率'), ascent:{cat,group,label:'浮上速度',min:.5,max:4,unit:'wu/秒'},
      endurance:{...multiplier('遊泳持続倍率'),max:10},
    });
  }

  const travel: CrabTravel = {
    forward: profile.preferred === 'forward', get turn(){return tune.turn;},
    get jump(){return tune.jump;},
    get restPitch(){return id==='sponge' ? tune.pitch*Math.PI/180 : 0;},
    get endurance(){return profile.swim ? tune.endurance : 1;},
    get ascent(){return tune.ascent*paddle;},
    lock: false, swim: !!profile.swim,
    speed(x, z, run, swimming) {
      const s = swimming && profile.swim ? profile.swim : profile;
      const angle = Math.atan2(Math.abs(x), Math.abs(z)) * 4 / Math.PI;
      const fore = z < 0 ? s.backward * (swimming ? 1 : tune.back) : s.forward;
      const speed = angle < 1 ? fore + (s.diagonal - fore) * angle
        : s.diagonal + (s.side - s.diagonal) * (angle - 1);
      // Preserve the room's directional ratios under the game's water drag,
      // stamina, growth and load modifiers. Limit stride frequency on tiny legs.
      if (swimming) return paddle * tune.swim * speed / s.side;
      const adjust=run?tune.run:tune.walk;
      // The controller's walk/run ratio is smaller than the room's. A
      // literal conversion would slow down the two forward walkers.
      // 比較室の速度はモデル原寸/秒。通常歩速の二重掛けを除き、水中を基準にする。
      if (id === 'soldier') {
        const rate = run ? profile.run / profile.forward : 1;
        return adjust * unit * speed * rate / ((run ? 4.4 : 2.3) * .72);
      }
      const gain = run ? Math.max(1, profile.run / (4 * Math.max(s.side, s.forward))) : 1 / .72;
      return adjust * speed * gain * Math.min(1, unit);
    },
    legPoint(side, row, bones, out) {
      const i = row + (side < 0 ? 0 : 4);
      out.copy(chains[i][2]).lerp(chains[i][3], .55).applyMatrix4(bones[slot(i) + 2]);
    },
  };

  function shape(size: number, d: CrabDimensions) {
    unit = size;
    // Rebuild from the immutable scan at growth boundaries. Move the joint
    // and its attached plate together. Never resize a cast shell in place.
    const shell = d.shellThickness ?? 1;
    const axis = new Vector3(), radial = new Vector3();
    const transform = (p: Vector3, i: number, j: number, vertex=true) => {
      if (i < 0) p.y *= shell;
      else {
        const chain = data.chains[i], root = chain[0];
        const thickness = i < 8 ? d.legThickness : i === 8 ? d.armThicknessR : d.armThicknessL;
        if (vertex && thickness && thickness!==1 && (i<8 || i<10 && j<2)) {
          axis.subVectors(chain[j+1],chain[j]).normalize();
          radial.subVectors(p,chain[j]);
          radial.addScaledVector(axis,-radial.dot(axis));
          p.addScaledVector(radial,thickness-1);
        }
        if (i === 8 || i === 9) {
          const length = (i === 8 ? d.armLengthR : d.armLengthL) ?? 1;
          const end = j < 2 ? p : data.chains[i][2];
          p.addScaledVector(point.subVectors(end, root), length - 1);
        }
        p.y += root.y * (shell - 1);
      }
      return p.multiplyScalar(size);
    };
    chains = data.chains.map((row,i) => row.map((v,j) => transform(v.clone(),i,j,false)));
    const skin = data.tri.skin!, pos = data.tri.pos.slice(), v = new Vector3();
    for (let k = 0; k < data.tri.vertexCount; k++) {
      const bone = skin.joints[4*k] - slot(0);
      transform(v.fromArray(pos, 3*k), Math.floor(bone/4), bone%4).toArray(pos, 3*k);
    }
    tri = { ...data.tri, pos, skin: { ...skin, specimen: blue ? 'blue' : 'original' } };
    const body = specimenShape(id, chains, d, motion, true, size);
    body.travel = travel;
    body.bodyHeight *= shell;
    body.radius *= 1 + .25 * (shell - 1);
    body.pressRadius = { L: .04 * body.claws!.L.pinchZ, R: .04 * body.claws!.R.pinchZ };
    return body;
  }

  function prepare(dt: number, c: CrabController, rig: CrabRig, parts: Limbs,
    world: AquariumWorld, busy: boolean, display: boolean, moving: boolean, ctx?:AbilityContext) {
    const working = busy || c.climbing || c.frameMode;
    paddle = .5 * (+parts.has('L3') + +parts.has('R3'));
    travel.swim = !!profile.swim && paddle > 0;
    if(school) skill.group=school(dt,c,skill.active,skill.depth);
    skill.update(dt,c,rig,parts,world,busy,moving,ctx);
    const special=skill.active;
    depth=skill.depth;
    const available = (id!=='fiddler' && id!=='giant') || parts.has('clawR');
    const use = !working && !depth && available && (special || display);
    poseTime = use ? poseTime+dt : 0;
    const time=skill.elapsed || poseTime;
    motion.phase = id==='giant'&&special ? skill.elapsed : motion.phase+dt;
    motion.control = working ? 1 : Math.max(0, motion.control - dt * 5);
    motion.wave = id === 'fiddler' && use && parts.has('clawR') ? tubucaWave(time) : undefined;
    if(motion.wave) skill.signal=motion.wave.arm;
    const target = use && id !== 'swimmer' ? 1 : 0;
    const rear=!!skill.cargo || id==='shore'&&special;
    motion.amount = working&&!rear ? 0 : motion.amount + ((rear?1:target) - motion.amount) * (1 - Math.exp(-8*dt));
    if (motion.wave) motion.amount = motion.wave.body;
    rig.displayTarget = motion.wave ? .67 * motion.wave.body : display && id !== 'box' && id !== 'mosaic' ? 1 : 0;
    // 大鋏を構える間は脚先を前へ寄せて踏ん張る（脚の向きのずらし。体高は変えない）。
    if (id === 'giant') rig.stanceOffset = .12 * motion.amount;
    if (id === 'mosaic') rig.stanceOffset = -.34 * motion.amount;
    if (id === 'soldier' && use) motion.phase = time;
    refresh(mm * unit / scale, special, skill.bury, skill.note);
    return special && id === 'swimmer' && !working && paddle > 0;
  }

  function finish(dt: number, c: CrabController, rig: CrabRig, busy: boolean) {
    const bones = rig.bones;
    if (profile.swim) {
      const old = water.vx, speed = profile.swim.side / (3.3*tune.swim);
      water.vx = c.localVX * speed;
      water.vz = c.localVZ * speed;
      const turn = c.heading - yaw;
      water.omega = clamp(Math.atan2(Math.sin(turn),Math.cos(turn))/Math.max(dt,.001),-tune.turn,tune.turn);
      yaw = c.heading;
      water.bank += ((water.vx-old) - water.bank) * (1-Math.exp(-dt*7));
      water.lateral += clamp(water.vx/profile.swim.side-water.lateral,-dt*2.35,dt*2.35);
      water.depth = clamp(water.depth + (c.state==='swim' ? 1 : -1)*dt/.45,0,1);
      water.phase += dt * 2*Math.PI*(.84+(profile.swim.hz-.84)*clamp(water.speed/profile.swim.side,0,1));
      // Controller buoyancy already produces lift. A manual grip takes priority.
      if (!busy && water.depth) swimPose(bones,chains,water,true);
    }
    if (depth && !busy) {
      const t = smoothstep(0,1,depth), effort = Math.sin(Math.PI*t);
      for (let i=0; i<10; i++) {
        const side = i>=8 ? (i===8?-1:1) : i<4?-1:1;
        const stroke = motion.phase*10 + (side<0?Math.PI:0) + (i%4)*.82;
        const p = point.copy(chains[i][0]).applyMatrix4(bones[25]);
        delta.makeTranslation(p.x,p.y,p.z)
          .multiply(tmp.makeRotationY((id==='soldier'?-.23:side*.31)*Math.sin(stroke)*effort))
          .multiply(tmp.makeRotationX((i>=8?.3:-.13)*Math.cos(stroke)*effort))
          .multiply(tmp.makeTranslation(-p.x,-p.y,-p.z));
        for (let j=0; j<4; j++) bones[slot(i)+j].premultiply(delta);
      }
      delta.makeRotationY(id==='soldier'?2*Math.PI*t:0)
        .multiply(tmp.makeRotationZ(.15*effort))
        .setPosition(0,-(id==='soldier'?.77:.23)*unit*t,0);
      for (const m of bones) m.premultiply(delta);
    }
    // Special poses may rotate the whole arm after ordinary grip IK.
    if (busy) return; // Never feed the grip's visual shake into the physics solver.
    for (const i of [8,9]) {
      point.copy(chains[i][4]).applyMatrix4(bones[slot(i)+2]).applyMatrix4(rig.root)
        .toArray(i===8?rig.pinch:rig.pinchL);
    }
  }

  function start(world: AquariumWorld, c: CrabController, lab: CreatureLab, resetCamera: () => void, view:AquariumRenderer) {
    // Find a real sand patch with sufficient clearance in the existing tank.
    const r = c.radius;
    let best = Infinity, startPoint: number[]|undefined;
    const near = r>.85 ? [0,0,1] : [-4,0,-3];
    const spots = lab.openSpots('water',near,120);
    for (const [x,,z] of [near,...spots]) {
      const y = world.contactSurfaceBelow(x, world.bounds.topY, z);
      if (!Number.isFinite(y) || Math.abs(world.sandSolid(x,y,z))>.08 ||
          world.contactSolid(x,y+r+.02,z)<r*.92 || y+2*r>world.bounds.waterY) continue;
      // The body sphere may fit while P2 or a walking direction is blocked.
      // Check a ring at body height as well as the floor under the feet.
      let uneven = 0, clearance = 2*r;
      for (let i=0; i<8; i++) {
        const dx=Math.cos(i*Math.PI/4), dz=Math.sin(i*Math.PI/4);
        const floor = world.contactSurfaceBelow(x+dx*1.65*r,world.bounds.topY,z+dz*1.65*r);
        uneven = Math.max(uneven,Math.abs(floor-y));
        clearance = Math.min(clearance,world.hardSolid(x+dx*r,y+r,z+dz*r));
      }
      const space = world.hardSolid(x,y+r,z)-r;
      const cost = .4*uneven + 2*Math.max(0,.5*r-clearance)
        + 5*Math.max(0,.48*r-space) + .16*Math.hypot(x-near[0],z-near[2]);
      if (cost<best) { best=cost; startPoint=[x,y,z]; }
    }
    if (startPoint) {
      c.teleport(startPoint[0],startPoint[2],startPoint[1]+.02);
    }
    c.heading=0;
    resetCamera();
    if(id==='soldier') school=sandColumn(world,view,c,chains,unit,tri,travel);
    refresh = mountPlayControls(id, actions, blue, mm, {
      special: skill.toggle, sand: skill.sand,
      lock: () => travel.lock = !travel.lock,
      lure:kind=>lab.lure(kind),
      resetCamera,
    });
  }

  return { id, skill, register, scale, mm, color: blue ? '青色版' : id==='mosaic' || id==='giant' ? 'クラシック' : '原本色', name: specimens[id][0], support: profile.support, shape,
    mesh: () => tri, prepare, finish, start };
}
