import { AIR_TUNE, type AirSystem } from './AquaAir';
import type { GrabSystem, PropSystem, V3 } from './AquaGrab';
import type { TankFixtures } from './AquaTankFixtures';
import type { AquariumRenderer } from './AquariumRenderer';
import type { AquariumWorld } from './AquariumWorld';
import type { BufferAttribute } from 'three';
import type { SoftTop } from './AquaIndent';
import { FlexBody, FlexContacts, FlexPairs, SurfaceGrip, boxGap } from './AquaFlex';
import { fabricOf, materialAttrs, registerFlex } from './AquaFlexField';
import type { Pusher } from './AquaPlants';
import { ReturnHose } from './AquaHose';
import { wiring } from './AquaFlexRoutes';
import { FlexView } from './AquaFlexView';
import { attrOf, registerField, unregisterField } from './AquaField';

export class FlexSystem {
  readonly bodies=new Map<string,FlexBody>();
  sheetSurface(id:string){
    const body=this.bodies.get(id);
    return body&&this.views.get(body)?.sheetSurface();
  }
  readonly stats={physics:0,draw:0,nodes:0,sleeping:0,steps:0};
  puff=false;
  private readonly hoses=new Map<FlexBody,ReturnHose>();
  private readonly views=new Map<FlexBody,FlexView>();
  private readonly contacts=new FlexContacts();
  private readonly pairs=new FlexPairs();
  private frame=0;
  private readonly pads:FlexBody[]=[];
  private solving?:FlexBody;
  private readonly tops:SoftTop[]=[];
  private standTops=0;
  private readonly supportGrid=new Map<number,SoftTop[]>();
  private supportKey(x:number,z:number){return Math.floor(x/4)*4096+Math.floor(z/4);}
  private support(x:number,y:number,z:number,r:number,f:number){
    const cell=this.supportGrid.get(this.supportKey(x,z));
    if(cell) for(const t of cell) t.load(x,y,z,r,f);
  }
  changing=false;
  enabled=true;
  setEnabled(on:boolean) {
    if(!on) for(const b of this.bodies.values()) if(b.held) return false;
    this.enabled=on;
    for(const b of this.bodies.values()) b.enabled=on;
    if(!on) {
      for(const hose of this.hoses.values())hose.clear(this.world);
      this.changing=false;
      this.stats.physics=0;
    }
    return true;
  }
  private tubeRev=-1;
  private geometryRev=-1;
  private tail=-1;
  constructor(readonly world:AquariumWorld,private props:PropSystem,private air:AirSystem,private fixtures:TankFixtures,
    private renderer:AquariumRenderer,private right:GrabSystem,private left:GrabSystem,private plugs:readonly import('./AquaPlugs').Plug[]=[]){
    for(const p of world.stand.opaque) if(p.top) this.tops.push(p.top);
    this.standTops=this.tops.length;
    for(const s of world.stand.apartment.shapes) for(const p of s.pieces) if(p.top) this.tops.push(p.top);
    for(const top of this.tops){
      const {min,max}=top.box;
      for(let x=Math.floor(min[0]/4);x<=Math.floor(max[0]/4);x++)
        for(let z=Math.floor(min[2]/4);z<=Math.floor(max[2]/4);z++){
          const key=this.supportKey(4*x,4*z);
          const cell=this.supportGrid.get(key);
          if(cell) cell.push(top); else this.supportGrid.set(key,[top]);
        }
    }
    if(this.tops.length){
      right.creatures.push(new SurfaceGrip(this.tops)); left.creatures.push(new SurfaceGrip(this.tops));
    }
    registerFlex(b=>this.add(b));
    this.syncWiring();
  }
  // 検証場にある小石を選択中の線の端だけに結ぶ。
  toggleWeight(b:FlexBody){
    if(!this.world.stand.lab || !b.id.startsWith('lab:') || b.rows!==1) return false;
    const stone=this.props.props.find(p=>p.id==='lab-light');
    if(!stone || stone.held || b.held || !this.enabled) return false;
    const i=b.pos.length-1;
    if(b.pins.length) {
      b.pins.pop();
      b.fixed[i]=false;
    } else {
      for(const other of this.bodies.values()) if(other.pins.some(pin=>pin.body===stone)) return false;
      const at:V3=[...b.pos[i]];
      this.props.place(stone,at,stone.homeQ);
      b.pins.push({i,at,load:[0,0,0],body:stone,update:v=>{v[0]=stone.p[0];v[1]=stone.p[1];v[2]=stone.p[2];}});
      b.fixed[i]=true;
    }
    b.wake();
    return true;
  }
  private connect(b:FlexBody){
    if(b.rows!==1) return;
    for(const key of ['from','to']){
      const id=attrOf<string>(b.id,key,'');
      if(!id)continue;
      const pin=b.pins.find(p=>p.i===(key==='from'?0:b.pos.length-1));
      if(!pin) continue;
      if(id.includes('#')){
        if(id==='pipe:ret#outlet'&&b.id.startsWith('flex:hose~')&&!this.world.stand.lab){
          const stand=this.world.stand;
          pin.update=v=>{
            const port=stand.fittings.ports.find(p=>p.id===b.id);
            if(port)for(let i=0;i<3;i++)v[i]=port.at[i];
          };
          this.hoses.set(b,new ReturnHose(b,key==='to'));
        }
        const [fid,anchor]=id.split('#');
        const joint=anchor==='grip'&&this.world.stand.props.find(q=>q.fid===fid)?.joint;
        if(joint){
          pin.update=v=>{for(let i=0;i<3;i++)v[i]=joint.center[i]};
          pin.pull=joint.pull;
        }
        if(!joint&&anchor==='grip'){
          const body=this.props.fieldBodies.get(fid);
          if(body){
            pin.body=body;
            const local=this.props.toLocal(body,pin.at);
            pin.update=v=>this.props.toWorld(body,local,v);
          }
        }
        continue;
      }
      const body=id==='equip:airStone'?this.air.stone:this.props.fieldBodies.get(id) ?? this.props.props.find(p=>p.id===id);
      if(!body || !this.props.props.includes(body)) continue;
      pin.body=body;
      // 剛体の局所位置を記憶するので回転にも追従する。
      const local=this.props.toLocal(body,pin.at);
      pin.update=v=>this.props.toWorld(body,local,v);
    }
  }
  add(b:FlexBody) {
    if(b.id.startsWith('flex:')) this.connect(b);
    if(b.bulb)this.hoses.set(b,new ReturnHose(b,true));
    b.enabled=this.enabled;
    this.bodies.set(b.id,b);
    if(b.layers===2){
      this.pads.push(b);
      if(this.pads.length===1) this.world.flexContact=(x,y,z,d)=>{
        if(this.solving?.layers===2) return d;
        for(const pad of this.pads){
          // 真下の支持面探索は距離の分だけ進む。離れた点でも外接箱までの下限を
          // 返さないと、最初の一歩でパッドを飛び越えて床を選んでしまう。
          if(!pad.held || this.solving){
            const gap=boxGap(pad.box,x,y,z);
            if(gap>.18) d=Math.min(d,gap);
            else if(d>-.1) d=Math.min(d,pad.supportDistance(x,y,z));
          }
        }
        return d;
      };
    }
    this.right.creatures.push(b.grips[0]); this.left.creatures.push(b.grips[1]);
    for(const hand of this.right.partners) hand.creatures.push(...b.grips);
    this.views.set(b,new FlexView(this.renderer.airHost(),b));
    this.stats.nodes+=b.pos.length;
    return b;
  }
  remove(b:FlexBody){
    if(b.held) return;
    if(b.id.startsWith('lab:')) for(const pin of b.pins) if(pin.body && !pin.body.held) this.props.reset(pin.body);
    this.views.get(b)?.dispose(); this.views.delete(b);
    this.hoses.get(b)?.clear(this.world);
    this.hoses.delete(b);
    this.bodies.delete(b.id);
    for(const other of this.bodies.values()) other.lostSupport(this.bodies);
    if(b.layers===2){
      this.pads.splice(this.pads.indexOf(b),1);
      if(!this.pads.length) this.world.flexContact=undefined;
    }
    this.right.creatures.splice(this.right.creatures.indexOf(b.grips[0]),1);
    this.left.creatures.splice(this.left.creatures.indexOf(b.grips[1]),1);
    for(const hand of this.right.partners) for(const grip of b.grips){
      const index=hand.creatures.indexOf(grip);
      if(index>=0) hand.creatures.splice(index,1);
      if(hand.creature===grip) hand.release();
    }
    this.stats.nodes-=b.pos.length;
  }
  syncWiring(){
    if(this.world.stand.lab || (this.tubeRev===this.air.tubeRev && this.geometryRev===this.fixtures.geometryRevision && this.tail===AIR_TUNE.tubeLen)) return;
    for(const b of this.bodies.values()) if(b.id.startsWith('equip:') && b.held) return;
    this.tubeRev=this.air.tubeRev; this.geometryRev=this.fixtures.geometryRevision; this.tail=AIR_TUNE.tubeLen;
    for(const b of this.bodies.values()) if(b.id.startsWith('equip:')){
      this.remove(b); unregisterField(b.id);
    }
    for(const {id,label,mat,pattern} of wiring(this.air,this.world.stand,this.fixtures)){
      const b=this.add(new FlexBody(id,label,fabricOf(id,mat),pattern));
      this.plugs.find(p=>p.cordId===id)?.attach(b);
      if(id==='equip:airTube'){
        const end=b.pins[b.pins.length-1];
        end.body=this.air.stone;
        end.update=v=>this.air.stoneNipple(v);
      }
      registerField({id,label,adapter:'live',cat:'設備',kind:'equip',box:b.box,liveBox:()=>b.box,
        sd:(x,y,z)=>b.closest(x,y,z).d,ops:{move:[false,false,false]},noContact:true,
        attrs:materialAttrs(mat),note:'接続先と固定具の移動に追従します。'});
    }
  }
  step(dt:number,crab:{x:number;y:number;z:number;radius:number},tips:readonly {p:readonly number[];r:number}[],partners:(typeof crab)[]=[]){
    const tube=this.bodies.get('equip:airTube');
    this.air.tubeFlow=this.enabled&&tube ? (1-tube.grips[0].compression)*(1-tube.grips[1].compression) : 1;
    if(dt<=0 || !this.enabled) return;
    const start=performance.now();
    this.syncWiring();
    const s=this.stats;
    this.frame++; s.sleeping=0; this.changing=false;
    if(this.tops.length){
      this.support(crab.x,crab.y,crab.z,crab.radius,3.5);
      for(const partner of partners) this.support(partner.x,partner.y,partner.z,partner.radius,3.5*(partner.radius/.24)**3);
      for(const t of tips) this.support(t.p[0],t.p[1]-t.r,t.p[2],t.r,3);
      for(const p of this.props.props){
        if(p.fixed || p.held || !this.supportGrid.has(this.supportKey(p.p[0],p.p[2]))) continue;
        this.support(p.p[0],this.props.lowest(p),p.p[2],Math.min(1.5,p.rb),p.mass*6);
      }
      const meshes=this.renderer.fieldMeshes;
      for(let i=0;i<this.tops.length;i++){
        const mesh=i<this.standTops?meshes.stand:meshes.room;
        this.tops[i].deform(dt,mesh.geometry.getAttribute('position') as BufferAttribute);
      }
    }
    if(this.bodies.size) this.contacts.build(this.props);
    for(const b of this.bodies.values()){
      this.solving=b;
      b.lostSupport(this.bodies);
      b.update(dt,this.frame,this.world,this.props,this.contacts,crab,tips,partners);
      if(b.held) this.changing=true;
    }
    this.pairs.solve(this.bodies);
    for(const b of this.bodies.values()){
      this.solving=b;
      b.finish(this.world,this.contacts,this.props);
      if(b.sleeping) s.sleeping++;
    }
    this.solving=undefined;
    this.puff=false;
    for(const hose of this.hoses.values()){
      if(hose.update(this.world,Math.max(1,this.world.stand.fittings.ports.length),dt))this.puff=true;
    }
    s.steps++;
    s.physics+=(performance.now()-start-s.physics)*.05;
  }
  // 破損・旧形式・配置変更時は該当個体だけ初期形状に戻す。速度は持ち越さない。
  snapshot(){
    const data:Record<string,number[]>={};
    for(const b of this.bodies.values()) if(!b.id.startsWith('lab:')){
      data[b.id]=b.pos.flatMap(p=>p.map(x=>Math.round(x*1e4)/1e4));
    }
    return data;
  }
  restore(data?:Record<string,number[]>){
    if(!data) return;
    this.syncWiring();
    for(const b of this.bodies.values()){
      for(const pin of b.pins) if(pin.update){
        pin.update(pin.at);
        b.pos[pin.i]=[...pin.at]; b.prev[pin.i]=[...pin.at];
      }
      const a=data[b.id];
      if(!Array.isArray(a) || a.length!==b.pos.length*3) continue;
      const points=b.pos.map((_,i)=>a.slice(i*3,i*3+3) as V3);
      if(points.some(p=>p.some(x=>!Number.isFinite(x) || Math.abs(x)>1000))) continue;
      if(b.pins.some(({i,at})=>Math.hypot(points[i][0]-at[0],points[i][1]-at[1],points[i][2]-at[2])>.15)) continue;
      if(b.edges.some(e=>!e.bend && Math.hypot(...points[e.a].map((v,k)=>v-points[e.b][k]))>e.rest*1.8+.06)) continue;
      for(let i=0;i<points.length;i++) if(!b.fixed[i]){
        b.pos[i]=points[i]; b.prev[i]=[...points[i]];
      }
      b.bounds(); b.wake();
    }
  }
  private pushers:Pusher[]=[];
  plantContacts(out:Pusher[]){
    let index=0;
    for(const b of this.bodies.values()) if(b.held){
      for(const g of b.grips) if(g.held && out.length<6){
        const p=g.gripPoint(),q=this.pushers[index]??={x:0,y:0,z:0,r:0,vx:0,vy:0,vz:0};
        q.x=p[0];q.y=p[1];q.z=p[2];q.r=b.radius+.08;
        out.push(q);index++;
      }
    }
  }
  draw(editing=false,alpha=1){
    const start=performance.now();
    this.syncWiring();
    for(const [b,v] of this.views) {
      v.show(!editing || !b.id.startsWith("flex:"));
      b.visible=v.inView(this.renderer.scaleView);
      if(b.visible || b.held) v.sync(this.enabled?alpha:1);
    }
    this.stats.draw+=(performance.now()-start-this.stats.draw)*.05;
  }
}
