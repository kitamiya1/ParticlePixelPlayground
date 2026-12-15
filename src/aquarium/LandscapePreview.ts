import * as THREE from 'three';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { addDetails, buildDigChunk, groundColor } from './AquariumBuild';
import { triGeometry, type AquariumRenderer } from './AquariumRenderer';
import type { AquariumWorld } from './AquariumWorld';
import type { TankInstance } from './AquaTankSpace';
import type { V3 } from './AquaField';

// ゲームのメッシュ・物理はそのまま。指の下の頂点だけを更新し、穴の区画は指を離した時に再構築。
export class LandscapePreview {
  readonly root=new THREE.Group();
  private grid?:THREE.Mesh;
  private litter?:THREE.Mesh;
  private holes:THREE.Mesh[]=[];
  private nx=0;
  private nz=0;
  private marker=new THREE.LineLoop(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffe9a1,depthTest:false}));
  private light;
  private material;
  constructor(private view:AquariumRenderer,public world:AquariumWorld,private tank?:TankInstance,private room=false){
    this.light=tank?{sample:tank.lightSample}:view.digFx.bedLight;
    this.material=view.fieldMeshes.terrain.material;
    if(tank){
      this.root.position.set(...tank.placement.origin);
      this.root.rotation.y=tank.placement.yaw;
    }
    view.meshScene.add(this.root);
    view.overlay.add(this.marker);
    this.marker.visible=false;
    if(!room)this.makeGrid();
    this.finish();
  }
  sample(x:number,y:number,z:number){return this.light.sample(x,y,z);}
  private mesh(g:THREE.BufferGeometry){
    const m=new THREE.Mesh(g,this.material);
    m.frustumCulled=false;
    this.root.add(m);
    return m;
  }
  private makeGrid(){
    const b=this.world.bounds;
    this.nx=Math.ceil((b.maxX-b.minX)/.2)+1;
    this.nz=Math.ceil((b.maxZ-b.minZ)/.2)+1;
    const g=new THREE.BufferGeometry(),n=this.nx*this.nz;
    for(const key of ['position','normal','aColor','aMisc']){
      const size=key==='aMisc'?2:3;
      g.setAttribute(key,new THREE.BufferAttribute(new Float32Array(n*size),size));
    }
    this.grid=this.mesh(g);
    this.update(0,0,Infinity);
  }
  update(cx:number,cz:number,r:number){
    if(!this.grid)return;
    const g=this.grid.geometry,w=this.world,b=w.bounds;
    const pos=g.getAttribute('position'),normal=g.getAttribute('normal'),col=g.getAttribute('aColor'),misc=g.getAttribute('aMisc');
    const i0=Math.max(0,Math.floor((cx-r-b.minX)*5)),i1=Math.min(this.nx-1,Math.ceil((cx+r-b.minX)*5));
    const j0=Math.max(0,Math.floor((cz-r-b.minZ)*5)),j1=Math.min(this.nz-1,Math.ceil((cz+r-b.minZ)*5));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const k=j*this.nx+i,x=Math.min(b.maxX,b.minX+i*.2),z=Math.min(b.maxZ,b.minZ+j*.2);
      const y=w.groundAt(x,z),c=groundColor(w,x,z,y);
      pos.setXYZ(k,x,y,z);normal.setXYZ(k,...w.groundNormal(x,z));
      col.setXYZ(k,...c);
      misc.setXY(k,this.sample(x,y+.1,z),w.landscape.material(x,z)===4?1:.68);
    }
    for(const a of [pos,normal,col,misc]){
      if(a instanceof THREE.BufferAttribute)a.addUpdateRange((j0*this.nx+i0)*a.itemSize,((j1-j0)*this.nx+i1-i0+1)*a.itemSize);
      a.needsUpdate=true;
    }
  }
  finish(){
    const w=this.world,b=w.bounds,d=w.dig;
    if(this.grid){
      const indices:number[]=[];
      for(let j=1;j<this.nz;j++)for(let i=1;i<this.nx;i++){
        const x=b.minX+(i-.5)*.2,z=b.minZ+(j-.5)*.2;
        if(d.dirty.has(d.chunkId(d.ci(x),d.cj(z))))continue;
        const k=j*this.nx+i;
        indices.push(k-this.nx-1,k-1,k,k,k-this.nx,k-this.nx-1);
      }
      const g=this.grid.geometry,old=g.index;
      if(!old||old.count<indices.length){
        g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.nx*this.nz*6),1));
      }
      g.index!.array.set(indices);g.index!.needsUpdate=true;
      g.setDrawRange(0,indices.length);
      for(const m of this.holes)this.drop(m);
      this.holes=[];
      for(const id of d.dirty){
        const tri=buildDigChunk(w,this.light,id%d.ncx,Math.floor(id/d.ncx));
        this.holes.push(this.mesh(triGeometry(tri)));
      }
    }
    this.drawDetails();
  }
  drawDetails(){
    const mb=new MeshBuilder();
    addDetails(mb,[],this.world,this.world.landscape.details,this.light);
    if(this.litter)this.drop(this.litter);
    this.litter=mb.vertexCount?this.mesh(triGeometry(mb.finish())):undefined;
  }
  cursor(p:V3,r:number,square:boolean,ok=true){
    const pts:THREE.Vector3[]=[];
    for(let i=0;i<64;i++){
      const a=i*Math.PI/32,c=Math.cos(a),s=Math.sin(a),k=square?r/Math.max(Math.abs(c),Math.abs(s)):r;
      const x=p[0]+c*k,z=p[2]+s*k;
      const y=this.room?p[1]:Math.max(this.world.groundAt(x,z),p[1]-.45);
      pts.push(new THREE.Vector3(...(this.tank?this.tank.toWorld(x,y,z):[x,y,z])));
    }
    this.marker.material.color.setHex(ok?0xffe9a1:0xff8272);
    this.marker.geometry.setFromPoints(pts);
    this.marker.frustumCulled=false;
    this.marker.visible=true;
  }
  private drop(m:THREE.Mesh){m.removeFromParent();m.geometry.dispose();}
  dispose(){
    this.root.removeFromParent();
    this.marker.removeFromParent();
    this.marker.geometry.dispose();this.marker.material.dispose();
    for(const child of [...this.root.children])this.drop(child as THREE.Mesh);
  }
}
