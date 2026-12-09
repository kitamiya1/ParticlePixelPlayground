import { clamp } from '../core/math';
import type { Input } from '../game/Input';
import type { CameraPose } from './AquaCamera';
import { boxCenter, type BoxLike, type V3 } from './AquaField';
import { ROOM } from './AquariumStand';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';

export type CreativeMode = 'crab' | 'camera';
export interface Destination { label: string; point: V3; target?: V3 }

// The crab controller also measures clearance at the centre of its collision sphere.
export class AquaCreative {
  mode: CreativeMode | null = null;
  speed = 12;
  collision = true;
  readonly pose: CameraPose = { pos: [0, 0, 0], target: [0, 0, -1], fov: 55 };
  private eye: V3 = [0, 0, 0];
  private yaw = 0;
  private pitch = 0;
  private fallback: V3 = [0, 0, 0];

  constructor(private readonly world: AquariumWorld, private readonly crab: CrabController) {}

  get centre(): V3 { return [this.crab.x, this.crab.y + this.crab.radius, this.crab.z]; }

  start(mode: CreativeMode, from: CameraPose) {
    if (mode === this.mode) return;
    if (!this.mode) this.fallback = this.centre;
    this.eye = [...from.pos];
    this.lookAt(from.pos, from.target);
    this.mode = mode;
    if (mode === 'crab' && this.collision) this.placeCrab(this.safe(this.centre) ?? this.fallback);
    this.updatePose();
  }

  stop() {
    const p = this.safe(this.centre) ?? this.safe(this.fallback);
    if (!p) return false;
    this.crab.teleport(p[0], p[2], p[1] - this.crab.radius);
    this.mode = null;
    return true;
  }

  setCollision(on: boolean) {
    this.collision = on;
    if (on && this.mode === 'crab') {
      const p = this.safe(this.centre) ?? this.safe(this.fallback);
      if (!p) {
        this.collision = false;
        return;
      }
      this.placeCrab(p);
      this.updatePose();
    }
  }

  go(point: V3, target?: V3) {
    if (!this.mode || !point.every(Number.isFinite)) return false;
    if (this.mode === 'crab') {
      const p = this.collision ? this.safe(point) : this.bounded(point, this.crab.radius);
      if (!p) return false;
      if (target) this.lookAt(p, target);
      this.placeCrab(p);
    } else {
      this.eye = [...point];
      if (target) this.lookAt(point, target);
    }
    this.updatePose();
    return true;
  }

  goToObject(box: BoxLike, direction: V3) {
    const t = boxCenter(box);
    const n = Math.hypot(direction[0], direction[2]);
    const x = n > 1e-4 ? direction[0] / n : 0;
    const z = n > 1e-4 ? direction[2] / n : 1;
    // Approach the selected bounds from the field editor's viewing side.
    const edge = Math.min(
      Math.abs(x) > 1e-4 ? (box.max[0] - t[0]) / Math.abs(x) : Infinity,
      Math.abs(z) > 1e-4 ? (box.max[2] - t[2]) / Math.abs(z) : Infinity,
    );
    const d = edge + this.crab.radius + .75;
    return this.go([t[0] + x * d, t[1], t[2] + z * d], t);
  }

  step(dt: number, input: Input) {
    this.yaw -= input.dragDX * .006;
    this.pitch = clamp(this.pitch - input.dragDY * .006, -1.5, 1.5);
    this.speed = clamp(this.speed * Math.exp(-input.wheel * .12), 1, 90);
    const move = input.moveAxis();
    const lift = Number(input.isJumpHeld()) - Number(input.isRunning());
    const step = dt * this.speed / Math.max(1, Math.hypot(move.x, lift, move.y));
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const d: V3 = [(move.y * s - move.x * c) * step, lift * step, (move.y * c + move.x * s) * step];
    if (this.mode === 'camera') {
      this.eye = this.eye.map((v, i) => v + d[i]) as V3;
    } else if (d.some(v => v !== 0)) {
      let p = this.centre;
      const r = this.crab.radius;
      const count = this.collision ? Math.max(1, Math.ceil(Math.hypot(...d) / Math.max(.04, r * .4))) : 1;
      // Small steps and per-axis checks prevent tunnelling and allow sliding along solids.
      for (let j = 0; j < count; j++) for (const i of [0, 1, 2]) {
        if (!d[i]) continue;
        const next: V3 = [...p];
        next[i] += d[i] / count;
        const q = this.bounded(next, r);
        if (!this.collision || this.clear(q, r - .005)) p = q;
      }
      this.placeCrab(p);
    }
    this.updatePose();
  }

  private bounded(p: V3, r: number): V3 {
    return [
      clamp(p[0], ROOM.minX + r, ROOM.maxX - r),
      clamp(p[1], ROOM.minY + r, ROOM.ceilY - r),
      clamp(p[2], ROOM.minZ + r, ROOM.maxZ - r),
    ];
  }

  private clear(p: V3, r: number) {
    return this.world.contactSolid(...p, r + .1) >= r;
  }

  private safe(at: V3): V3 | null {
    const r = this.crab.radius, p = this.bounded(at, r);
    if (this.clear(p, r - .005)) return p;
    // Search nearby space before falling back to the entry point.
    for (let d = Math.max(.12, r * .5); d <= 8; d *= 1.3) {
      for (const y of [0, .6, -.6, 1, -1]) {
        const ring = d * Math.sqrt(1 - y * y);
        for (let i = 0; i < (ring ? 12 : 1); i++) {
          const a = i * Math.PI / 6;
          const q = this.bounded([p[0] + Math.cos(a) * ring, p[1] + y * d, p[2] + Math.sin(a) * ring], r);
          if (this.clear(q, r)) return q;
        }
      }
    }
    return null;
  }

  private placeCrab(p: V3) {
    this.crab.teleport(p[0], p[2], p[1] - this.crab.radius);
    this.crab.heading = this.yaw;
  }

  private lookAt(p: V3, t: V3) {
    const [x, y, z] = t.map((v, i) => v - p[i]);
    if (Math.hypot(x, y, z) < 1e-4) return;
    this.yaw = Math.atan2(x, z);
    this.pitch = clamp(Math.atan2(y, Math.hypot(x, z)), -1.5, 1.5);
  }

  private updatePose() {
    const c = Math.cos(this.pitch);
    const dir: V3 = [Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c];
    let p = this.eye;
    if (this.mode === 'crab') {
      const centre = this.centre;
      p = centre;
      // Keep the camera outside solids when the crab flies with collision enabled.
      for (let d = .12; d <= 3.4; d += .12) {
        const next = centre.map((v, i) => v - dir[i] * d) as V3;
        if (this.collision && !this.clear(next, .075)) break;
        p = next;
      }
    }
    this.pose.pos = p;
    this.pose.target = p.map((v, i) => v + dir[i] * 4) as V3;
  }
}

export class CreativeBoard {
  private root?: HTMLElement;

  constructor(private readonly mode: AquaCreative, private readonly actions: {
    start(mode: CreativeMode): boolean;
    stop(): void;
    go(point: V3, target?: V3): void;
    destinations: Destination[];
    showLights(visible: boolean): void;
  }) {}

  mount(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
      <p class="db-note">開始すると、このページで通常プレイに戻ったあともセーブを保護します。保存を再開するにはページを開き直してください。</p>
      <div class="db-bar"><button data-crab>カニの自由飛行</button><button data-camera>フリーカメラ</button><button data-stop>この位置から通常プレイへ</button></div>
      <div class="db-bar"><label>速度 <input data-speed type="range" min="1" max="90" step="1"></label>
        <label><input data-collision type="checkbox">カニの衝突</label><label><input data-lights type="checkbox">光源と照射範囲</label></div>
      <div class="db-bar"><label>目的地 <select data-place></select></label><button data-go>移動</button></div>
      <div class="db-bar"><label>X <input data-x type="number" step="any"></label><label>Y <input data-y type="number" step="any"></label><label>Z <input data-z type="number" step="any"></label><button data-xyz>座標に移動</button></div>
      <pre class="db-growth" data-status></pre>
      <p class="db-note">PCはWASD・ドラッグ・Spaceで上昇・Shiftで下降。Kで開始・終了、Cでカメラ切替。スマホはスティック・上昇・下降・視点。パッドは通常の移動・視点・ジャンプで上昇・ダッシュで下降。標準の開始・終了はLB＋R3、視点切替はL3短押し。</p>`;
    const get = <E extends Element>(key: string) => root.querySelector<E>(`[data-${key}]`)!;
    const button = (key: string, action: () => void) => get<HTMLButtonElement>(key).onclick = action;
    const destination = get<HTMLSelectElement>('place');
    for (const [i, d] of this.actions.destinations.entries()) destination.add(new Option(d.label, String(i)));
    button('crab', () => this.actions.start('crab'));
    button('camera', () => this.actions.start('camera'));
    button('stop', () => this.actions.stop());
    button('go', () => {
      const d = this.actions.destinations[destination.selectedIndex];
      if (d) this.actions.go(d.point, d.target);
    });
    button('xyz', () => {
      const p = ['x', 'y', 'z'].map(k => get<HTMLInputElement>(k).valueAsNumber) as V3;
      this.actions.go(p);
    });
    const speed = get<HTMLInputElement>('speed'), collision = get<HTMLInputElement>('collision'), lights = get<HTMLInputElement>('lights');
    speed.oninput = () => { this.mode.speed = speed.valueAsNumber; };
    collision.onchange = () => { this.mode.setCollision(collision.checked); };
    lights.onchange = () => this.actions.showLights(lights.checked);
    this.tick();
  }

  tick() {
    const root = this.root;
    if (!root) return;
    const m = this.mode;
    root.querySelector<HTMLInputElement>('[data-speed]')!.value = String(m.speed);
    root.querySelector<HTMLInputElement>('[data-collision]')!.checked = m.collision;
    root.querySelector<HTMLButtonElement>('[data-stop]')!.disabled = !m.mode;
    const p = m.mode === 'camera' ? m.pose.pos : m.centre;
    root.querySelector<HTMLElement>('[data-status]')!.textContent =
      `${m.mode === 'camera' ? 'フリーカメラ' : m.mode === 'crab' ? 'カニの自由飛行' : '通常プレイ'} ・ ${m.speed.toFixed(1)} / 秒\nXYZ ${p.map(v => v.toFixed(2)).join(' / ')}`;
  }
}
