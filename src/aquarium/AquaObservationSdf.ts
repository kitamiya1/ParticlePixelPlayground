// 観察窓の立体部品。カニの buildCrabMesh と同様、部品ごとに距離場・範囲・格子間隔・色を渡す。
import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import { sdCapsule, sdEllipsoid, sdSphere, smin, type Sdf } from '../visual/sdf/sdf';

export type WindowPart = 'frame' | 'body' | 'record' | 'launcher';
type Paint = number | ((x: number, y: number, z: number) => number);

// 平面の角丸輪郭までの符号付き距離。丸い断面を掃引する経路にも使う。
function rim(x: number, y: number, w: number, h: number, radius: number) {
  const a = Math.abs(x) - w + radius, b = Math.abs(y) - h + radius;
  return Math.hypot(Math.max(0, a), Math.max(0, b)) + Math.min(Math.max(a, b), 0) - radius;
}

export function buildObservationSdf(part: WindowPart, unit: number) {
  const mb = new MeshBuilder();
  // 配置は左上起点。各部品の座標は中心起点・上が正。軸を反転させず三角形の表裏を保つ。
  function solid(cx: number, cy: number, cz: number, w: number, h: number, depth: number,
    step: number, sdf: Sdf, paint: Paint, grain = 0.25) {
    // 極が格子点に重なると面がつぶれるため、原点をセルの中央に置く。
    const span = (v: number) => (Math.ceil(v / step) + 0.5) * step;
    surfaceNets(sdf, { min: [-span(w), -span(h), -span(depth)], max: [span(w), span(h), span(depth)] }, step, mb, (x, y, z, nx, ny, nz) => {
      const c = typeof paint === 'number' ? paint : paint(x, y, z);
      return mb.vertex((cx+x)*unit, (y-cy)*unit, (cz+z)*unit, nx, ny, nz,
        c >> 16, (c >> 8) & 255, c & 255, 1, grain);
    });
  }

  function crab(cx: number, cy: number, z0: number) {
    solid(cx, cy, z0, 11, 8, 5, 0.7, (x, y, z) => {
      x = Math.abs(x);
      z += y*0.38;
      const back = sdEllipsoid(x,y,z, 0,0,0, 5.2,3.9,2.1);
      const claw = sdEllipsoid(x,y,z, 7.5,3,0, 2.6,3.2,1.9);
      const notch = sdSphere(x,y,z*0.5, 7.5,6,0, 1.4);
      const leg = sdCapsule(x,y,z, 3,-1,0, 7,-5,0, 1.35,0.95);
      const arm = sdCapsule(x,y,z, 3.5,0,0, 7,0.6,0, 1.2);
      return smin(smin(back,leg,0.8), smin(arm,Math.max(claw,-notch),0.6), 1);
    }, 0xffbd55);
    for (const dx of [-2,2]) solid(cx+dx, cy-2.5, z0+1.4, 2,2,2, 0.6,
      (x,y,z) => sdSphere(x,y,z, 0,0,0, 1.15), 0x211219);
  }

  if (part === 'launcher') {
    solid(13,13,6, 14,14,10, 1, (x,y,z) => sdEllipsoid(x,y,z, 0,0,0, 12.5,12.5,7), 0x39867a);
    crab(13,13,14);
  } else if (part === 'frame') {
    // 甲殻の縁。外側に波打つ稜線を盛り、内側は肖像用にくり抜く。
    const edge = (x: number, y: number) => rim(x, y, 71.5, 71, 17)
      + 1.2*Math.cos(x*0.125)*Math.cos(y*0.1) + 0.8*Math.cos(y*0.24);
    const opening = (x: number, y: number) => rim(x, y-23, 65, 26, 12);
    solid(78,78,4, 81,81,12, 2.1, (x,y,z) => {
      const d = edge(x,y);
      const hull = Math.max(d, Math.abs(z)-3.2);
      const lip = Math.hypot(d, z-1.5) - 4.7;
      const shell = smin(hull, lip, 3);
      return -smin(-shell, opening(x,y), 2);
    }, (x,y,z) => {
      const d = edge(x,y);
      if (d > 3.2 || opening(x,y) < 2) return 0x10262b;
      if (d > -3.8) return z > 5.4 ? 0x68b69a : 0x357e73;
      return 0x153e47;
    }, 0.8);
    // 額の丸み、左右の膨らみ、情報欄のくぼみ。
    solid(78,15,8, 56,16,9, 1.55, (x,y,z) => {
      const crown = sdEllipsoid(x,y,z, 0,0,0, 53,13,6);
      return smin(crown, sdEllipsoid(Math.abs(x),y,z, 34,-2,0, 16,10,5), 3);
    }, (x,y,z) => z > 4 ? 0x24595b : 0x30776b, 0.5);
    solid(78,127,7, 72,24,8, 2.15, (x,y,z) => Math.hypot(
      Math.max(0, rim(x,y,64,15,10)), z) - 4.6, 0x0a1c26);
    for (const cx of [6,150]) {
      for (const dy of [-1,0,1]) solid(cx,55+dy*10,8, 6,9,7, 1,
        (x,y,z) => sdEllipsoid(x,y,z, 0,0,0, 3.7,dy ? 5 : 6.5,4), dy ? 0x4e9b86 : 0x9cd3ac);
    }
    // 下縁の中央に向かって広がる二枚の殻。
    for (const sign of [-1,1]) {
      solid(78+sign*32,150,9, 35,8,7, 1.25, (x,y,z) =>
        sdEllipsoid(x, y-0.003*x*x, z, 0,0,0, 33,4.5,4), 0x458977, 0.6);
    }
    crab(18,15,16);
    // 赤い小石に盛り上げた × 印。
    solid(138,15,10, 13,13,11, 0.9, (x,y,z) =>
      sdEllipsoid(x,y+0.012*x*x,z, 0,0,0, 10.8,10.4,7.4), 0xe45226);
    solid(138,15,17, 8,8,4, 0.6, (x,y,z) =>
      sdCapsule(Math.abs(x),Math.abs(y),z, 0,0,1, 4.1,4.1,0, 1.5), 0xfff3cc);
  } else {
    // 二枚の莢。選択中は手前に浮かせ、先端を少し反らせる。
    const body = part === 'body';
    for (const i of [0,1]) {
      const active = body === (i === 0);
      solid(42+i*71, active ? 95 : 97, active ? 11 : 9, 36,14,11, 1.35, (x,y,z) => {
        const bend = 0.002*x*x;
        return sdEllipsoid(x, y-bend, z-bend*0.6+y*0.22, 0,0,0, 34,10.5,6);
      }, (x,y) => active ? (y > 5 ? 0x41977e : 0x2a7163) : 0x20515a);
      if (active) solid(42+i*71,103,17.5, 26,4,4, 0.85, (x,y,z) =>
        sdEllipsoid(x,y-0.003*x*x,z+y*0.45, 0,0,0, 24,1.5,1.6), 0xffc053);
    }
    // 扇貝の放射状のひだは距離場を波打たせて作る。
    solid(18.5, body ? 117.5 : 135.5, 14, 8,8,6, 0.55, (x,y,z) => {
      const rib = Math.cos(17*Math.atan2(x, y+9)) * Math.min(1, Math.max(0, (y+5)/4));
      return sdEllipsoid(x, y, z, 0,0.5,0, 6.2,5.6,3.1) + rib*0.55;
    }, 0xffb952);
    if (body) {
      solid(18.5,136,14, 9,9,6, 0.55, (x,y,z) => {
        const u = (x+y)*0.707, v = (y-x)*0.707;
        const leaf = sdEllipsoid(u,v,z-Math.abs(v)*0.26, 0,0,0, 7.6,3.9,1.9);
        return smin(leaf, sdCapsule(u,v,z, -7,0,1, 6,0,1.5, 0.85), 0.85);
      }, (x,y) => Math.abs(x-y) < 1 ? 0xd3ed82 : 0x81c13c);
    } else {
      solid(18.5,118,14, 9,8,5, 0.6, (x,y,z) => {
        x = Math.abs(x);
        const buds = Math.min(sdSphere(x,y,z, 0,3,0, 2.6), sdSphere(x,y,z, 4,-3,0, 2.35));
        return smin(buds, sdCapsule(x,y,z, 0,3,0, 4,-3,0, 1), 0.5);
      }, 0x99eac8);
    }
  }
  return mb.finish();
}
