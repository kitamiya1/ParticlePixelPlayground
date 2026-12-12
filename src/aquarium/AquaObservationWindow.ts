// 観察窓。左上原点の1単位が低解像度の1画素。立体部品は独立して保持し、文字と水景を共用する。
import * as THREE from 'three';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { PixelPipeline } from '../render/PixelPipeline';
import { AquariumRenderer, triGeometry } from './AquariumRenderer';
import { hasGlyphs, pixelText, textWidth } from './AquaPixelFont';
import { buildObservationSdf, type WindowPart } from './AquaObservationSdf';

const W = 156, H = 184, UNIT = 0.02;
const ink = 0x091922, jade = 0x205559, foam = 0x96e3c9, ivory = 0xfff6d5, gold = 0xffbc60;
type Point = [number, number];
interface RecordView {
  name: string;
  generation: number;
  molts: number;
  hardness: number;
  nutrition: number;
  next: number | null;
}

class Plate {
  readonly mesh = new MeshBuilder();
  private offsetZ = 0;

  // 凸多角形の表面と面取り。縁の法線を変えて本編の照明で立体感を出す。
  face(points: Point[], z: number, color: number, grain = 0, nx = 0, ny = 0, slope = 0) {
    const m = this.mesh, start = m.vertexCount;
    points.forEach(([x, y], i) => m.vertex(x * UNIT, -y * UNIT, this.offsetZ + z - (i < 2 ? slope : 0),
      nx, ny, 1, color >> 16, (color >> 8) & 255, color & 255, 1, grain));
    for (let i = 2; i < points.length; i++) m.tri(start, start + i - 1, start + i, 0, 0, 1);
  }

  panel(x: number, y: number, w: number, h: number, z: number, color: number, cut = 0, bevel = 0, grain = 0) {
    if (!cut && !bevel) {
      this.face([[x,y],[x+w,y],[x+w,y+h],[x,y+h]], z, color, grain);
      return;
    }
    const rim = (d: number): Point[] => {
      const l = x + d, t = y + d, r = x + w - d, b = y + h - d;
      const c = Math.max(0, cut - d / 2);
      return [[l+c,t],[r-c,t],[r,t+c],[r,b-c],[r-c,b],[l+c,b],[l,b-c],[l,t+c]];
    };
    const inner = rim(bevel);
    this.face(inner, z, color, grain);
    if (!bevel) return;
    const outer = rim(0);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, angle = i * Math.PI / 4;
      this.face([outer[i], outer[j], inner[j], inner[i]], z, color, grain,
        1.4 * Math.sin(angle), 1.4 * Math.cos(angle), bevel * UNIT);
    }
  }

  // 1画素の刻印は光源へ傾け、地との段差を輪郭の閾値未満に保つ。
  private mark(x: number, y: number, w: number, color: number) {
    this.face([[x,y],[x+w,y],[x+w,y+1],[x,y+1]], 0.42, color, 0, 0, 0.95);
  }

  label(s: string, x: number, y: number, color = ivory) {
    pixelText(s, x, y, (l, t, w) => {
      this.panel(l, t + 1, w, 1, 0.4, ink);
      this.mark(l, t, w, color);
    });
  }

  icon(rows: string[], x: number, y: number, color: number) {
    rows.forEach((row, i) => {
      for (const run of row.matchAll(/#+/g)) this.mark(x + run.index, y + i, run[0].length, color);
    });
  }

  crab(x: number, y: number) {
    this.icon(['#.#.......#.#','###.#...#.###','.#..#####..#.','..#########..',
      '.###########.','#..#######..#','.##.......##.','#..#.....#..#'], x, y, gold);
  }

  pool() {
    this.panel(7, 25, 142, 60, 0.11, ink, 4);
    this.panel(9, 27, 138, 56, 0.14, 0x367871, 3, 1, 0.55);
    // 水面の光と、底砂に落ちる接地影
    this.face([[47,28],[78,28],[50,74],[28,74]], 0.16, 0x428c7e, 0.65);
    this.face([[83,28],[91,28],[68,74],[62,74]], 0.16, 0x4c9284, 0.55);
    this.face([[10,65],[50,61],[116,62],[146,67],[146,79],[143,82],[13,82],[10,79]], 0.18, 0x9f9c72, 1);
    this.panel(32, 65, 92, 12, 0.2, 0x485b45, 6, 0, 0.9);
    this.panel(44, 66, 68, 8, 0.21, 0x273b30, 4);
    for (const side of [1, -1]) {
      const at = (x: number) => side > 0 ? x : W - x;
      for (const [x, y, dx] of [[17,39,-5],[20,48,7],[26,55,6],[16,58,-4]]) {
        const top = y + (side < 0 ? 5 : 0);
        const tip: Point = [at(x + dx), top], base: Point = [at(x), 74];
        const mid = Math.floor((top + 74) / 2);
        this.face([tip, [at(x-3),mid], base], 0.23, 0x487837, 0.6);
        this.face([tip, [at(x+3),mid], base], 0.24, 0x94c356, 0.5);
      }
      for (const [x,y,r] of [[15,72,5],[24,75,4],[32,78,2],[44,80,1],[12,68,2]]) {
        this.panel(at(x)-r, y-r+1, r*2+1, r*2-1, 0.31, 0x81937c, r/2, Math.min(2,r-1), 1);
      }
      const bx = at(24), by = side > 0 ? 34 : 43;
      this.panel(bx, by, 5, 5, 0.27, foam, 1);
      this.panel(bx+1, by+1, 3, 3, 0.28, jade, 1);
      this.panel(bx+1, by+1, 1, 1, 0.29, ivory);
      this.panel(bx+5*side, by+7, 2, 2, 0.28, foam);
    }
  }

  private frame() {
    this.panel(1, 2, 155, 156, 0, 0x050e14, 10);
    this.panel(0, 0, 155, 156, 0.04, ink, 10);
    this.panel(1, 1, 153, 153, 0.08, 0x539e89, 9, 2, 0.7);
    this.panel(4, 4, 147, 147, 0.1, jade, 6, 1, 0.4);
    this.crab(12, 11);
    this.panel(129, 5, 21, 19, 0.25, ink, 4);
    this.panel(130, 6, 19, 16, 0.32, 0xce5430, 3, 2);
    this.icon(['##.....##','###...###','.###.###.','..#####..','...###...','..#####..','.###.###.','###...###','##.....##'], 135, 9, ivory);
    this.panel(7, 105, 142, 43, 0.22, ink, 4, 1);
  }

  private comparison(sdf: boolean) {
    this.panel(7, 160, 142, 24, 0.1, ink, 6, 1);
    for (const i of [0, 1]) {
      const active = sdf === (i === 1), x = 9 + 70*i;
      this.panel(x, 162, 68, 19, 0.26, active ? 0x39897c : jade, 4, 2);
      const label = i ? 'SDF' : 'メッシュ';
      this.label(label, x + Math.round((68 - textWidth(label))/2), 166, active ? ivory : foam);
      if (active) this.mark(x+8, 179, 52, gold);
    }
  }

  window(data: RecordView, tab: number, sdf: boolean) {
    if (!sdf) this.frame();
    const title = hasGlyphs(data.name) && textWidth(data.name) <= 98 ? data.name : 'カニ ' + data.generation + '世代';
    this.label(title, Math.round((W - textWidth(title)) / 2), 10);
    // 立体版の水景は殻の内側に沈めておく。
    this.offsetZ = sdf ? -0.14 : 0;
    this.pool();
    this.offsetZ = 0;
    this.comparison(sdf);
    for (let i = 0; i < 2; i++) {
      const x = 8 + i * 71, active = tab === i;
      if (!sdf) {
        this.panel(x, 86, 69, 21, 0.25, ink, 3);
        this.panel(x+1, active ? 86 : 88, 67, active ? 19 : 17, 0.35, active ? 0x36887c : jade, 3, 2);
      }
      this.label(i ? 'きろく' : 'からだ', x + 22, active ? 90 : 92, active ? ivory : foam);
      if (active) {
        this.face([[x+10,90],[x+17,95],[x+10,100]], 0.42, gold, 0, 0, 1);
        if (!sdf) this.mark(x+4, 103, 61, gold);
      }
    }
    const shell = ['...#####...','.##..#..##.','#..#.#.#..#','#..#.#.#..#','.#.#.#.#.#.','..#..#..#..','...#####...','...#...#...'];
    const leaf = ['.......###','....######','..######.#','.#####..##','.###..###.','.##.####..','.#.###....','#.........'];
    if (!tab) {
      if (!sdf) {
        this.icon(shell, 13, 114, gold);
        this.icon(leaf, 14, 132, 0xa9df74);
      }
      const row = (y: number, label: string, value: string, k: number, color: number) => {
        this.label(label, 28, y);
        this.label(value, 141 - textWidth(value), y);
        this.panel(75, y, 30, 9, 0.33, 0x254147, 2, 1);
        const fill = Math.round(28 * Math.min(1, Math.max(0, k)));
        if (fill) {
          this.panel(76, y+1, fill, 7, 0.41, color, fill > 3 ? 1 : 0, fill > 3 ? 1 : 0);
          this.mark(76, y+3, fill, color);
        }
      };
      row(113, 'こうら', data.hardness + '%', data.hardness / 100, gold);
      const amount = Math.floor(data.nutrition), progress = data.next ? data.nutrition / data.next : 1;
      const value = data.next ? amount + '/' + data.next : String(amount);
      row(131, 'えいよう', textWidth(value) <= 35 ? value : Math.floor(Math.min(1, progress) * 100) + '%', progress, 0x9fd562);
    } else {
      if (!sdf) {
        this.icon(['....###....','....#.#....','....###....','.....#.....','..#######..','..#.....#..','.###...###.','.#.#...#.#.','.###...###.'], 13, 113, foam);
        this.icon(shell, 13, 132, gold);
      }
      this.label('世代', 28, 113);
      this.label('脱皮', 28, 131);
      this.label(String(data.generation), 141 - textWidth(String(data.generation)), 113);
      this.label(data.molts + '回', 141 - textWidth(data.molts + '回'), 131);
    }
  }
}

/** 比較ページ専用。開いた時の本編の姿勢をそのまま投影し、操作があるまで描画を休む。 */
export class ObservationWindow {
  private readonly pipeline = new PixelPipeline();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-2*UNIT, (W+2)*UNIT, 2*UNIT, -(H+2)*UNIT, 0.01, 20);
  private readonly zero = new THREE.Vector2();
  private readonly canvas: HTMLCanvasElement;
  private open = false;
  private first = true;
  private tab = 0;
  private sdf = document.body.hasAttribute('data-mesh-ui') || new URLSearchParams(location.search).get('meshui') === 'sdf';
  private readonly parts = new Map<WindowPart, THREE.Mesh>();
  private dirty = true;
  private x = 0;
  private y = 0;
  private scale = 1;
  private resized = false;
  private prev: boolean[] = [];
  private held = false;
  private safe = [0,0,0,0];

  constructor(private readonly view: AquariumRenderer, private readonly read: () => RecordView,
    private readonly release: () => void, private readonly blocked: () => boolean) {
    this.canvas = view.renderer.domElement;
    this.pipeline.post.defines = { TRANSPARENT_SKY: '' };
    this.pipeline.blit.transparent = true;
    this.camera.position.z = 8;
    this.canvas.addEventListener('webglcontextrestored', () => { this.dirty = this.resized = true; });
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || (!this.open && (e.code !== 'KeyK' || this.blocked()))) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyK') this.toggle();
      else if (e.code === 'KeyM') this.setSdf(!this.sdf);
      else if (e.code === 'ArrowLeft') this.select(0);
      else if (e.code === 'ArrowRight') this.select(1);
    }, true);
    window.addEventListener('pointerdown', e => {
      if (e.target !== this.canvas || e.button !== 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) * this.canvas.width / rect.width - this.x) / this.scale;
      const y = ((e.clientY - rect.top) * this.canvas.height / rect.height - this.y) / this.scale;
      if (!this.open && (x < 0 || y < 0 || x >= 26 || y >= 26 || this.blocked())) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!this.open || (x >= 126 && x <= W && y >= 0 && y <= 27)) this.toggle();
      else if (x >= 6 && x < W-6 && y >= 84 && y < 108) this.select(x < W/2 ? 0 : 1);
      else if (x >= 7 && x < W-7 && y >= 160 && y < H) this.setSdf(x >= W/2);
    }, true);
    window.addEventListener('wheel', e => {
      if (this.open) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true, passive: false });
  }

  setInsets(insets: number[]) { this.safe = insets; this.resized = true; }

  private toggle() {
    this.open = !this.open;
    this.dirty = true;
    this.release();
    document.body.classList.toggle('observing', this.open);
  }

  private select(tab: number) {
    if (this.tab !== tab) { this.tab = tab; this.dirty = true; }
  }

  private setSdf(sdf: boolean) {
    if (sdf !== this.sdf) { this.sdf = sdf; this.dirty = true; }
  }

  // 4種類まで。必要になった時だけ生成し、開閉・タブ切り替え・画面回転をまたいで使う。
  private addPart(key: WindowPart) {
    let mesh = this.parts.get(key);
    if (!mesh) {
      mesh = this.view.observationMesh(triGeometry(buildObservationSdf(key, UNIT)));
      this.parts.set(key, mesh);
    }
    this.scene.add(mesh);
  }

  /** 通常の入力へ戻す前に、閉じたパッドのボタンが離されるのを待つ。 */
  paused() {
    const pad = [...(navigator.getGamepads?.() ?? [])].find(p => p?.connected);
    const down = pad?.buttons.slice(0, 16).map(b => b.pressed) ?? [];
    const axis = pad?.axes[0] ?? 0;
    down[16] = axis < -0.6;
    down[17] = axis > 0.6;
    const pressed = (i: number) => down[i] && !this.prev[i];
    if (!this.held && !this.first && (this.open || !this.blocked())) {
      if (pressed(9) || (this.open && pressed(1))) {
        this.toggle();
        this.held = !this.open;
      } else if (this.open) {
        if (pressed(2)) this.setSdf(!this.sdf);
        if (pressed(14) || pressed(16)) this.select(0);
        if (pressed(15) || pressed(17)) this.select(1);
      }
    }
    if (!down.some(Boolean)) this.held = false;
    this.prev = down;
    return this.open || this.held;
  }

  redrawPaused(renderWorld: () => void) {
    if (!this.dirty && !this.resized) return;
    // タブ切り替え時は本編の後処理済みの絵も再利用。左右比較中は片側しか残らない。
    const p = this.view.pipeline;
    if (!this.resized && p.lowPost && p.postRt && this.view.compareStats.length === 1) {
      this.view.renderer.render(p.blitScene, p.postCam);
    } else renderWorld();
    this.draw();
  }

  private portrait() {
    const crab = this.view.observationMesh();
    const { tri } = this.view.crabPose();
    const bones: THREE.Matrix4[] = crab.material.uniforms.uBones.value;
    // ボーンは胴体の座標。正面寄りに回した後の外接範囲で合わせると、成長後も鋏が切れない。
    crab.rotation.set(0.5, -0.32, 0);
    crab.updateMatrix();
    const bounds = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < tri.vertexCount; i++) {
      const b = tri.bone![i];
      if (this.view.crabMiss & (1 << b)) continue;
      v.fromArray(tri.pos, 3*i).applyMatrix4(bones[b]).applyMatrix4(crab.matrix);
      bounds.expandByPoint(v);
    }
    const size = bounds.getSize(v);
    const scale = UNIT * Math.min(111 / size.x, 51 / size.y);
    crab.scale.setScalar(scale);
    crab.position.set(W/2 * UNIT, -55 * UNIT, 2).addScaledVector(bounds.getCenter(v), -scale);
    return crab;
  }

  private bake() {
    const p = this.pipeline, r = this.view.renderer, plate = new Plate();
    const w = this.open ? W : 26, h = this.open ? H : 26;
    p.ensureSize(w, h, 1);
    this.camera.right = (w+2) * UNIT;
    this.camera.bottom = -(h+2) * UNIT;
    this.camera.updateProjectionMatrix();
    if (this.open) {
      if (this.sdf) {
        this.addPart('frame');
        this.addPart(this.tab ? 'record' : 'body');
      }
      plate.window(this.read(), this.tab, this.sdf);
    } else if (this.sdf) this.addPart('launcher');
    else {
      plate.panel(0, 0, 26, 26, 0.1, ink, 6);
      plate.panel(1, 1, 24, 23, 0.2, jade, 5, 2);
      plate.crab(6, 8);
    }
    const frame = plate.mesh.indexCount ? this.view.observationMesh(triGeometry(plate.mesh.finish())) : null;
    const crab = this.open ? this.portrait() : null;
    if (frame) this.scene.add(frame);
    if (crab) this.scene.add(crab);
    // 1:1 の後処理結果だけを保持する。カニのジオメトリは本編が所有。
    for (const key of ['uGradeOn', 'uGrade', 'uTint', 'uBloom']) {
      p.post.uniforms[key].value = this.view.pipeline.post.uniforms[key].value;
    }
    p.renderScene(r, this.scene, this.camera);
    p.composite(r, this.view.postS, this.camera, this.zero, p.lowPostTarget(), true);
    r.setRenderTarget(null);
    this.scene.clear();
    frame?.geometry.dispose();
    frame?.material.dispose();
    crab?.material.dispose();
    this.dirty = false;
  }

  draw() {
    if (this.first) { this.first = false; this.toggle(); }
    if (this.dirty) this.bake();
    const p = this.pipeline, r = this.view.renderer, dpr = r.getPixelRatio();
    this.resized = false;
    const cw = this.canvas.width, ch = this.canvas.height;
    const [top,right,bottom,left] = this.safe.map(n => n * dpr);
    const w = cw - left - right, h = ch - top - bottom;
    const landscape = w > h;
    const fit = Math.min(w / p.lowW, h / p.lowH);
    const limit = landscape && this.open ? Math.max(2*dpr, w * 0.42 / p.lowW) : fit;
    const s = this.scale = Math.min(this.view.pipeline.scale, fit, Math.max(2, Math.floor(Math.min(fit, limit))));
    const width = p.lowW*s, height = p.lowH*s;
    const x = Math.round(left + (landscape || !this.open ? Math.min(14*dpr, (w-width)/2) : (w-width)/2));
    const y = Math.round(top + (landscape || !this.open ? (h-height)/2 : Math.min(36*dpr, Math.max(0, h*0.43-height))));
    this.x = x + 2*s;
    this.y = y + 2*s;
    const u = p.blit.uniforms;
    u.tPost.value = p.postRt!.texture;
    u.uScale.value = s;
    u.uLowRes.value.set(p.lowW, p.lowH);
    u.uCanvasLow.value.set(p.lowW, p.lowH);
    u.uOffset.value.set(-x/s, -(ch-y-height)/s);
    r.setViewport(x/dpr, (ch-y-height)/dpr, width/dpr, height/dpr);
    r.render(p.blitScene, p.postCam);
    r.setViewport(0, 0, cw/dpr, ch/dpr);
  }
}
