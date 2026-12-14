import { Vector3, type Matrix4 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import { runBlend, type CrabController } from '../CrabController';

// 実物由来の長い脚用。足場探索と同じ2組を、進行側から少しずつずらして運ぶ。
export class SawaganiGait {
  // 同一フレーム中の全回避候補は必ず同じ前回の最終姿勢から評価する。
  // 比較室や初期配置では補間しない。回転の上限だけを掛け、節長は変えない。
  private readonly previous = new Float64Array(8*6).fill(NaN);
  private readonly current = new Float64Array(8*6).fill(NaN);
  private revision = -1;
  private limit = Infinity;

  beginPose(dt:number, revision:number) {
    this.limit=revision===this.revision ? dt*15 : Infinity;
    this.revision=revision;
    this.previous.set(this.current);
  }

  joint(row:number, index:number, value:number) {
    const key=row*6+index, before=this.previous[key];
    if (Number.isFinite(before) && Math.abs(value-before)>this.limit) {
      const delta=Math.atan2(Math.sin(value-before),Math.cos(value-before));
      value=before+clamp(delta,-this.limit,this.limit);
    }
    this.current[key]=value;
    return value;
  }

  pitch = 0;
  phase = 0;
  stride = 0;
  lift = 0;
  swing = .39;
  private speed = 0;
  private yaw = 0;
  private heading?: number;
  private settle = 0;
  private cycle = 0;
  /** 動き出しで足の位相をずらした分（周。体の揺れの位相だけ少しずつ戻す） */
  private phaseLag = 0;

  resume(previous:SawaganiGait) {
    this.cycle=previous.cycle;
    this.heading=previous.heading;
    this.yaw=previous.yaw;
  }
  private readonly feet = Array.from({length:8}, () => ({
    anchor:new Vector3(), last:new Vector3(), active:false, moving:false,
  }));
  private readonly point = new Vector3();

  constructor(private readonly scale:number, private readonly tuning?:{
    rows:number; forward:number; swing:number; lift:number; turnRadius:number; lean:number; pace?: readonly [number,number];
  }) {}

  advance(dt:number, c:CrabController) {
    if(this.heading===undefined)this.cycle=((c.stridePhase/(2*Math.PI)+.25)%1+1)%1;
    const turn=c.heading-(this.heading??c.heading);
    this.heading=c.heading;
    if(dt>0){
      const omega=c.frameMode ? 0 : clamp(Math.atan2(Math.sin(turn),Math.cos(turn))/dt,-6,6);
      this.yaw+=(omega-this.yaw)*(1-Math.exp(-dt*22));
    }
    const reach=this.tuning?.turnRadius??.64*this.scale;
    this.speed=Math.hypot(c.speed,reach*this.yaw);
    if(this.speed>=.045*this.scale){
      // 止まって脚をそろえた後の動き出し：足は休みの位置に立っている。止まった時の位相から続けると、支持の残り（最大で 1 周の 6 割）の間に
      // 体が進み切り、支持脚が届く範囲を越えて下の「引きずらない」で瞬間移動する（K5 小型種の走り出し・回り始め）。片方の組をすぐ振り出し、
      // もう片方は支持の中ほど（残り半周 = 1 歩幅）から始める
      // 体の上下・左右の揺れ（CrabRig が phase で描く）は跳ばないよう、ずらした分を少しずつ戻す（phaseLag）
      if(this.settle>=1){
        const d=this.cycle-.03;
        this.phaseLag=d-Math.round(d);
        this.cycle=.03;
      }
      this.settle=0;
    }
    else this.settle=Math.min(1,this.settle+dt*5);
    this.pitch=(this.tuning?.lean??0)*clamp(c.localVZ/.43,-1,1);
    const pace=this.tuning?.pace;
    const run=pace ? smoothstep(pace[0],pace[1],c.speed) : runBlend(c.speed);
    const forward=Math.abs(c.localVZ)/Math.max(.01,this.speed);
    // 前後進や旋回では足同士が交差しないよう、一歩を短くして拍数を増やす。
    this.stride=this.scale*lerp(.218,.306,run)*(1-(this.tuning?.forward??.44)*forward-.28*Math.abs(this.yaw)*reach/Math.max(.01,this.speed));
    this.swing=lerp(this.tuning?.swing??.39,.485,run);
    this.lift=this.scale*lerp(this.tuning?.lift??.079,.114,run)*smoothstep(0,.5*this.scale,this.speed);
    this.cycle=(this.cycle+.5*this.speed*dt/this.stride)%1;
    this.phaseLag*=Math.exp(-dt*6);
    this.phase=(this.cycle+this.phaseLag-.25)*2*Math.PI;
  }

  target(c:CrabController, root:Matrix4, inverse:Matrix4, side:number, row:number, x:number, z:number) {
    if(this.tuning&&row>=this.tuning.rows)return null;
    const foot=this.feet[row+(side===1?0:4)];
    const out=this.point.set(x,0,z);
    const speed=this.speed;
    const group=(row+(side===1?0:1))%2;
    if(this.settle>=1 || (c.state!=='idle'&&c.state!=='walk'&&c.state!=='run'&&c.state!=='climb')){
      foot.active=false;
      return null;
    }
    if(speed<.045*this.scale){
      if(!foot.active)return null;
      out.copy(foot.last).applyMatrix4(inverse);
      const t=smoothstep(0,1,2*this.settle-group);
      return out.set(lerp(out.x,x,t),out.y*(1-t)+.025*this.scale*Math.sin(t*Math.PI),lerp(out.z,z,t));
    }
    const dx=(c.localVX+this.yaw*z)/speed, dz=(c.localVZ-this.yaw*x)/speed;
    const lead=clamp(side*dx,-1,1);
    const phase=(this.cycle+.5*group+.018*(row-1.5)*lead+1)%1;
    const moving=phase<this.swing;
    const stride=this.stride*(1-this.swing)/Math.max(1,Math.hypot(dx,dz));
    if(!foot.active){
      foot.anchor.copy(out).applyMatrix4(root);
      foot.last.copy(foot.anchor);
      foot.moving=moving;
      foot.active=true;
    }
    if(moving!==foot.moving){
      if(moving)foot.anchor.copy(foot.last);
      else {
        // 描画刻みの途中で接地していた分を引く。小さい個体の疾走でも踏み越さない。
        const past=2*this.stride*(phase-this.swing);
        foot.anchor.set(x+dx*(stride-past),0,z+dz*(stride-past)).applyMatrix4(root);
      }
      foot.moving=moving;
    }
    // 支持中は地面の同じ点を使う。遊脚は離地点から次の支持期間の中央を見越して着地。
    out.copy(foot.anchor).applyMatrix4(inverse);
    out.y=0;
    if(moving){
      const t=phase/this.swing, u=smoothstep(0,1,t);
      const leadDistance=stride+Math.min(.06*this.scale,(this.swing-phase)*2*this.stride);
      out.x=lerp(out.x,x+dx*leadDistance,u);
      out.z=lerp(out.z,z+dz*leadDistance,u);
      out.y=this.lift*(.93+.13*lead)*Math.sin(Math.PI*t)**2;
    }
    // ワープや急な反転で前の足場を引きずらない。
    if(Math.hypot(out.x-x,out.z-z)>.235*this.scale){
      out.set(x,0,z);
      foot.anchor.copy(out).applyMatrix4(root);
    }
    foot.last.copy(out).applyMatrix4(root);
    return out;
  }
}
