import { clamp, mulberry32, smoothstep } from '../core/math';
import { AmphibianGrip } from './AmphibianGrip';
import { AmphibiousContact, AmphibiousMotion, nextBreathingPhase, type BodySphere } from './AmphibiousMotion';
import { CREATURE_SIZE } from './AquaCreatureSize';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import { freshRadius, type Critter, type FreshLife } from './AquaFresh';
import type { TankPopulation } from './AquaPopulation';
import type { Prop } from './AquaGrab';
import type { Threat } from './AquaLife';
import { SimClock, simTier } from './AquaScale';
import { stir } from './AquaStir';
import { TANK, type AquariumWorld } from './AquariumWorld';
import { FrogStroke, STROKE_TUNE } from './FrogStroke';
import { surfaceCoupling, type SurfaceEmitter, type SwimmerSurfaceEvent } from './SwimmerSurface';

export const FROG_BODY = { half: .215, width: .124, height: .086, clearance: .084 };
// frogModel の腰・胸・頬・眼・吻。遊泳中の手脚は別にアニメーションする。
const frogSpheres: readonly BodySphere[] = [
  [0,.008,0,.080], [0,-.004,-.116,.068], [0,.017,.137,.073], [0,.012,.197,.021],
  [-.060,.008,-.052,.062], [.060,.008,-.052,.062],
  [-.063,.017,.066,.059], [.063,.017,.066,.059],
  [-.074,.065,.119,.040], [.074,.065,.119,.040],
];
export const FROG_CONTACT = {
  clearance: FROG_BODY.clearance, spheres: frogSpheres,
  feet: [[.142,-.081,.156],[.19,-.081,-.046]],
} as const;
export const FROG_TUNE = { jump: 1, swimSpeed: .66, rest: 5, airTime: 24, voice: .7, struggle: 1 };
export const FROG_STATES = { rest: '休息', hop: '跳躍', swim: '遊泳', shore: '上陸', rise: '呼吸へ浮上',
  breathe: '水面で呼吸', dive: '潜水', flee: '水中へ逃走', hunt: '探餌', bite: '捕食', call: '鳴く' };
type Mode = keyof typeof FROG_STATES;
export interface FrogSave {
  id: string; x: number; y: number; z: number; heading: number; pitch: number; phase: number;
  state: Mode; timer: number; air: number; tx: number; tz: number; satiated: number; vy: number; forward: number;
}
export interface Frog extends FrogSave {
  contact: AmphibiousContact;
  stroke: FrogStroke;
  /** Desired pose for the interpolated renderer: relaxed limbs, hind extension, front reach, trailing arms. */
  relax: number; extend: number; reach: number; trail: number; afloat: number; alignTime: number; plunge: number; lift: number; cruiseY?: number;
  size: number; marking: number; male: boolean; debug: boolean; held: boolean; clock: SimClock; activity: number;
  foodRetry: number;
}
const starts = ['rest','hop','swim','shore','rise','call','hunt'] as const;
const tau = 2*Math.PI, gravity = 8;
const airborne = (f: Frog) => f.forward !== 0 || f.vy !== 0;

export class FrogLife {
  readonly animals: Frog[] = [];
  readonly motion: AmphibiousMotion;
  private rng = mulberry32(4913);
  private frame = 0;
  private saveTime = 0;
  constructor(readonly world: AquariumWorld, readonly surface: SurfaceEmitter,
    readonly voice: (f: Frog) => void, private readonly population: TankPopulation) {
    this.motion = new AmphibiousMotion(world,FROG_CONTACT);
    const homes = [
      {fid:'frog:adult1', x:2, z:2.3, heading:-1.4, male:true, size:1, start:0},
      {fid:'frog:adult2', x:4.4, z:-.5, heading:1.1, male:false, size:1.13, start:0},
    ].slice(0, population.count('frog'));
    applyLayoutTo(homes,h=>h.fid,(h,id)=>{
      const y=this.motion.top(h.x,h.z), size=h.size*CREATURE_SIZE.frog, half=FROG_BODY.half*size;
      return registerField({id,parent:'tank:home',localToParent:true,kind:'frog',cat:'生き物',label:'トウキョウダルマガエルの出現地点',adapter:'static',
        box:{min:[h.x-half,y,h.z-half],max:[h.x+half,y+.20*size,h.z+half]},
        ops:{move:[true,false,true],rot:[false,true,false],dup:true,del:true},
        attrs:[{key:'size',kind:'num',label:'成体の大きさ',def:h.size,min:.5,max:2,step:.05},
          {key:'male',kind:'bool',label:'雄（鳴嚢あり）',def:h.male},
          {key:'start',kind:'enum',label:'初期行動',def:0,options:starts.map((s,i)=>[i,FROG_STATES[s]])}]});
    },(h,xf,id)=>({...h,x:h.x+xf.t[0],z:h.z+xf.t[2],heading:h.heading+xf.r[1]*Math.PI/180,
      size:clamp(attrOf(id,'size',h.size),.5,2),male:attrOf(id,'male',h.male),start:attrOf(id,'start',0)}));
    for(const h of homes) this.spawn(h.x,h.z,h.size,h.fid,h.heading,starts[h.start],false,h.male);
  }
  active(f: Frog) { return f.debug || this.population.allows('frog'); }
  place(f: Frog,x: number,z: number) {
    if(f.held) return false;
    const y=this.motion.placement(f,x,z);
    if(y===undefined) return false;
    Object.assign(f,{x,y,z,tx:x,tz:z,pitch:0,vy:0,forward:0,contact:new AmphibiousContact(),stroke:new FrogStroke(),
      relax:0,extend:0,reach:0,trail:0,afloat:0,alignTime:0,plunge:0,lift:0,cruiseY:undefined,foodRetry:0});
    return true;
  }
  spawn(x:number,z:number,size:number,id:string,heading:number,state:Mode='rest',debug=true,male=true) {
    let hash=2166136261;
    for(const c of id) hash=Math.imul(hash^c.charCodeAt(0),16777619);
    const f:Frog={id,x,y:0,z,get size() { return size * CREATURE_SIZE.frog; },heading,state,male,debug,contact:new AmphibiousContact(),stroke:new FrogStroke(),relax:0,extend:0,reach:0,trail:0,afloat:0,alignTime:0,plunge:0,lift:0,cruiseY:undefined,clock:new SimClock(),held:false,phase:0,pitch:0,activity:0,
      marking:mulberry32(hash)(),timer:1+this.rng()*3,air:FROG_TUNE.airTime*.65,satiated:0,tx:x,tz:z,vy:0,forward:0,foodRetry:0};
    if(!(debug ? this.place(f,x,z) : this.motion.recover(f,(px,pz)=>this.place(f,px,pz)))) return null;
    if(state==='call') { f.state='rest'; if(male && f.y>=TANK.waterY-.04) this.call(f); }
    else if(state!=='rest') this.target(f,state);
    this.animals.push(f); return f;
  }
  remove(f:Frog) { const i=this.animals.indexOf(f); if(i>=0) this.animals.splice(i,1); }
  snapshot(): FrogSave[] {
    return this.animals.filter(f=>!f.debug).map(({id,x,y,z,heading,pitch,phase,state,timer,air,tx,tz,satiated,vy,forward})=>
      ({id,x,y,z,heading,pitch,phase,state,timer,air,tx,tz,satiated,vy,forward}));
  }
  restore(rows:FrogSave[]) {
    const byId=new Map(rows.map(s=>[s.id,s]));
    for(const f of this.animals) {
      const s=byId.get(f.id);
      if(s && this.motion.canRestore(f,s)) {
        Object.assign(f,s,{activity:0,contact:new AmphibiousContact(),cruiseY:undefined,stroke:new FrogStroke(),plunge:0,lift:0,alignTime:0,foodRetry:0});
        if(!this.motion.fits(f,f.x,f.y,f.z,f.heading,f.pitch)) { f.vy=f.forward=0; }
      }
      else this.motion.recover(f,(x,z)=>this.place(f,x,z));
      if(f.state==='call' && !f.male) this.rest(f);
    }
  }
  resize() {
    for(const f of this.animals) {
      if(!this.motion.fits(f,f.x,f.y,f.z,f.heading,f.pitch)) this.motion.recover(f,(x,z)=>this.place(f,x,z));
    }
  }
  private rest(f:Frog) { f.state='rest'; f.timer=FROG_TUNE.rest*(.55+this.rng()); f.activity=0; f.alignTime=0; }
  private call(f:Frog) { f.state='call'; f.phase=0; f.timer=.39; }

  // Evaluate reachable shores, water and perches. Height is relative to the real water
  // column at each candidate, so a high ledge or the room floor is an unattractive landing.
  private target(f:Frog,mode:Mode,threat?:Threat,avoid?:number) {
    let best=-Infinity;
    const start=this.rng()*tau, scale=Math.sqrt(f.size)*FROG_TUNE.jump;
    f.tx=f.x; f.tz=f.z;
    for(let i=0;i<12;i++) {
      const a=start+i*tau/12, d=(.7+this.rng()*.55)*scale;
      const x=f.x+Math.sin(a)*d, z=f.z+Math.cos(a)*d, floor=this.motion.top(x,z);
      if(this.world.waterLevelAt(x,TANK.waterY,z)!==TANK.waterY) continue;
      const route=mode==='rise'?'rise':mode==='flee'||mode==='dive'||mode==='swim'?'enter':'shore';
      const landing=Math.max(TANK.waterY,floor);
      if(f.y>=TANK.waterY-.12 && landing-f.y > .47*scale*scale) continue;
      const score=this.motion.routeScore(route,floor,f.y)+this.rng()*.20-
        (avoid===undefined ? 0 : Math.max(0,Math.cos(a-avoid))*2)+
        (threat?.speed ? .17*Math.hypot(x-threat.x,z-threat.z) : 0);
      if(score>best) {best=score; f.tx=x; f.tz=z;}
    }
  }
  escape(f:Frog,threat?:Threat) { f.state='flee'; f.timer=2.5; this.target(f,'flee',threat); }

  private watch(f:Frog,t:number,intent:boolean,vertical=false) {
    if(!f.contact.recovery.watch(f,t,intent,.055*f.size,vertical)) return;
    const aim=Math.atan2(f.tx-f.x,f.tz-f.z);
    if(f.state==='hunt') { f.foodRetry=4; f.state=f.y<TANK.waterY-.04?'swim':'hop'; }
    f.alignTime=0;
    this.target(f,f.state,undefined,aim);
    f.timer=Math.max(f.timer,2);
  }

  private launch(f:Frog,dt:number) {
    const dx=f.tx-f.x,dz=f.tz-f.z,d=Math.hypot(dx,dz);
    if(d<.045) return false;
    const heading=Math.atan2(dx,dz);
    const turn = Math.atan2(Math.sin(heading-f.heading),Math.cos(heading-f.heading));
    const next=f.heading+clamp(turn,-dt*9,dt*9);
    if(!this.motion.fits(f,f.x,f.y,f.z,next,f.pitch)) return false;
    f.heading=next;
    f.alignTime += dt;
    f.reach = f.state==='shore' ? .9 : -.45; // Reach for shore, or gather the forefeet before take-off.
    if(Math.abs(turn)>.24 || f.alignTime<.11) return true;
    if(!this.motion.fits(f,f.x,f.y,f.z,heading,f.pitch)) return false;
    const scale=Math.sqrt(f.size)*FROG_TUNE.jump;
    const dest=Math.max(this.motion.top(f.tx,f.tz)+FROG_BODY.clearance*f.size,TANK.waterY-.045);
    const vy=2.65*scale, disc=vy*vy-2*gravity*(dest-f.y);
    if(disc<=0) { f.alignTime=0; return false; }
    const duration=(vy+Math.sqrt(disc))/gravity, speed=Math.min(d/duration,2.75*scale);
    // 踏み切る刻みにだけ放物線を調べる。旋回中は現在の姿勢だけを検証する。
    for(const fraction of [.18,.42,.66,.85]) {
      const t=duration*fraction, reach=speed*t+.09*f.size;
      const x=f.x+dx/d*reach,z=f.z+dz/d*reach,y=f.y+vy*t-gravity*t*t*.5;
      if(!this.motion.fits(f,x,y,z,heading,0)) { f.alignTime=0; return false; }
    }
    f.alignTime=0; f.heading=heading; f.vy=vy; f.forward=speed; f.activity=1; f.phase=0;
    f.contact.planted=false; f.contact.fallSpeed=0;
    return true;
  }
  private flight(f:Frog,dt:number) {
    f.relax=0; f.afloat=0; f.trail=0;
    f.extend=.94; f.reach=.28+.72*(1-smoothstep(-1.7,1.2,f.vy));
    const steps=Math.ceil(dt/(1/90)), t=dt/steps;
    for(let i=0;i<steps && airborne(f);i++) {
      const y=f.y+f.vy*t-gravity*t*t*.5; f.vy-=gravity*t;
      const sx=Math.sin(f.heading),sz=Math.cos(f.heading);
      const x=f.x+sx*f.forward*t,z=f.z+sz*f.forward*t;
      const pitch=clamp(f.vy*.12,-.5,.46);
      const previousY=f.y;
      if(this.motion.fits(f,x,y,z,f.heading,pitch)) { f.x=x; f.y=y; f.z=z; f.pitch=pitch; }
      else {
        f.forward=0;
        if(this.motion.fits(f,f.x,y,f.z,f.heading,pitch)) { f.y=y; f.pitch=pitch; }
        else if(this.motion.fits(f,f.x,y,f.z,f.heading,f.pitch)) f.y=y;
        else if(f.vy<0) { f.vy=0; this.motion.separate(f,dt); this.rest(f); break; }
        else f.vy=-.01;
      }
      if(f.vy<0 && previousY>=TANK.waterY-.035 && f.y<TANK.waterY-.035 &&
          this.world.waterLevelAt(f.x,y,f.z)===TANK.waterY) {
        const impact = Math.hypot(f.vy,f.forward*.45);
        this.surface({kind:'entry',x:f.x,z:f.z,level:TANK.waterY,heading:f.heading,size:f.size,
          power:clamp(impact*.22,.12,1.4), waveGain:STROKE_TUNE.ripples});
        f.cruiseY=TANK.waterY-.24*f.size; f.stroke.speed=f.forward*.72; f.plunge=Math.min(1.6,-f.vy*.48); f.stroke.extension=f.extend;
        f.vy=f.forward=0;
        f.state=f.state==='flee'?'flee':'swim'; f.timer=1.8; this.target(f,'swim'); break;
      }
      f.phase+=t*6;
    }
  }

  private disturb(f:Frog,kind:SwimmerSurfaceEvent['kind'],strength:number) {
    const offset=(kind==='kick'?.28:.17)*f.size;
    const power=strength*STROKE_TUNE.ripples*surfaceCoupling(TANK.waterY,f.y-.06*f.size,f.size);
    if(power<.025) return;
    this.surface({kind,level:TANK.waterY,x:f.x-Math.sin(f.heading)*offset,z:f.z-Math.cos(f.heading)*offset,
      heading:f.heading,size:f.size,power});
  }

  update(dt:number, threat:Threat, fresh:FreshLife, pellets:readonly Prop[], eat:(p:Prop)=>void) {
    this.frame++;
    for(const [i,f] of this.animals.entries()) {
      if(!this.active(f)||f.held) continue;
      const distance=Math.hypot(threat.x-f.x,threat.y-f.y,threat.z-f.z);
      const t=f.clock.step(dt,simTier(distance),i,this.frame);
      if(!t) continue;
      f.timer-=t; f.satiated=Math.max(0,f.satiated-t);
      f.foodRetry=Math.max(0,f.foodRetry-t);
      if(airborne(f)) { this.flight(f,t); this.watch(f,t,false); continue; }
      const r=FROG_BODY.clearance*f.size, wet=f.y<TANK.waterY-.04;
      const {floor,supported}=this.motion.ground(f);
      const floatY=TANK.waterY-.052*f.size;
      const atSurface=f.y>=floatY-.012*f.size;
      const breathingY=f.y-floatY+TANK.waterY-.029;
      f.air=atSurface?FROG_TUNE.airTime:f.air-t;
      if((threat.speed??0)>.24 && distance<1.1*f.size && f.state!=='flee') this.escape(f,threat);
      else {
        const floating = !supported && atSurface && f.y<TANK.waterY+.04;
        const breath = f.state==='rest' && floating ? 'breathe' : nextBreathingPhase(f.state,breathingY,f.air,f.timer);
        if(breath==='rise' && f.state!=='rise') { f.state='rise'; this.target(f,'rise'); f.timer=3; }
        else if(breath==='breathe') { f.state='breathe'; f.timer=FROG_TUNE.rest*(.64+.32*this.rng()); f.air=FROG_TUNE.airTime; }
        else if(breath==='dive' && f.male && this.rng()<.4) this.call(f);
        else if(breath==='dive' || (f.state==='call' && f.timer<=0 && floating)) {
          f.state=this.rng()<.52?'shore':'dive'; f.timer=2.8; this.target(f,f.state);
        }
        else if(f.timer<=0) {
          if(f.state==='rise') { this.target(f,'rise'); f.timer=2; }
          else if(f.state==='rest' || (wet && !supported && (f.state==='dive' || f.state==='swim'))) {
            if(f.male && Math.abs(f.y-TANK.waterY)<.38 && !wet && this.rng()<.42) this.call(f);
            else {
              f.state=wet || !supported ? (this.rng()<.55?'shore':'swim') : 'hop'; f.timer=2.7;
              this.target(f, f.state==='hop' && this.rng()<.58 ? 'dive' : f.state);
            }
          } else this.rest(f);
        }
      }
      let meal: Prop|Critter|undefined, mealY=f.y;
      if(!f.satiated && !f.foodRetry && ['rest','swim','hunt','hop'].includes(f.state)) {
        let best=.96*f.size;
        const consider=(p:Prop|Critter,x:number,y:number,z:number)=>{
          const d=Math.hypot(f.x-x,f.y-y,f.z-z);
          if(d<best && this.world.solid((x+f.x)/2,(y+f.y)/2,(z+f.z)/2)>.005) {
            best=d; meal=p; f.tx=x; f.tz=z; mealY=y;
          }
        };
        for(const p of pellets) if(!p.held) consider(p,...p.p);
        for(const c of fresh.mayflies) if(fresh.active(c)&&!c.eat&&!fresh.caught.has(c)&&c.state!=='hidden'&&
          freshRadius(c)<=FROG_BODY.width*f.size*.7) consider(c,c.x,c.y,c.z);
        if(meal) {
          f.state='hunt'; f.timer=.8;
          const dx=f.tx-f.x,dz=f.tz-f.z,aim=Math.atan2(dx,dz)-f.heading;
          const heading=f.heading+clamp(Math.atan2(Math.sin(aim),Math.cos(aim)),-8*t,8*t);
          if(this.motion.fits(f,f.x,f.y,f.z,heading,f.pitch)) f.heading=heading;
          const reach=.20*f.size, mx=f.x+Math.sin(f.heading)*reach,mz=f.z+Math.cos(f.heading)*reach;
          if(Math.hypot(mx-f.tx,f.y+.018*f.size-mealY,mz-f.tz)<.115*f.size) {
            if('p' in meal) eat(meal); else fresh.eaten(meal);
            f.state='bite'; f.timer=.16; f.phase=Math.PI; f.satiated=18;
          }
        }
      }
      const state=f.state;
      const swim=wet || (!supported && f.y<=TANK.waterY+.045);
      const openWater=swim && !supported;
      const shallow=1-smoothstep(.04*f.size,.24*f.size,Math.abs(f.y-TANK.waterY));
      f.afloat=openWater?shallow:0;
      f.relax=openWater?1:swim?.42:0;
      f.reach=state==='shore' && swim ? (1-smoothstep(.04,.28,f.y-floor-r)) : 0;
      f.trail=openWater && !['rest','call','breathe'].includes(state) ? 1 : 0;
      f.extend=f.relax*.35;

      if(state==='bite' || state==='call') {
        if(state==='call' && f.phase===0) this.voice(f);
        f.stroke.step(t,false,false,f.marking,FROG_TUNE.swimSpeed);
        this.motion.move(f,t,f.x,f.z,0,openWater && state==='call' ? floatY : undefined);
        f.phase+=t*(state==='call'?tau/.39:Math.PI/.16);
        f.activity=state==='call'?-2:-3;
        this.watch(f,t,false);
        continue;
      }
      // 胴の脇が岩の縁に当たって止まった場合は、踏み切れる場所まで手脚で移る。
      const braced=!swim && !supported && !this.motion.fits(f,f.x,f.y-.035*f.size,f.z,f.heading,f.pitch);
      const wading=(state==='shore' && supported && f.y>TANK.waterY-.18*f.size) ||
        (braced && state!=='rest' && state!=='breathe');
      if((state==='hop'||state==='hunt'||state==='flee') && supported && f.y>TANK.waterY-.11) {
        if(f.contact.recovery.detourFor>0 || !this.launch(f,t)) {
          f.activity=-1; f.phase+=t*3.4;
          this.motion.move(f,t,f.tx,f.tz,state==='flee'?.65:.34);
        } else if(!airborne(f)) this.motion.move(f,t,f.x,f.z,0);
        this.watch(f,t,true);
        continue;
      }
      const moving=swim && !wading && !['rest','breathe'].includes(state);
      const surface=state==='rise'||state==='breathe';
      let depth=swim?Math.min(TANK.waterY-.13,floor+r+.29):undefined;
      if(state==='swim') {
        f.cruiseY ??= f.y>TANK.waterY-.16*f.size ? floatY : Math.min(f.y,TANK.waterY-.13*f.size);
        depth=Math.max(floor+r,f.cruiseY);
      } else f.cruiseY=undefined;
      if(surface || state==='shore') depth=floatY;
      else if(meal) depth=mealY;
      else if(state==='rest' && swim) depth=supported?floor+r:floatY;
      // Restore floating depth with a damped buoyant response; the common solver still owns all contacts.
      if(openWater && depth===floatY && Math.abs(f.y-floatY)<.28*f.size) {
        f.lift+=(32*(floatY-f.y)-9*f.lift)*t;
        depth=f.y+f.lift*t;
      } else f.lift=0;
      if(f.plunge>.025) {
        if(depth!==undefined) depth=Math.min(depth,f.y-f.plunge*t);
        f.plunge*=Math.exp(-4.5*t);
      }
      f.phase=(f.phase+t*2.4)%tau;
      f.activity=moving?.88:0;
      f.stroke.step(t,moving,state==='flee',f.marking,FROG_TUNE.swimSpeed);
      f.extend+=f.stroke.extension*(1-f.extend);
      const pull=.5+.5*Math.sin(f.phase*2);
      if(wading) {
        f.reach=.35+.65*pull;
        f.relax=.32; f.trail=0; f.extend=.12+.38*(1-pull);
        depth=undefined;
      }
      const ox=f.x, oz=f.z;
      const previousDistance=Math.hypot(f.tx-f.x,f.tz-f.z);
      const floatPitch=openWater && shallow>.05 ? .16*STROKE_TUNE.floatPose*shallow : undefined;
      this.motion.move(f,t,f.tx,f.tz,wading ? .22+.32*(1-pull) : swim?f.stroke.speed:0,depth,floatPitch);
      if(wading) f.activity=-1;
      const travel=Math.hypot(f.x-ox,f.z-oz);
      if(moving && f.stroke.impulse>0) {
        this.disturb(f,'kick',f.stroke.impulse);
        if(supported && state==='flee') stir('creatureKick',f.x,floor,f.z,.48);
      }
      f.stroke.wakeDistance+=travel;
      if(swim && f.stroke.wakeDistance>.24*f.size) {
        this.disturb(f,'wake',Math.min(1.3,travel/t)*.83);
        f.stroke.wakeDistance=0;
      }
      if(moving && previousDistance>=.12 && Math.hypot(f.tx-f.x,f.tz-f.z)<.12 && state!=='hunt' && state!=='rise') this.target(f,state,threat);
      if((wading && supported && state==='shore' && floor>TANK.waterY+.035*f.size) ||
          (state==='swim' && supported && !wet)) this.rest(f);
      this.watch(f,t,f.state!=='rest' && f.state!=='breathe',state==='rise' || state==='dive');
    }
    this.saveTime+=dt;
    if(this.saveTime<8) return false;
    this.saveTime=0; return this.animals.some(f=>!f.debug && this.active(f));
  }
}

export class FrogGrip extends AmphibianGrip<Frog> {
  constructor(life:FrogLife,f:Frog) {
    super(life,f,'トウキョウダルマガエル',FROG_BODY.width,()=>FROG_TUNE.struggle,animal=>{
      animal.forward=0; animal.vy=0; life.escape(animal);
      if(animal.y>TANK.waterY && animal.y>life.motion.top(animal.x,animal.z)+.18*animal.size) animal.vy=-.01;
    });
  }
}
