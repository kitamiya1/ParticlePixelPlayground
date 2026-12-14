import * as THREE from 'three';
import { mulberry32 } from '../core/math';
import { METHOD_NAME, RENDER_METHODS } from '../settings';
import { createParticleMaterial, type SharedUniforms } from '../render/ParticleMaterial';
import { LIGHTING_CHUNK, BAYER, OCCLUDER_CUT_CHUNK } from '../render/shaders';
import type { SplatPointSet } from '../render/shared/PointSet';
import type { DevParams } from '../dev/DevParams';

/** 比較対象は不透明な地形。動く生物・水草・透明物は共通描画。標準Fは従来の経路そのもの。 */
export const COMPARE = { method: 5, split: 0, right: 0, siltRight: 0, spacing: 0.12, maxSamples: 60000, lockQuality: 1 };
export const methodName = (n: number) => METHOD_NAME[RENDER_METHODS[n] ?? 'hybrid'];
export function registerCompare(P: DevParams) {
  const cat = '描画方式の比較', options = RENDER_METHODS.map((_, i) => [i, methodName(i)] as const);
  P.bind(COMPARE, 'compare', {
    method: { cat, label: '単独・左の方式', kind: 'enum', options },
    split: { cat, label: '左右比較', kind: 'bool', desc: '同じ全画面視野を中央で分割。物理・生き物・砂煙りの更新は1回' },
    right: { cat, label: '右の方式', kind: 'enum', options },
    siltRight: { cat, label: '右の砂煙り', kind: 'enum', options: [[0,'ディザ'],[1,'半透明'],[2,'微粒子'],[3,'床沿い'],[4,'局所ボリューム'],[5,'複合']] },
    spacing: { cat, label: '地形のサンプル間隔', min: 0.07, max: 0.3, step: 0.01, unit: 'm', desc: 'A〜D共通。細かくすると変換時間と描画負荷が増える。上限は「区画の点数上限」で調整' },
    maxSamples: { cat, label: '区画の点数上限', min: 4000, max: 100000, step: 1000, unit: '点', desc: '上限に達する区画は粒が粗くなる。スマホでは12000〜24000から比較' },
    lockQuality: { cat, label: '比較時の自動画質を固定', kind: 'bool', desc: '方式Fの単独表示以外では自動画質を止め、同じ解像度・LODで比較する' },
  });
}

const vertex = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iNormal;
attribute vec3 iColor;
attribute float iSize;
attribute float iSun;
uniform float uMethod;
${LIGHTING_CHUNK}
varying vec3 vColor;
varying vec2 vQ;
varying vec3 vCompareWorld;
void main() {
  vec4 wp = modelMatrix * vec4(iPos, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * iNormal);
  vColor = pppWorldLit(iPos, wp, n, iColor, 0.0, iSun);
  vec3 offset;
  if (uMethod > 2.5) {
    offset = position * iSize;
    vColor *= 0.85 + 0.15 * max(normal.y, 0.0);
  } else {
    vec3 T, B;
    if (uMethod < 0.5) {
      T = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
      B = vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
    } else {
      T = normalize(cross(abs(n.y) > 0.95 ? vec3(0,0,1) : vec3(0,1,0), n));
      B = cross(n,T);
    }
    offset = (T * position.x + B * position.y) * iSize;
  }
  vQ = position.xy * 2.0;
  vCompareWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp.xyz + offset, 1.0);
}`;
const fragment = /* glsl */ `
uniform float uMethod;
varying vec3 vColor;
varying vec2 vQ;
varying vec3 vCompareWorld;
${BAYER}
${OCCLUDER_CUT_CHUNK}
void main() {
  if (pppOccluderCut(vCompareWorld)) discard;
  if (uMethod > 1.5 && uMethod < 2.5 && dot(vQ,vQ) > 1.0) discard;
  gl_FragColor = vec4(vColor,1.0);
}`;

interface Entry {
  source: THREE.Mesh;
  key: string;
  set: SplatPointSet;
  views: Map<number, THREE.Mesh | THREE.Points>;
  sparkKey?: string;
  spark?: import('@sparkjsdev/spark').SplatMesh;
  attr?: THREE.DataTexture;
  used: number;
}

export class AquaRenderCompare {
  readonly scene = new THREE.Scene();
  readonly stats = { converted: 0, samples: 0, buildMs: 0, ready: true, error: '' };
  private entries = new Map<THREE.Mesh, Entry>();
  private materials = new Map<number, THREE.ShaderMaterial>();
  private frame = 0;
  private sparkModule: typeof import('@sparkjsdev/spark') | null = null;
  private packModule: typeof import('../render/splat/SplatData') | null = null;
  private spark: import('@sparkjsdev/spark').SparkRenderer | null = null;
  private loading = false;
  private sparkWanted = false;
  private readonly viewU = { value: new THREE.Matrix4() };
  private readonly camU = { value: new THREE.Vector3() };
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();

  constructor(private uniforms: Record<string, THREE.IUniform>) {}
  get busy() { return this.sparkWanted && !!this.spark && (this.spark.sorting || this.spark.sortDirty); }

  begin(methods: number[]) {
    // 通常描画に戻る最初のフレームでは既存の変換資源を解放する。
    if (methods.length===1 && methods[0]>=4 && !this.entries.size && !this.spark && !this.sparkWanted) return;
    this.frame++;
    this.sparkWanted = methods.includes(1);
    if (!this.sparkWanted && this.spark) {
      for (const e of this.entries.values()) { e.spark?.dispose(); e.spark = undefined; e.attr?.dispose(); e.attr = undefined; }
      this.spark.dispose(); this.spark = null;
    }
    // 非選択の方式は描画・並べ替えをしない。変換資源も通常Fへ戻れば解放。
    for (const [src, e] of this.entries) if (methods.every(m => m >= 4) || this.frame - e.used > 120) {
      this.disposeEntry(e); this.entries.delete(src);
    }
    this.stats.buildMs = 0;
  }

  private disposeEntry(e: Entry) {
    for (const v of e.views.values()) v.geometry.dispose();
    e.spark?.dispose(); e.attr?.dispose();
  }

  private readonly noChange = () => {};

  /** AquaScale適用後の可視地形だけ。元のシーンは戻り値で必ず復元する。 */
  prepare(method: number, source: THREE.Scene, renderer: THREE.WebGLRenderer, camera: THREE.Camera): () => void {
    if (this.scene.children.length) this.scene.clear();
    this.stats.converted = this.stats.samples = 0;
    this.stats.ready = true;
    if (method >= 4) return this.noChange;
    if (method === 1 && !this.sparkModule) {
      this.stats.ready = false;
      if (!this.loading && !this.stats.error) {
        this.loading = true;
        void Promise.all([import('@sparkjsdev/spark'), import('../render/splat/SplatData')]).then(([spark, pack]) => {
          this.sparkModule = spark; this.packModule = pack;
        }).catch(e => { this.stats.error = String(e); }).finally(() => { this.loading = false; });
      }
      return () => {};
    }
    if (method === 1 && !this.spark) {
      this.spark = new this.sparkModule!.SparkRenderer({ renderer, enableLod: false, depthTest: true, depthWrite: true, premultipliedAlpha: true });
      // PixelPipelineは共通シェーダーの出力値をそのまま受ける。SparkのRT向け線形化を重ねない。
      const frag = this.spark.material.fragmentShader;
      if (!frag.includes('if (encodeLinear)')) throw new Error('Sparkの色空間出力が変わりました');
      this.spark.material.fragmentShader = frag.replace('if (encodeLinear)', 'if (false)');
      this.spark.material.needsUpdate = true;
    }
    if (method === 1) this.scene.add(this.spark!);
    this.viewU.value.copy(camera.matrixWorldInverse);
    this.camU.value.setFromMatrixPosition(camera.matrixWorld);
    const shadeKey = method === 1 ? JSON.stringify(Object.values(this.uniforms).map(u => u.value)) + camera.matrixWorld.elements.join() : "";
    const hidden: THREE.Mesh[] = [];
    const t0 = performance.now();
    source.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    source.traverseVisible(obj => {
      const mesh = obj as THREE.Mesh, mat = mesh.material as THREE.ShaderMaterial;
      // 生物・動く小物・特殊発光・カメラ用透過を各方式共通に保つ。
      if (!mesh.isMesh || mesh.userData.compareCommon || (mesh as THREE.InstancedMesh).isInstancedMesh || !mat?.isShaderMaterial || mat.defines.USE_BONES !== undefined || mat.defines.WORM !== undefined || mat.defines.CUTAWAY !== undefined || !mesh.geometry.getAttribute('aMisc') || !mat.fragmentShader.includes('pppWorldLit')) return;
      if (mesh.frustumCulled && !this.frustum.intersectsObject(mesh)) return;
      const g = mesh.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute;
      const key = `${g.id}:${Object.values(g.attributes).map(a => (a as THREE.BufferAttribute).version).join(',')}:${g.index?.version}:${g.drawRange.start}:${g.drawRange.count}:${COMPARE.spacing}:${COMPARE.maxSamples}`;
      let e = this.entries.get(mesh);
      if (!e || e.key !== key) {
        if (e) this.disposeEntry(e);
        e = { source: mesh, key, set: sample(g, COMPARE.spacing), views: new Map(), used: this.frame };
        this.entries.set(mesh, e);
      }
      if (!pos.count || !e.set.count) return;
      e.used = this.frame;
      if (method === 1) {
        if (!e.spark) this.makeSplat(e);
        e.spark!.matrix.copy(mesh.matrixWorld); e.spark!.matrixWorldNeedsUpdate = true;
        const sk = shadeKey + mesh.matrixWorld.elements.join() + JSON.stringify([mat.uniforms.uCutTo?.value, mat.uniforms.uCutRange?.value]);
        if (e.sparkKey !== sk) { e.spark!.updateVersion(); e.sparkKey = sk; }
        this.scene.add(e.spark!);
      } else {
        let v = e.views.get(method);
        if (!v) { v = method === 0 ? new THREE.Points(pointGeometry(e.set), this.material(method)) : new THREE.Mesh(primitive(e.set, method), this.material(method)); v.matrixAutoUpdate = false; v.frustumCulled = false;
          v.onBeforeRender = () => {
            const material = v!.material as THREE.ShaderMaterial;
            material.uniforms.uCutTo.value.copy(mat.uniforms.uCutTo?.value ?? new THREE.Vector3());
            material.uniforms.uCutRange.value.copy(mat.uniforms.uCutRange?.value ?? new THREE.Vector4());
            material.uniformsNeedUpdate = true;
          };
          e.views.set(method,v); }
        v.matrix.copy(mesh.matrixWorld); v.matrixWorldNeedsUpdate = true; this.scene.add(v);
      }
      hidden.push(mesh); this.stats.converted++; this.stats.samples += e.set.count;
    });
    // traverseVisible中に親を隠すと子を飛ばすため最後に隠す。
    for (const m of hidden) m.visible = false;
    this.stats.buildMs = performance.now() - t0;
    return () => { for (const m of hidden) m.visible = true; };
  }

  private material(method: number) {
    let m = this.materials.get(method);
    if (!m) {
      m = method === 0 ? createParticleMaterial(this.uniforms as SharedUniforms, { receiveBlob: true }) : new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: { ...this.uniforms, uMethod: { value: method }, uReceiveBlob: { value: 1 } }, defines: { PPP_WATER: '', BLOB_UP: '' }, side: THREE.DoubleSide });
      m.defines.PPP_WATER = ""; m.defines.BLOB_UP = ""; m.defines.OCCLUDER_CUT = "";
      m.uniforms.uCutTo = { value: new THREE.Vector3() }; m.uniforms.uCutRange = { value: new THREE.Vector4() };
      if (method === 0) {
        m.vertexShader = 'varying vec3 vCompareWorld;\n' + m.vertexShader.replace('  vec4 mv = viewMatrix * wp;', '  vCompareWorld = wp.xyz;\n  vec4 mv = viewMatrix * wp;');
        m.fragmentShader = 'varying vec3 vCompareWorld;\n' + m.fragmentShader.replace('void main() {', `${OCCLUDER_CUT_CHUNK}\nvoid main() {\n  if (pppOccluderCut(vCompareWorld)) discard;`);
      }
      this.materials.set(method,m);
    }
    return m;
  }

  private makeSplat(e: Entry) {
    const { dyno, SplatMesh } = this.sparkModule!, pack = this.packModule!;
    e.attr = pack.attrTexture(e.set);
    const sourceUniforms = (e.source.material as THREE.ShaderMaterial).uniforms;
    const uniforms = { ...this.uniforms, uCutTo:sourceUniforms.uCutTo ?? {value:new THREE.Vector3()}, uCutRange:sourceUniforms.uCutRange ?? {value:new THREE.Vector4()}, viewMatrix: this.viewU, cameraPosition: this.camU, uReceiveBlob: { value: 1 }, aquaAttr: { value: e.attr } };
    // 島専用SplatShadeの代わりに、水槽と同じ LIGHTING_CHUNK をSparkの生成段へ渡す。
    const modifier = dyno.dynoBlock({ gsplat: dyno.Gsplat }, { gsplat: dyno.Gsplat }, ({ gsplat }) => {
      const shade = new dyno.Dyno({ inTypes: { gsplat: dyno.Gsplat }, outTypes: { gsplat: dyno.Gsplat }, inputs: { gsplat },
        generate: ({ inputs, outputs }) => ({
          globals: [`#define PPP_WATER\n#define BLOB_UP\n#define OCCLUDER_CUT\nuniform mat4 viewMatrix;\nuniform vec3 cameraPosition;\nuniform sampler2D aquaAttr;\n${LIGHTING_CHUNK}\n${BAYER}\n${OCCLUDER_CUT_CHUNK}`], uniforms,
          statements: [`${outputs.gsplat} = ${inputs.gsplat};`, `{
            vec4 aq = ${outputs.gsplat}.quaternion;
            vec3 an = vec3(0,0,1) + 2.0 * cross(aq.xyz, cross(aq.xyz, vec3(0,0,1)) + aq.w * vec3(0,0,1));
            vec4 ap = vec4(${outputs.gsplat}.center, 1.0);
            int ai = ${outputs.gsplat}.index;
            float sun = texelFetch(aquaAttr, ivec2(ai % ${pack.ATTR_TEX_WIDTH}, ai / ${pack.ATTR_TEX_WIDTH}), 0).r;
            ${outputs.gsplat}.rgba.rgb = pppWorldLit(ap.xyz, ap, an, ${outputs.gsplat}.rgba.rgb, 0.0, sun);
            ${outputs.gsplat}.scales.z *= 0.2;
            if (pppOccluderCut(ap.xyz)) ${outputs.gsplat}.rgba.a = 0.0;
          }`],
        }),
      });
      return { gsplat: shade.outputs.gsplat };
    });
    e.spark = new SplatMesh({ packedSplats: pack.packPointSet(e.set), worldModifier: modifier });
    e.spark.matrixAutoUpdate = false; e.spark.raycastable = false;
  }
}

/** 面積比例・固定乱数で表面を採る。A〜Dは同じ点・色・法線・日照から作る。 */
function sample(g: THREE.BufferGeometry, spacing: number): SplatPointSet {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('aColor'), misc = g.getAttribute('aMisc');
  const index = g.index, count = index?.count ?? p.count;
  const start = g.drawRange.start, end = Math.min(count, start + g.drawRange.count);
  const triangles: { a:number; b:number; c:number; area:number }[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  let area = 0;
  for (let i = start; i + 2 < end; i += 3) {
    const ia = index ? index.getX(i) : i, ib = index ? index.getX(i+1) : i+1, ic = index ? index.getX(i+2) : i+2;
    a.fromBufferAttribute(p,ia); b.fromBufferAttribute(p,ib).sub(a); d.fromBufferAttribute(p,ic).sub(a);
    area += b.cross(d).length() * 0.5; triangles.push({ a:ia, b:ib, c:ic, area });
  }
  const size = Math.max(spacing, Math.sqrt(area / COMPARE.maxSamples)), num = Math.min(COMPARE.maxSamples, Math.ceil(area / (size * size)));
  const set: SplatPointSet = { count:num, pos:new Float32Array(num*3), nrm:new Float32Array(num*3), col:new Uint8Array(num*3), sun:new Float32Array(num), wind:new Float32Array(num), size:new Float32Array(num) };
  const random = mulberry32(73); let ti = 0;
  for (let i = 0; i < num; i++) {
    const target = (i + random()) / num * area;
    while (ti + 1 < triangles.length && triangles[ti].area < target) ti++;
    const t = triangles[ti], r = Math.sqrt(random()), v = random(), weights = [1-r,r*(1-v),r*v], ids = [t.a,t.b,t.c];
    for (let k = 0; k < 3; k++) {
      set.pos[i*3+k] = ids.reduce((s,id,j) => s+p.getComponent(id,k)*weights[j],0);
      set.nrm[i*3+k] = ids.reduce((s,id,j) => s+n.getComponent(id,k)*weights[j],0);
      set.col[i*3+k] = Math.round(ids.reduce((s,id,j) => s+c.getComponent(id,k)*weights[j],0)*255);
    }
    set.sun[i] = ids.reduce((s,id,j) => s+misc.getX(id)*weights[j],0);
    set.size[i] = size * 2.2;
  }
  return set;
}

function primitive(set: SplatPointSet, method: number) {
  if (method === 3) {
    const seen = new Set<string>(), keep: number[] = [], snapped: number[] = [];
    for (let i=0;i<set.count;i++) {
      const size=set.size[i]*0.65;
      const xyz=[0,1,2].map(k=>Math.floor(set.pos[i*3+k]/size));
      const key=xyz.join(','); if(seen.has(key)) continue;
      seen.add(key); keep.push(i); snapped.push(...xyz.map(v=>(v+0.5)*size));
    }
    const take = (a:Float32Array, stride:number) => new Float32Array(keep.flatMap(i=>Array.from(a.subarray(i*stride,(i+1)*stride))));
    set={count:keep.length,pos:new Float32Array(snapped),nrm:take(set.nrm,3),col:new Uint8Array(keep.flatMap(i=>Array.from(set.col.subarray(i*3,i*3+3)))),size:take(set.size,1),sun:take(set.sun,1),wind:take(set.wind,1)};
  }
  const base = method === 3 ? new THREE.BoxGeometry(0.65,0.65,0.65) : new THREE.PlaneGeometry(1,1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index; for (const [k,v] of Object.entries(base.attributes)) g.setAttribute(k,v);
  for (const [name, arr, size, norm] of [ ['iPos',set.pos,3,false], ['iNormal',set.nrm,3,false], ['iColor',set.col,3,true], ['iSize',set.size,1,false], ['iSun',set.sun,1,false] ] as const)
    g.setAttribute(name, new THREE.InstancedBufferAttribute(arr,size,norm));
  g.instanceCount = set.count;
  return g;
}

function pointGeometry(set: SplatPointSet) {
  const g = new THREE.BufferGeometry(), misc = new Float32Array(set.count * 3);
  for (let i=0;i<set.count;i++) { misc[i*3]=set.size[i]; misc[i*3+2]=set.sun[i]; }
  g.setAttribute('position',new THREE.BufferAttribute(set.pos,3));
  g.setAttribute('normal',new THREE.BufferAttribute(set.nrm,3));
  g.setAttribute('aColor',new THREE.BufferAttribute(set.col,3,true));
  g.setAttribute('aMisc',new THREE.BufferAttribute(misc,3));
  return g;
}
