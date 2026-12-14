import * as THREE from 'three';
import { BAYER, LIGHTING_CHUNK, OCCLUDER_CUT_CHUNK } from '../render/shaders';
import { WORLD_PER_MM } from './AquaCreatureSize';
import type { FieldPropInst } from './AquaFieldProps';
import { SCALE, pickLevel, type ScaleView } from './AquaScale';

type Model=NonNullable<FieldPropInst['model']>;
type Resource=Awaited<ReturnType<typeof import('./StudyMaterials').loadMaterials>>;
type Pool={controller:AbortController; used:number; data?:Resource; failed?:boolean};
type Instance={model:Model; mesh:THREE.Mesh; box:THREE.Box3; local:THREE.Matrix4; fixed:boolean;
  copy?:THREE.Group; level:number; detail:number[]};

function matrix(m:Float64Array){
  return new THREE.Matrix4().set(m[0],m[1],m[2],m[3],m[4],m[5],m[6],m[7],m[8],m[9],m[10],m[11],0,0,0,1);
}

// 遠景と編集中の選択には従来の三角形範囲を使用。複製間ではジオメトリ・画像を共有し、
// 可動部と物理姿勢は別々に持つ。非同期の完了処理では表示を変えず次の描画で切り替える。
export class FieldMaterials {
  private readonly pool=new Map<string,Pool>();
  private readonly items:Instance[]=[];
  private readonly worldBox=new THREE.Box3();
  private loading=0;
  private readonly joints:{joint:NonNullable<FieldPropInst['joint']>; mesh:THREE.Mesh; rev:number; box?:THREE.Box3}[]=[];

  constructor(props:FieldPropInst[],meshes:Map<string,THREE.Mesh>,private scene:THREE.Scene,
    private shared:Record<string,THREE.IUniform>) {
    for(const {model,fid,box,physics,joint} of props){
      const bounds=()=>new THREE.Box3(new THREE.Vector3(...box.min),new THREE.Vector3(...box.max));
      const region=model?bounds():undefined;
      if(joint)this.joints.push({joint,mesh:meshes.get(fid)!,rev:0,box:region});
      if(!model)continue;
      const local=matrix(model.placement).multiply(new THREE.Matrix4().makeTranslation(...model.origin)).scale(new THREE.Vector3().setScalar(WORLD_PER_MM));
      this.items.push({model,mesh:meshes.get(fid)!,local,fixed:!physics,level:1,
        box:region!,
        detail:[0,model.mm*local.getMaxScaleOnAxis()/96]});
    }
    if(this.items.length){
      const key=new THREE.DirectionalLight(0xfff3de,2.1);
      key.position.set(-.45,.85,.48);
      scene.add(key,new THREE.HemisphereLight(0xe2f6ff,0xdbc8ac,1.45));
    }
  }

  private async request(id:string,slot:Pool){
    this.loading++;
    const signal=slot.controller.signal;
    try{
      const {loadMaterials}=await import('./StudyMaterials');
      if(signal.aborted)return;
      const data=await loadMaterials(id,signal,true);
      if(signal.aborted)return data.dispose();
      const adapted=new Set<THREE.Material>();
      data.port.traverse(node=>{
        if(!(node instanceof THREE.Mesh))return;
        const mat:THREE.MeshStandardMaterial=node.material;
        if(adapted.has(mat))return;
        adapted.add(mat);
        const output=mat.onBeforeCompile;
        mat.onBeforeCompile=(shader,renderer)=>{
          output(shader,renderer);
          Object.assign(shader.uniforms,this.shared);
          shader.vertexShader='varying vec3 kitWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
            '#include <project_vertex>\nkitWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
          // 法線マップ込みの法線を世界へ戻し、本編と同じ部屋の明暗・水中の減衰・霞を適用。
          shader.fragmentShader='#define OCCLUDER_CUT\n#define PPP_WATER\n#define PPP_HOME\n#define BLOB_UP\nvarying vec3 kitWorld;\n'+
            LIGHTING_CHUNK+BAYER+OCCLUDER_CUT_CHUNK+
            shader.fragmentShader.replace('void main() {','void main() { if(pppOccluderCut(kitWorld)) discard;')
              .replace('#include <fog_fragment>',`vec4 wp=vec4(kitWorld,1.);
                gl_FragColor.rgb=pppWorldLit(vec3(0.),wp,inverseTransformDirection(normal,viewMatrix),gl_FragColor.rgb,0.,.8);`);
        };
      });
      slot.data=data;
    }catch(error){
      slot.failed=true;
      if(!signal.aborted)console.warn(id+' は頂点色で表示します',error);
    }finally{this.loading--;}
  }

  updateJoints(){
    for(const item of this.joints){
      const {joint,mesh,box}=item;
      if(item.rev===joint.revision)continue;
      item.rev=joint.revision;
      const g=mesh.geometry,p=g.getAttribute('position'),n=g.getAttribute('normal');
      joint.write(p.array,n.array);
      p.needsUpdate=n.needsUpdate=true;
      g.boundingSphere=null;
      g.boundingBox=null;
      if(box){box.min.set(...joint.box.min);box.max.set(...joint.box.max)}
    }
  }

  draw(view:ScaleView,editing:boolean,hidden:THREE.Mesh[],stand:boolean){
    if(!this.items.length)return;
    const now=performance.now();
    for(const item of this.items){
      const {model,mesh,box,local}=item;
      if(item.copy)item.copy.visible=false;
      if(!mesh.visible)continue;
      if(item.fixed&&!stand){mesh.visible=false;hidden.push(mesh);continue;}
      if(editing)continue;
      const bounds=this.worldBox.copy(box).applyMatrix4(mesh.matrix);
      if(SCALE.on&&!view.boxVisible(bounds))continue;
      item.level=SCALE.on?pickLevel(item.level,item.detail,view.pxAt(bounds.distanceToPoint(view.cam)),SCALE.bodyPx*SCALE.bias):0;
      if(item.level)continue;
      let slot=this.pool.get(model.id);
      if(!slot){
        if(this.loading>=2)continue;
        slot={controller:new AbortController(),used:now};
        this.pool.set(model.id,slot);
        void this.request(model.id,slot);
      }
      slot.used=now;
      if(!slot.data)continue;
      if(!item.copy){
        const group=item.copy=slot.data.port.clone();
        group.matrixAutoUpdate=false;
        const joint=group.children[1];
        joint.matrixAutoUpdate=false;
        this.scene.add(group);
      }
      const joint=item.copy.children[1];
      joint.matrix.copy(matrix(model.joint));
      joint.matrixWorldNeedsUpdate=true;
      item.copy.matrix.multiplyMatrices(mesh.matrix,local);
      item.copy.matrixWorldNeedsUpdate=true;
      item.copy.visible=true;
      mesh.visible=false;
      hidden.push(mesh);
    }
    for(const [id,slot] of this.pool){
      if(now-slot.used<(slot.failed?30000:2400))continue;
      for(const item of this.items)if(item.model.id===id){
        item.copy?.removeFromParent();
        item.copy=undefined;
      }
      slot.controller.abort();
      slot.data?.dispose();
      this.pool.delete(id);
    }
  }
}
