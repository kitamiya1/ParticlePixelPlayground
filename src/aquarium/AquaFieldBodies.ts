// フィールドに登録した距離関数を、積み木と同じ剛体ソルバーで扱う。
import type { Sdf } from '../visual/sdf/sdf';
import { boxCenter, FIELD_REG, registerFieldBodyPose, type BoxLike } from './AquaField';
import { qconj, qmul, qrot, type Prop, type PropSystem, type Q4, type V3 } from './AquaGrab';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import type { CrabFeet } from './CrabFeet';
import { PROP_TUNE } from './AquaGrab';

/** 各軸の両側から表面を探す。底面を細かく採り、接触点数はソルバーの上限内に収める。 */
export function surfaceSamples(sd: Sdf, box: BoxLike, center: V3, dense = true): Float32Array {
  const pts: number[] = [], inner: number[] = [];
  for (const axis of [1, 0, 2]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, n = axis === 1 ? (dense ? 7 : 5) : 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p: V3 = [0, 0, 0];
      p[u] = box.min[u] + (box.max[u] - box.min[u]) * (i + 0.5) / n;
      p[v] = box.min[v] + (box.max[v] - box.min[v]) * (j + 0.5) / n;
      for (const dir of [1, -1]) {
        const from = dir === 1 ? box.min[axis] : box.max[axis], to = dir === 1 ? box.max[axis] : box.min[axis];
        const step = (to - from) / 48;
        let first = true, wasInside = false;
        for (let t = 0; t <= 48; t++) {
          p[axis] = from + t * step;
          const isInside = sd(...p) <= 0;
          if (!isInside || wasInside) {
            wasInside = isInside;
            continue;
          }
          wasInside = true;
          let inside = p[axis], outside = t ? inside - step : inside;
          for (let k = 0; k < 8; k++) {
            p[axis] = (inside + outside) * 0.5;
            if (sd(...p) <= 0) inside = p[axis];
            else outside = p[axis];
          }
          p[axis] = inside;
          const out = first ? pts : inner;
          if (out.length < 156 * 3) out.push(p[0] - center[0], p[1] - center[1], p[2] - center[2]);
          if (dense) break;
          first = false;
        }
      }
    }
  }
  return new Float32Array(pts.concat(inner.slice(0, 156 * 3 - pts.length)));
}

export function addFieldBodies(world: AquariumWorld, props: PropSystem) {
  const movable = world.stand.props.filter(p => p.physics).map(p => ({ ...p, sdf: p.sd, name: p.fid }));
  for (const shape of [...world.fieldShapes, ...movable]) {
    if (!shape.physics || !shape.fid) continue;
    const center = boxCenter(shape.box);
    const semi: V3 = [shape.box.max[0] - center[0], shape.box.max[1] - center[1], shape.box.max[2] - center[2]];
    const samples = surfaceSamples(shape.sdf, shape.box, center);
    const buried = new Float32Array(samples.length / 3);
    for (let k = 0; k < buried.length; k++) {
      buried[k] = Math.max(0, -world.sandSolid(center[0] + samples[k * 3], center[1] + samples[k * 3 + 1], center[2] + samples[k * 3 + 2]));
    }
    const sd: Sdf = (x, y, z) => shape.sdf(x + center[0], y + center[1], z + center[2]);
    const body = props.addFieldBody(shape.fid, FIELD_REG.get(shape.fid)?.label ?? shape.name, center, semi, {
      ...shape.physics, sd, samples, buried, wet: shape.physics.soaked,
    });
    registerFieldBodyPose(shape.fid, p => {
      const l = props.toLocal(body, p);
      return [l[0] + center[0], l[1] + center[1], l[2] + center[2]];
    });
  }
  props.checkFieldSupports();
}

interface BodyPose { p: V3; q: Q4 }

export function bodyPose(body: Prop): BodyPose {
  return { p: [...body.p], q: [...body.q] };
}

export function poseChanged(body: Prop, old: BodyPose): boolean {
  return body.p.some((v, i) => v !== old.p[i]) || body.q.some((v, i) => v !== old.q[i]);
}

export function bodyMotion(body: Prop, old: BodyPose) {
  const q = qmul(body.q, qconj(old.q));
  const direction = (v: V3) => qrot(q, ...v);
  return {
    direction,
    point(v: V3): V3 {
      const d = qrot(q, v[0] - old.p[0], v[1] - old.p[1], v[2] - old.p[2]);
      return [body.p[0] + d[0], body.p[1] + d[1], body.p[2] + d[2]];
    },
  };
}

/** 体の支持点を更新する。同じ面にある足先だけを運び、離れた面は既存の足場探索に任せる。 */
export function fieldRider(world: AquariumWorld, props: PropSystem, crab: CrabController, dt: number, feet?: CrabFeet) {
  if ((!crab.grounded && !crab.climbing) || crab.state === 'swim') return null;
  const n = crab.climbing ? crab.climbN : crab.groundN, r = crab.radius;
  const center: V3 = [crab.x, crab.y + r, crab.z];
  const at: V3 = [center[0] - n[0] * r, center[1] - n[1] * r, center[2] - n[2] * r];
  // 浮く板が下がった直後も、接地ソルバーの余白内なら面に荷重を掛ける。
  const body = props.fieldAt(at, 0.085, 0.12);
  if (!body || body.held || world.staticContactSolid(...at) < -0.025) return null;
  if (!crab.climbing && n[1] > 0.55) {
    const mass = 0.85 * (r / 0.24) ** 3;
    props.supportLoad(body, at, mass * PROP_TUNE.gAir * (1 - 0.64 * crab.submerged));
  }
  const old = bodyPose(body), vy = body.v[1];
  const planted = feet?.feet.filter(f => f.valid && !f.swing && props.fieldAt(f.pos, 0.065) === body) ?? [];
  return () => {
    if (!poseChanged(body, old)) return;
    const motion = bodyMotion(body, old), next = motion.point(center), normal = motion.direction(n);
    if (world.staticContactSolid(...next) < r * 0.76) {
      crab.loseMovingSupport();
      return;
    }
    if (crab.climbing) {
      if (normal[1] < -0.55 && !world.ceilingAllowed(...motion.point(at))) {
        crab.loseMovingSupport();
        return;
      }
      crab.climbN.splice(0, 3, ...normal);
      crab.bodyF.splice(0, 3, ...motion.direction(crab.bodyF));
    } else if (normal[1] < 0.55 || body.v[1] - vy < -(center[1] < world.waterLevelAt(...center) ? 6 : 24) * dt - 0.03) {
      crab.loseMovingSupport();
      return;
    }
    crab.x = next[0]; crab.y = next[1] - r; crab.z = next[2];
    crab.groundN.splice(0, 3, ...normal);
    for (const f of planted) {
      f.pos.splice(0, 3, ...motion.point(f.pos));
      f.n.splice(0, 3, ...motion.direction(f.n));
    }
    return true;
  };
}
