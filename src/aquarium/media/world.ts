import * as T from 'three';
import {distanceGain} from '../../audio/SoundBank';
import {surfaces,type Layer} from '../../media/format';
import {effXf,FIELD,FIELD_REG,hiddenField,ownEdit,pivotOf,xfMatrix,type FieldLayout,type V3} from '../AquaField';
import {WORLD_PER_MM as mm} from '../AquaCreatureSize';
import {pose} from '../AquaJoint';
import type {FieldEditor} from '../AquaFieldEditor';
import type {Equip} from '../AquaEquip';
import type {FlexSystem} from '../AquaFlexSystem';
import type {AquaAudio} from '../AquaAudio';
import type {AquariumWorld} from '../AquariumWorld';
import type {AquariumRenderer} from '../AquariumRenderer';
import type {ScaleView} from '../AquaScale';
import type {PropSystem} from '../AquaGrab';
import {dimensions,mediaProp} from './props';
import {player,type Player} from './player';
import {library} from './catalog';

const matrix=(a:Float64Array)=>new T.Matrix4().set(a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8],a[9],a[10],a[11],0,0,0,1);
type Tip={p:readonly number[];r:number;skip:unknown};
type Surface=ReturnType<typeof surfaces>[number];
const rot=[[0,0,0],[0,Math.PI,0],[-Math.PI/2,0,0],[Math.PI/2,0,0],[0,-Math.PI/2,0],[0,Math.PI/2,0]];
const isTV=(id:string)=>/^prop:trial-tv(~|$)/.test(id);
const isBook=(id:string)=>/^prop:trial-book(~|$)/.test(id);
const axis=(face:number)=>face<2?2:face<4?1:0;
const vector=new T.Vector3(),one=new T.Vector3(1,1,1);
function marker(){
  const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({side:T.DoubleSide,color:0x326260}));
  return m;
}
class Display {
  root=new T.Group();
  panel=marker();
  decorations:T.Mesh<T.BoxGeometry,T.MeshBasicMaterial>[]=[];
  active?:Player;
  movie=false;
  loading=false;
  failed=false;
  last=0;
  generation=0;
  index=0;
  clock=0;
  on:boolean;
  playing:boolean;
  aspect=1;
  center=new T.Vector3();
  radius=0;
  control=new T.Vector3();
  next=new T.Vector3();
  toggle=new T.Vector3();
  rewind=new T.Vector3();
  volume=1;
  lastRay=0;
  constructor(readonly source:Surface,readonly signature:string,style:number){
    const s=source.settings;
    this.on=s.on;this.playing=s.play;
    this.root.matrixAutoUpdate=false;this.root.add(this.panel);
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>{
      const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color}));
      m.position.set(x,y,z);this.root.add(m);this.decorations.push(m);
    };
    if(style===1){
      box(0,0,-.52,1,1,.92,0x825737);
      for(const side of [-1,1]){
        box(side*.48,0,-.12,.05,1,.3,0xc68b57);
        box(0,side*.48,-.12,.95,.05,.3,0xe8b880);
      }
    }
    if(style===3)box(0,-.46,-.5,.88,.08,1,0x78d2d9);
    if(isTV(source.id)&&source.face===0){
      box(.44,-.535,0,.045,.032,.02,0xf89562);
      box(.36,-.535,0,.045,.032,.02,0x73eed4);
      box(.28,-.535,0,.045,.032,.02,0x418fff);
      box(.20,-.535,0,.045,.032,.02,0xffffff);
    }
  }
  unload(){
    this.generation++;this.loading=false;
    if(this.active){
      this.clock=this.active.time();this.active.object.removeFromParent();this.active.dispose();this.active=undefined;
    }
  }
  dispose(){
    this.unload();this.root.removeFromParent();
    for(const m of [this.panel,...this.decorations]){m.geometry.dispose();m.material.dispose();}
  }
  async load(audio:AquaAudio,privateOK:boolean){
    const token=++this.generation,s=this.source.settings;
    this.loading=true;
    try{
      const p=await player(s.ids[this.index],s,this.aspect,audio,privateOK);
      if(this.generation!==token)return p.dispose();
      this.active=p;this.movie=!!p.video;
      this.root.add(p.object);
      if(this.clock)p.seek(this.clock);
    }catch{
      if(token===this.generation){
        this.failed=true;this.panel.material.color.setHex(0xb94f52);
      }
    }finally{if(token===this.generation)this.loading=false;}
  }
  change(){
    this.unload();this.failed=false;this.clock=0;this.playing=true;this.on=true;
    this.index=(this.index+1)%this.source.settings.ids.length;
  }
}
export function install(view:AquariumRenderer,world:AquariumWorld,props:PropSystem,equip:Equip,flex:FlexSystem,
  audio:AquaAudio,editor:FieldEditor|null|undefined,notice:(s:string)=>void,privateOK:boolean){
  const displays=new Map<string,Display>();
  let lastVersion=-1;
  const layout=()=>editor?.displayLayout??FIELD.layout;
  function rebuild(l:FieldLayout){
    const keep=new Set<string>();
    for(const surface of surfaces(l)){
      const {id,face,settings}=surface;
      if(hiddenField(id,l)||(!privateOK&&settings.ids.some(k=>!library.published[k])))continue;
      const key=id+'#'+face;
      const a=ownEdit(id,l)?.a;
      const signature=JSON.stringify([settings,a?.style,a?.dimensions,!!editor?.active]);
      keep.add(key);
      if(displays.get(key)?.signature===signature)continue;
      displays.get(key)?.dispose();
      const d=new Display(surface,signature,Number(a?.style));
      displays.set(key,d);view.meshScene.add(d.root);
    }
    for(const [key,d] of displays)if(!keep.has(key)){d.dispose();displays.delete(key);}
  }
  function placement(d:Display,l:FieldLayout,editing:boolean){
    const {id,face,settings:s}=d.source;
    const entry=editor?.displayEntry(id)??FIELD_REG.get(id);
    if(!entry)return false;
    const own=ownEdit(id,l),a=own?.a??{};
    const sheet=!editing&&id.startsWith('flex:')?flex.sheetSurface(id):undefined;
    if(sheet){
      const sphere=sheet.boundingSphere!;
      d.center.copy(sphere.center);d.radius=sphere.radius;
      d.aspect=Number(a.length??1.5)/Number(a.width??1);
      d.root.matrix.identity();d.root.matrixWorldNeedsUpdate=true;
      if(d.active){
        d.active.object.geometry=sheet;
        const mat=d.active.object.material as T.MeshBasicMaterial;
        mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-2;
      }
      return true;
    }
    const isProp=id.startsWith(mediaProp+'~'),model=isProp&&a.style===4;
    const b=entry.liveBox&&entry.adapter==='live'?entry.liveBox():entry.box;
    const size=b.max.map((n,i)=>n-b.min[i]) as V3,center=b.min.map((n,i)=>n+size[i]/2) as V3;
    const m=d.root.matrix;
    if(entry.adapter==='live')m.identity();
    else m.copy(matrix(xfMatrix(effXf(id,l),pivotOf(entry))));
    if(isProp){
      const ownSize=dimensions(k=>a[k]??0);
      Object.assign(size,ownSize.size);Object.assign(center,ownSize.center);
    }
    if(isTV(id)&&face===0){
      Object.assign(size,[899*mm,493*mm,100*mm]);Object.assign(center,[0,359.5*mm,0]);
    }
    if(isBook(id)&&face===2){
      Object.assign(size,[130*mm,44*mm,184*mm]);Object.assign(center,[0,0,0]);
      const j=equip.joints.get(id);
      const angle=editing||!j?Number(a.opening??0)/100:j.value;
      m.multiply(matrix(xfMatrix(pose({axis:'z',amount:165,pivot:[-64,19,0],grip:[64,19,0],label:'表紙'},angle),[-64*mm,19*mm,0])));
    }
    if(!editing){
      const body=props.fieldBodies.get(id);
      if(body){
        const q=new T.Quaternion(...body.q);
        vector.set(...body.home).applyQuaternion(q).negate().add(new T.Vector3(...body.p));
        m.premultiply(new T.Matrix4().compose(vector,q,one));
      }
    }
    const n=axis(face),width=size[n===0?2:0]*s.width,height=size[n===1?2:1]*s.height;
    if(!model)center[n]+=(face===0||face===2||face===5?1:-1)*(size[n]/2+.008+s.depth*mm);
    m.multiply(new T.Matrix4().makeTranslation(...center));
    if(!model){
      m.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot[face] as V3)));
      m.multiply(new T.Matrix4().makeTranslation(width*s.u,height*s.v,0));
    }
    m.scale(vector.set(width,height,model?size[2]:isProp?size[2]:.2));
    d.root.matrixWorldNeedsUpdate=true;
    d.center.setFromMatrixPosition(m);d.radius=m.getMaxScaleOnAxis()*.9;
    d.control.set(.44,-.535,0).applyMatrix4(m);d.next.set(.36,-.535,0).applyMatrix4(m);
    d.toggle.set(.28,-.535,0).applyMatrix4(m);d.rewind.set(.20,-.535,0).applyMatrix4(m);
    d.aspect=width/Math.max(.001,height);
    return width>0&&height>0;
  }
  const power=(s:Layer)=>[true,equip.lightOn,equip.pumpOn,equip.airOn][s.power]??false;
  let paused=false;
  view.mediaVisibility=(v:ScaleView,editing:boolean)=>{
    const version=editor?.displayVersion??0;
    if(lastVersion!==version){lastVersion=version;rebuild(layout());}
    const now=performance.now()/1000;
    let videos=0,loading=0;
    for(const d of displays.values())if(d.loading)loading++;
    for(const d of displays.values()){
      const s=d.source.settings;
      const visible=placement(d,layout(),editing)&&!document.hidden&&v.sphereVisible(d.center.x,d.center.y,d.center.z,d.radius);
      d.root.visible=visible;
      const powered=editing||d.on&&power(s);
      const running=visible&&powered&&!paused&&!editing&&d.playing;
      if(!visible||!powered){
        d.active?.frame(now,false,0,0);
        if(now-d.last>8&&(d.active||d.loading))d.unload();
      }else{
        d.last=now;
        if(!d.active&&!d.failed&&!d.loading&&loading<2&&(!d.movie||videos<3)){loading++;void d.load(audio,privateOK);}
      }
      d.panel.visible=!powered||!d.active;
      if(!d.failed)d.panel.material.color.setHex(powered?0x326260:0x081319);
      if(!d.active)continue;
      d.active.object.visible=powered;
      if(!visible||!powered)continue;
      const dist=v.cam.distanceTo(d.center);
      if(!s.mute&&now-d.lastRay>.2){
        d.volume=distanceGain(v.cam.toArray(),...d.center.toArray(),10);d.lastRay=now;
        for(let i=1;i<16;i++){
          vector.lerpVectors(v.cam,d.center,i/16);
          if(world.staticContactSolid(vector.x,vector.y,vector.z)<0){d.volume*=.22;break;}
        }
      }
      const pan=vector.copy(d.center).sub(v.cam).normalize().dot(new T.Vector3().setFromMatrixColumn(view.camera.matrixWorld,0));
      if(d.active.video&&++videos>3){d.unload();continue;}
      d.active.frame(now,running,s.mute?0:d.volume*s.volume,T.MathUtils.clamp(pan,-1,1));
    }
  };
  let pressed=false;
  const remotes=world.stand.props.filter(p=>/^prop:trial-tvRemote(~|$)/.test(p.fid));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)for(const d of displays.values())d.active?.frame(performance.now()/1000,false,0,0);
  });
  return {
    pause(value:boolean){
      if(!paused&&value)for(const d of displays.values())d.active?.frame(performance.now()/1000,false,0,0);
      paused=value;
    },
    press(tips:readonly Tip[]){
      if(!tips.length){pressed=false;return;}
      if(pressed)return;
      const hit=(p:T.Vector3)=>tips.some(t=>!t.skip&&p.distanceTo(vector.fromArray(t.p))<t.r+.09);
      for(const d of displays.values()){
        if(!isTV(d.source.id)||d.source.face!==0)continue;
        const atPower=hit(d.control);
        if(hit(d.toggle)||hit(d.rewind)){
          if(hit(d.rewind)){d.clock=0;d.active?.seek(0);notice('テレビ　頭出し');}
          else{d.playing=!d.playing;notice(d.playing?'テレビ　再生':'テレビ　停止');}
          pressed=true;return;
        }
        const remote=remotes.some(r=>{
          const body=props.fieldBodies.get(r.fid);
          return tips.some(t=>!t.skip&&(body?props.surfaceDist(body,t.p[0],t.p[1],t.p[2]):r.sd(t.p[0],t.p[1],t.p[2]))<t.r+.025);
        });
        if(!atPower&&!remote&&!hit(d.next))continue;
        if(atPower)d.on=!d.on;else {d.change();d.movie=false;}
        pressed=true;
        notice(!power(d.source.settings)?'電源タップとプラグを確認':d.on?'テレビ　入力 '+(d.index+1):'テレビ　電源を切りました');
        return;
      }
    },
  };
}
