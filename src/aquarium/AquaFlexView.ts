import * as THREE from 'three';
import { sharedTankLights } from './AquaTankLightTextures';
import type { AirHost } from './AquaAirView';
import { TANK } from './aquaConst';
import { pipeFragment, pipeVertex } from './AquariumPlumbingFx';
import { vec, type FlexBody } from './AquaFlex';
import type { V3 } from './AquaGrab';

// 透明なエア配管には従来の透明管シェーダーと照明を共有する。
function clearTube(host:AirHost) {
  const u=host.uniforms;
  return new THREE.ShaderMaterial({
    vertexShader:pipeVertex, fragmentShader:pipeFragment,
    uniforms:{
      uTime:u.uTime,...sharedTankLights(u),uHomeGridMin:u.uHomeGridMin,uHomeGridInvSize:u.uHomeGridInvSize,uHomeCell:u.uHomeCell,
      uTint:{value:new THREE.Color(.86,.94,.94)},uFill:{value:0},uTopY:{value:0},uTopLight:{value:0},
      uBoost:{value:.55},uWaterY:{value:TANK.waterY},uTankMin:{value:new THREE.Vector3(TANK.minX,TANK.floorY,TANK.minZ)},
      uTankMax:{value:new THREE.Vector3(TANK.maxX,TANK.topY,TANK.maxZ)},
    },
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
  });
}

const sides=7;
export class FlexView {
  private geo=new THREE.BufferGeometry();
  private mesh:THREE.Mesh;
  private position:THREE.BufferAttribute;
  private normal:THREE.BufferAttribute;
  private points:V3[]=[];
  private rev=-1;
  private alpha=1;
  private interpolated:V3[]=[];
  private detail=0;
  private eye=new THREE.Vector3();

  constructor(private host:AirHost,readonly body:FlexBody){
    const g=this.geo,b=body,line=b.rows===1,clear=b.id==='equip:airTube';
    const cols=b.selfContact?2*b.cols-1:b.cols,rows=b.selfContact?2*b.rows-1:b.rows;
    const n=line?((b.cols-1)*3+1)*sides:cols*rows*b.layers;
    const dynamic=()=>new THREE.BufferAttribute(new Float32Array(n*3),3).setUsage(THREE.DynamicDrawUsage);
    this.position=dynamic(); this.normal=dynamic();
    g.setAttribute('position',this.position); g.setAttribute('normal',this.normal);
    const col=new Uint8Array(n*3),misc=new Uint8Array(n*2),rgb=b.mat.color;
    for(let i=0;i<n;i++){
      const seam=!line && (i%cols===0 || i%cols===cols-1 || Math.floor(i/cols)%rows===0 || Math.floor(i/cols)%rows===rows-1);
      const tint=seam?.78:.96+.04*Math.sin(i*13.31);
      const pigment=b.bulb?0x429899:rgb;
      for(let k=0;k<3;k++) col[3*i+k]=((pigment>>(16-8*k))&255)*tint;
      misc[2*i]=210;
    }
    g.setAttribute('aColor',new THREE.BufferAttribute(col,3,true));
    g.setAttribute('aMisc',new THREE.BufferAttribute(misc,2,true));
    if(line){
      const indices:number[]=[];
      for(let j=0;j<n/sides;j++){
        this.points.push(vec());
        if(!j) continue;
        for(let k=0;k<sides;k++){
          const i=(j-1)*sides+k,t=(j-1)*sides+(k+1)%sides;
          indices.push(i,t,i+sides,t,t+sides,i+sides);
        }
      }
      g.setIndex(indices);
      if(clear) {
        g.setAttribute('aLayer',new THREE.BufferAttribute(new Float32Array(n),1));
        g.setAttribute('aAlong',new THREE.BufferAttribute(new Float32Array(n),1));
      }
    } else if(b.selfContact){
      const indices:number[]=[];
      for(let y=1;y<rows;y++) for(let x=1;x<cols;x++){
        const i=y*cols+x;
        indices.push(i,i-1,i-1-cols,i,i-1-cols,i-cols);
      }
      g.setIndex(indices);
    } else g.setIndex(b.facets);
    const mat=clear?clearTube(host):line?host.solid:host.solid.clone();
    if(!line) mat.side=THREE.DoubleSide;
    this.mesh=new THREE.Mesh(g,mat);
    if(clear) this.mesh.renderOrder=1.5;
    (clear?host.alpha:host.scene).add(this.mesh);
    this.sync();
  }
  private bounds=new THREE.Box3();
  inView(view:import('./AquaScale').ScaleView){
    this.bounds.min.fromArray(this.body.box.min);
    this.bounds.max.fromArray(this.body.box.max);
    return view.frustum.intersectsBox(this.bounds) && !view.occluded(this.bounds);
  }
  show(on:boolean){ this.mesh.visible=on; }
  /** 素材面も描画補間・折り目を含む同じ頂点を使う。所有と破棄は FlexView 側。 */
  sheetSurface(){
    const b=this.body;
    if(b.rows<2||b.layers!==1)return;
    if(!this.geo.hasAttribute('uv')){
      const w=b.selfContact?2*b.cols-1:b.cols,h=b.selfContact?2*b.rows-1:b.rows;
      const uv=new THREE.BufferAttribute(new Float32Array(w*h*2),2);
      for(let j=0;j<h;j++)for(let i=0;i<w;i++)uv.setXY(j*w+i,i/(w-1),1-j/(h-1));
      this.geo.setAttribute('uv',uv);
    }
    return this.geo;
  }
  dispose(){
    this.mesh.removeFromParent(); this.geo.dispose();
    if(this.mesh.material!==this.host.solid) (this.mesh.material as THREE.Material).dispose();
  }
  sync(alpha=1){
    const b=this.body,cam=this.host.camera();
    const {min,max}=b.box;
    this.eye.set((min[0]+max[0])*.5,(min[1]+max[1])*.5,(min[2]+max[2])*.5);
    const detail=b.rows===1 && this.eye.distanceTo(cam.position)<20?3:1;
    if(b.sleeping) alpha=1;
    if(this.rev===b.revision && this.detail===detail && this.alpha===alpha) return;
    this.rev=b.revision; this.detail=detail; this.alpha=alpha;
    const src=alpha===1?b.pos:this.interpolated;
    if(alpha!==1) for(let i=0;i<b.pos.length;i++){
      const p=src[i]??=vec(),a=b.before[i],q=b.pos[i];
      for(let k=0;k<3;k++) p[k]=a[k]+(q[k]-a[k])*alpha;
    }
    if(b.rows===1) this.tube(detail,src);
    else {
      if(b.selfContact) this.sheet(src);
      else for(let i=0;i<src.length;i++) this.position.setXYZ(i,...src[i]);
      this.geo.computeVertexNormals();
    }
    this.position.needsUpdate=true; this.normal.needsUpdate=true;
    const sphere=this.geo.boundingSphere??=new THREE.Sphere();
    sphere.center.copy(this.eye);
    sphere.radius=.5*Math.hypot(max[0]-min[0],max[1]-min[1],max[2]-min[2])+.12;
  }
  // 物理格子の中点を描画だけに追加。局所の圧縮でしわが深くなり、引っ張ると伸びる。
  // 位相は布に固定し、節点と把持点を時間で揺らさない。
  private sheet(src:V3[]) {
    const b=this.body,cols=2*b.cols-1;
    for(let y=0;y<2*b.rows-1;y++) for(let x=0;x<cols;x++){
      const i=(y>>1)*b.cols+(x>>1),idx=y*cols+x,p=src[i];
      if(!(x&1) && !(y&1)){this.position.setXYZ(idx,...p);continue;}
      const j=Math.min(x>>1,b.cols-2)+Math.min(y>>1,b.rows-2)*b.cols;
      const a=src[j],c=src[j+1],d=src[j+b.cols],e=src[j+b.cols+1];
      const ux=c[0]-a[0],uy=c[1]-a[1],uz=c[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const area=Math.sqrt(nx*nx+ny*ny+nz*nz);
      const slack=Math.max(0,Math.min(1,6*(1-area/(b.cellArea||1))+.18));
      const k=b.mat.wrinkle*slack*Math.sin(x*2.2+Math.sin(y*.9)*1.6+y*.42)/(area||1);
      const q=src[i+(x&1)+(y&1)*b.cols],mid=(x&y&1)!==0;
      this.position.setXYZ(idx,(p[0]+q[0])*.5+(mid?(c[0]+d[0]-a[0]-e[0])*.25:0)+nx*k,
        (p[1]+q[1])*.5+(mid?(c[1]+d[1]-a[1]-e[1])*.25:0)+ny*k,
        (p[2]+q[2])*.5+(mid?(c[2]+d[2]-a[2]-e[2])*.25:0)+nz*k);
    }
  }
  private tube(sub:number,src:V3[]) {
    const b=this.body,pts=this.points,n=(src.length-1)*sub+1;
    for(let i=0;i<n;i++){
      const j=Math.floor(i/sub),t=i/sub-j;
      const a=src[Math.max(0,j-1)],m=src[j],q=src[Math.min(j+1,src.length-1)],d=src[Math.min(j+2,src.length-1)];
      for(let k=0;k<3;k++){
        const u=q[k]-m[k],v=.5*(q[k]-a[k]),w=.5*(d[k]-m[k]);
        pts[i][k]=m[k]+t*(v+t*(3*u-2*v-w+t*(v+w-2*u)));
      }
    }
    let px=0,py=1,pz=0,s=0;
    const al=this.geo.getAttribute('aAlong'), colors=this.geo.getAttribute('aColor');
    for(let i=0;i<n;i++){
      const a=pts[Math.max(i-1,0)],p=pts[i],q=pts[Math.min(i+1,n-1)];
      let x=q[0]-a[0],y=q[1]-a[1],z=q[2]-a[2];
      const l=Math.hypot(x,y,z)||1;
      x/=l; y/=l; z/=l;
      const dot=px*x+py*y+pz*z;
      px-=dot*x; py-=dot*y; pz-=dot*z;
      let len=Math.hypot(px,py,pz);
      if(len<.001) {
        if(Math.abs(y)>.9){px=y;py=-x;pz=0;} else {px=-z;py=0;pz=x;}
        len=Math.hypot(px,py,pz)||1;
      }
      px/=len;py/=len;pz/=len;
      s+=Math.hypot(p[0]-a[0],p[1]-a[1],p[2]-a[2]);
      const node=Math.floor(i/sub), t=i/sub-node, next=Math.min(node+1,src.length-1);
      const rad=b.bulb ? b.radiusAt(node)*(1-t)+b.radiusAt(next)*t : b.radius;
      const bulb=b.bulb && b.arc[node]*(1-t)+b.arc[next]*t<.72;
      const band=b.bulb && !bulb && (i/sub<5.8 || i>=n-sub-1);
      for(let j=0;j<sides;j++){
        const k=i*sides+j,t=j*2*Math.PI/sides,c=Math.cos(t),sn=Math.sin(t);
        const nx=c*px+sn*(y*pz-z*py),ny=c*py+sn*(z*px-x*pz),nz=c*pz+sn*(x*py-y*px);
        this.normal.setXYZ(k,nx,ny,nz);
        this.position.setXYZ(k,p[0]+rad*nx,p[1]+rad*ny,p[2]+rad*nz);
        if(b.bulb){
          if(bulb)colors.setXYZ(k,1,.48,.12);
          else if(band)colors.setXYZ(k,.97,.89,.65);
          else colors.setXYZ(k,.26,.6,.6);
        }
        al?.setX(k,s);
      }
    }
    if(b.bulb)colors.needsUpdate=true;
    if(al) al.needsUpdate=true;
    this.geo.setDrawRange(0,(n-1)*sides*6);
  }
}
