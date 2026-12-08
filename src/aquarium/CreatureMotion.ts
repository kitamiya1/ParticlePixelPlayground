import { clamp } from '../core/math';

interface Position { x: number; y: number; z: number }

/** 行動状態と独立した、シミュレーション時間で進む経過観察。セーブには入れない。 */
export class MovementRecovery {
  blockedFor = 0;
  detourFor = 0;
  detourHeading = 0;
  separating = false;
  replans = 0;
  recovered = 0;
  hit?: [number, number, number];
  private side = 1;
  private x = 0;
  private y = 0;
  private z = 0;
  private watching = false;
  private retryAt = 0;
  private turnX = 0;
  private turnZ = 0;

  contact(x: number, y: number, z: number) {
    this.hit ??= [x, y, z];
    this.hit[0] = x; this.hit[1] = y; this.hit[2] = z;
  }

  detour(p: Position, heading: number, duration: number) {
    this.detourHeading = heading + this.side * Math.PI * .5;
    this.detourFor = duration;
    this.turnX = p.x; this.turnZ = p.z;
  }

  tickDetour(p: Position, dt: number, distance: number) {
    if (this.detourFor <= 0) return;
    this.detourFor = Math.max(0, this.detourFor - dt);
    if (this.detourFor === 0 && (p.x - this.turnX) ** 2 + (p.z - this.turnZ) ** 2 < distance ** 2) this.side = -this.side;
  }

  /** 旋回やごく小さな揺れだけで停止を解除しない。浮上・落下を伴う移動は Y も見る。 */
  watch(p: Position, dt: number, intent: boolean, distance: number, vertical = false, delay = 1.25) {
    if (!intent || !this.watching ||
        (p.x - this.x) ** 2 + (p.z - this.z) ** 2 + (vertical ? (p.y - this.y) ** 2 : 0) >= distance ** 2) {
      this.x = p.x; this.y = p.y; this.z = p.z;
      if (intent && this.watching && this.blockedFor >= delay) this.recovered++;
      this.watching = intent;
      this.blockedFor = this.retryAt = 0;
      if (!intent) this.detourFor = 0;
      if (!this.separating && this.detourFor === 0) this.hit = undefined;
      return false;
    }
    this.blockedFor += dt;
    if (this.blockedFor < Math.max(delay, this.retryAt)) return false;
    this.retryAt = this.blockedFor + delay;
    this.replans++;
    return true;
  }
}

/** 重なりからの小さな一歩。全身でいちばん深い接触が改善する候補だけを受理する。 */
export function easeOut(body: Position & { heading: number }, gap: number, maxStep: number,
  normal: readonly number[], clearance: (x: number, y: number, z: number) => number) {
  const along = Math.sin(body.heading), across = Math.cos(body.heading);
  const step = clamp(-gap + .002, maxStep * .3, maxStep);
  const { x, y, z } = body;
  const test = (dx: number, dy: number, dz: number) => {
    const px = x + dx * step, py = y + dy * step, pz = z + dz * step;
    if (clearance(px, py, pz) <= gap + 1e-5) return false;
    body.x = px; body.y = py; body.z = pz;
    return true;
  };
  return test(normal[0], normal[1], normal[2]) || test(-along, 0, -across) ||
    test(across, 0, -along) || test(-across, 0, along) || test(0, 1, 0) ||
    test(along, 0, across) || test(0, -1, 0);
}
