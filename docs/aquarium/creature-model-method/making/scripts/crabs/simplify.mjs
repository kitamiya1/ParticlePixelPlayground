// stdin: 原本の頂点・面・RGB。stdout: 軽量版の面と、各面から原本へ再投影した写真。
import { MeshoptSimplifier as simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { readFileSync } from 'node:fs';
import { Triangle, Vector3 } from 'three';

await simplifier.ready;
const bytes = readFileSync(0);
const [n, count, width, height] = new Uint32Array(bytes.buffer, bytes.byteOffset, 4);
const p = new Float32Array(bytes.buffer, bytes.byteOffset + 16, n * 8);
const faces = new Uint32Array(bytes.buffer, bytes.byteOffset + 16 + n*32, count * 3);
const rgb = bytes.subarray(16 + n*32 + count*12);
// UVの島は数万個ある。形状と法線を優先して縮約し、異なる島をまたいでUVを補間しない。
// Blender で減面した場合は新しい頂点を原本の索引で引かない。
const external = process.argv[2] === 'reproject';
const targetPoints = external ? new Float32Array(bytes.buffer, rgb.byteOffset+width*height*3,
  (rgb.length-width*height*3)/4) : null;
const [indices] = external ? [{length:targetPoints.length/3}] : simplifier.simplifyWithAttributes(faces, p, 8, p.subarray(0), 8,
  [0,0,0,.008,.008,.008], null, 32000*3, .2, ['Permissive','Prune','RegularizeLight']);
if (indices.length > 32768*3) throw Error('写真の枠数を超えました');

// 原本の三角形を最長軸で二分して最近面の探索を局所化する。
const order = Uint32Array.from({length:count},(_,i)=>3*i);
function build(start,end) {
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  for(let i=start;i<end;i++) for(let j=0;j<3;j++){
    const v=8*faces[order[i]+j];
    for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],p[v+k]);
      hi[k]=Math.max(hi[k],p[v+k]);
    }
  }
  if(end-start<12)return {lo,hi,start,end};
  const lengths=hi.map((v,i)=>v-lo[i]), a=lengths.indexOf(Math.max(...lengths));
  const mid=(hi[a]+lo[a])/2;
  let split=start;
  for(let i=start;i<end;i++){
    const f=order[i];
    if(p[8*faces[f]+a]+p[8*faces[f+1]+a]+p[8*faces[f+2]+a]<3*mid){
      order[i]=order[split];order[split++]=f;
    }
  }
  if(split===start||split===end)split=(start+end)>>1;
  return {lo,hi,a,mid,l:build(start,split),r:build(split,end)};
}
const tree=build(0,count);
const triangle=new Triangle(), sample=new Vector3(), hit=new Vector3(), bary=new Vector3();
function get(t,ids,f) {
  t.a.fromArray(p,8*ids[f]);t.b.fromArray(p,8*ids[f+1]);t.c.fromArray(p,8*ids[f+2]);
}
let best,nearest;
function search(node) {
  const {lo,hi}=node;
  const dx=Math.max(0,lo[0]-sample.x,sample.x-hi[0]);
  const dy=Math.max(0,lo[1]-sample.y,sample.y-hi[1]);
  const dz=Math.max(0,lo[2]-sample.z,sample.z-hi[2]);
  if(dx*dx+dy*dy+dz*dz>=best)return;
  if(node.l){
    const left=sample.getComponent(node.a)<node.mid;
    search(left?node.l:node.r);search(left?node.r:node.l);
  }else for(let i=node.start;i<node.end;i++){
    const f=order[i];
    get(triangle,faces,f);
    const d=triangle.closestPointToPoint(sample,hit).distanceToSquared(sample);
    if(d<best){best=d;nearest=f;}
  }
}
const atlas=Buffer.alloc(2048*2048*3), target=new Triangle();
for(let f=0;f<indices.length/3;f++){
  if(targetPoints){
    target.a.fromArray(targetPoints,9*f);
    target.b.fromArray(targetPoints,9*f+3);
    target.c.fromArray(targetPoints,9*f+6);
  }else get(target,indices,3*f);
  const ox=((f>>1)%128)*16,oy=(f>>8)*16;
  for(let y=0;y<16;y++)for(let x=0;x+y<16-(f&1);x++){
    let u=Math.max(0,(x-1)/11),v=Math.max(0,(y-1)/11);
    const scale=Math.max(1,u+v);u/=scale;v/=scale;
    sample.copy(target.a).multiplyScalar(1-u-v).addScaledVector(target.b,u).addScaledVector(target.c,v);
    best=Infinity;search(tree);
    get(triangle,faces,nearest);
    triangle.closestPointToPoint(sample,hit);
    triangle.getBarycoord(hit,bary);
    const a=faces[nearest]*8,b=faces[nearest+1]*8,c=faces[nearest+2]*8;
    const tx=Math.floor(width*(p[a+6]*bary.x+p[b+6]*bary.y+p[c+6]*bary.z));
    const ty=Math.floor(height*(p[a+7]*bary.x+p[b+7]*bary.y+p[c+7]*bary.z));
    const src=3*((ty&(height-1))*width+(tx&(width-1)));
    const dst=3*((oy+(f&1?15-y:y))*2048+ox+(f&1?15-x:x));
    atlas[dst]=rgb[src];atlas[dst+1]=rgb[src+1];atlas[dst+2]=rgb[src+2];
  }
}
if(!external) process.stdout.write(Buffer.from(indices.buffer,indices.byteOffset,indices.byteLength));
process.stdout.write(atlas);
