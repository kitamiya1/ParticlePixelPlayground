// 水槽ゲームの水・光の筋・泡・落ちる水のシェーダー（AquariumRenderer と AquariumPlumbingFx が共有する）。
// 水面は水中から見たとき・水槽の外の濾過槽の水面にも同じ式を使う（uWaterY を水面ごとに変える）。

import { BAYER, LIGHTING_CHUNK } from '../render/shaders';

/**
 * 水面：揺らぐ法線・フレネル反射・照明の映り込み・波紋。水中から見ると全反射で明るい鏡になる。
 * uDrain（x, z, 半径）：縦穴式の排水口。水面はその円の中を描かない（本当に開いた穴）。まわりに吸い込まれる渦の縞。
 * FUNNEL を定義したもの：穴の縁から管の口へ落ち込む漏斗状の水面（奥ほど暗い）
 */
export const waterVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const waterFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform float uWaterY;
uniform vec3 uWaterFog;
uniform vec4 uRipple;   // x, z, 開始時刻, 強さ
uniform vec4 uRipple2;
uniform vec3 uFall;     // 滝壺の x, z, 半径
uniform vec2 uFallFx;   // 滝壺の波紋・乱れの強さ, 泡の広がり（半径に 1 + y を掛ける。どちらも 0 = 従来）
uniform vec4 uAir;      // エアレーションの泡の柱が水面へ着く所 x, z, 半径, 強さ（0 = 無し。AquaAirView）
uniform vec3 uCharPos;
uniform vec3 uDrain;    // 排水口の x, z, 水面の穴の半径（0 なら無し）
uniform float uDrainRim; // 管の口の高さ（漏斗の暗さ）
varying vec3 vWorld;
${waterDetail()}
void main() {
  vec2 dq = vWorld.xz - uDrain.xy;
  float dr = length(dq);
#ifndef FUNNEL
  if (dr < uDrain.z) discard;
#endif
  vec3 V = normalize(cameraPosition - vWorld);
#ifdef FUNNEL
  // revolveGeometry の漏斗は法線が外側・下向き（水側）。傾いた面の表裏で判定し、
  // カメラが水位を越えた瞬間に漏斗全体を切り替えない。
  bool below = gl_FrontFacing;
#else
  bool below = cameraPosition.y < uWaterY;
#endif
  WaterDetail detail = waterDetail(vWorld, uWaterY, uRipple, uRipple2, uFall, uFallFx, uAir, true);
  vec3 n = detail.normal;
  float shimmer = detail.shimmer;
  float foam = detail.foam;
  vec3 col;
  float a;
  if (!below) {
    float cosV = max(dot(n, V), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - cosV, 5.0);
    vec3 refl = mix(vec3(0.62, 0.66, 0.64), vec3(0.92, 0.92, 0.86), smoothstep(0.2, 0.9, reflect(-V, n).y));
    col = mix(uWaterFog * 1.5 + vec3(0.02, 0.06, 0.05), refl, clamp(fres * 1.4, 0.0, 1.0));
    a = 0.1 + fres * 0.7;
    float spec = pow(max(dot(reflect(-V, n), uSunDir), 0.0), 90.0);
    col += vec3(1.0, 0.98, 0.9) * spec * 2.0;
    a = clamp(a + spec, 0.0, 0.95);
    col *= 0.92 + 0.16 * shimmer;
  } else {
    float up = -V.y;
    float window = smoothstep(0.62, 0.72, up);
    col = mix(uWaterFog * 1.7 + vec3(0.05, 0.1, 0.08) * shimmer, vec3(0.85, 0.96, 0.95), window);
    a = mix(0.82, 0.32, window);
    float sp = pow(max(dot(refract(-V, -n, 1.33), uSunDir), 0.0), 40.0);
    col += vec3(0.9, 1.0, 0.95) * sp * 0.8 * window;
  }
  col = mix(col, vec3(0.95, 0.98, 0.98), foam * 0.85);
  a = max(a, foam * 0.9);
  if (uDrain.z > 0.0) {
    float streak = drainStreak(dq, dr, uDrain.z);
    col = mix(col, vec3(0.9, 0.98, 0.98), streak * 0.6);
    a = max(a, streak * 0.65);
#ifdef FUNNEL
    // 漏斗：管の口へ近いほど暗い（水面に開いた縦穴に見える）
    float deep = 1.0 - smoothstep(uDrainRim + 0.05, uWaterY - 0.05, vWorld.y);
    col = mix(col, vec3(0.02, 0.07, 0.08), deep * 0.8);
    a = max(a, 0.5 + deep * 0.4);
#endif
  }
  gl_FragColor = vec4(col, a);
}
`;

/** 平面メッシュと視線で解く水面で、世界座標の波・泡立ちを共有する。 */
export function waterDetail() { return /* glsl */ `
uniform float uWaveAmp;
struct WaterDetail { vec3 normal; float shimmer; float foam; };
vec2 waveGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  g += vec2(0.9, 0.4) * cos(dot(p, vec2(0.9, 0.4)) * 1.3 + t * 1.1) * 0.06;
  g += vec2(-0.5, 0.8) * cos(dot(p, vec2(-0.5, 0.8)) * 2.1 + t * 1.6) * 0.045;
  g += vec2(0.3, -0.95) * cos(dot(p, vec2(0.3, -0.95)) * 3.7 - t * 2.0) * 0.03;
  g += vec2(0.7, 0.7) * cos(dot(p, vec2(0.7, 0.7)) * 6.3 + t * 2.7) * 0.018;
  return g;
}
float ring(vec2 p, vec4 r, float t) {
  float age = t - r.z;
  if (age < 0.0 || age > 2.5) return 0.0;
  float d = length(p - r.xy);
  float front = age * 1.6;
  return sin((d - front) * 14.0) * exp(-abs(d - front) * 4.0) * exp(-age * 1.4) * r.w;
}
#ifdef SWIM_WAVES
uniform vec4 uSwimWave[SWIM_WAVES]; // source XZ, birth, amplitude
uniform vec3 uSwimShape[SWIM_WAVES]; // forward XZ; signed scale (wake < 0)
float swimmerRipples(vec2 point) {
  float sum=0.;
  for(int j=0;j<SWIM_WAVES;j++) {
    vec4 w=uSwimWave[j];
    float age=uTime-w.z;
    if(age<0. || age>1.45 || w.w<=0.) continue;
    vec3 shape=uSwimShape[j];
    vec2 q=(point-w.xy)/max(.35,abs(shape.z));
    if(dot(q,q)>3.3) continue;
    if(shape.z>0.) {
      sum+=ring(q,vec4(0.,0.,w.z,w.w),uTime);
    } else {
      // Two diverging crests behind the last position of the moving body.
      float aft=-dot(q,shape.xy), side=abs(dot(q,vec2(shape.y,-shape.x)));
      float crest=side-(.055+.37*aft+.20*age);
      float envelope=smoothstep(-.08,.06,aft)*(1.-smoothstep(.15,.65+age*.35,aft));
      sum+=w.w*envelope*exp(-abs(crest)*14.-age*2.)*cos(crest*31.);
    }
  }
  return sum;
}
#endif
WaterDetail waterDetail(vec3 vWorld, float level, vec4 uRipple, vec4 uRipple2, vec3 uFall, vec2 uFallFx, vec4 uAir, bool swimmers) {
  vec2 g = waveGrad(vWorld.xz, uTime) * uWaveAmp;
  float rp = ring(vWorld.xz, uRipple, uTime) + ring(vWorld.xz, uRipple2, uTime);
#ifdef SWIM_WAVES
  float crests=swimmers?swimmerRipples(vWorld.xz):0.;
  rp+=crests;
#endif
  // カニが水面近くを動くと小さな波紋
  float cd = length(vWorld.xz - uCharPos.xz);
  rp += sin(cd * 16.0 - uTime * 7.0) * exp(-cd * 3.0) * 0.35 * (1.0 - smoothstep(0.0, 0.5, abs(uCharPos.y + 0.24 - level)));
  // 滝の着水点：絶えず広がる同心の波紋と、落ちる水に叩かれて乱れる水面（泡の輪の外へ向かって弱まる）
  float fd = length(vWorld.xz - uFall.xy);
  float fr = uFall.z * (1.0 + uFallFx.y);
  if (uFallFx.x > 0.0 && fr > 0.0) {
    float fa = atan(vWorld.z - uFall.y, vWorld.x - uFall.x);
    float rings = sin(fd * 10.0 - uTime * 9.0) * 0.55 + sin(fd * 17.0 - uTime * 13.0 + fa * 2.0) * 0.3;
    float chop = sin(vWorld.x * 23.0 + uTime * 17.0) * sin(vWorld.z * 19.0 - uTime * 15.0);
    rp += uFallFx.x * (rings * exp(-max(fd - fr * 0.5, 0.0) * 0.9) + chop * 1.2 * (1.0 - smoothstep(fr * 0.3, fr * 1.1, fd)));
  }
  // エアレーション：泡が水面で弾けて、細かく乱れる水面と、外へ広がる小さな波紋（風量に比例）
  float ad = length(vWorld.xz - uAir.xy);
  if (uAir.w > 0.0 && ad < uAir.z * 3.0) {
    float aa = atan(vWorld.z - uAir.y, vWorld.x - uAir.x);
    float arings = sin(ad * 22.0 - uTime * 10.0 + sin(aa * 3.0 + uTime * 1.3) * 1.2) * exp(-ad / max(uAir.z, 0.05) * 1.1);
    float achop = sin(vWorld.x * 37.0 + uTime * 23.0) * sin(vWorld.z * 31.0 - uTime * 19.0) * (1.0 - smoothstep(0.0, uAir.z * 0.7, ad));
    rp += uAir.w * (arings * 0.55 + achop * 0.9);
  }
  vec3 n = normalize(vec3(-g.x - rp * 0.25, 1.0, -g.y - rp * 0.25));
  float shimmer = 0.5 + 0.5 * sin(dot(vWorld.xz, vec2(3.1, 2.3)) + g.x * 40.0 + uTime);
  // 滝壺の泡
  float foam = 0.0;
  if (fr > 0.0 && fd < fr * 1.9 + 0.4) {
    float fang = atan(vWorld.z - uFall.y, vWorld.x - uFall.x);
    foam = 1.0 - smoothstep(fr * 0.3, fr, fd + sin(fang * 7.0 + uTime * 3.0) * 0.12 * (1.0 + uFallFx.y) + sin(fang * 13.0 - uTime * 5.0) * 0.06 * uFallFx.y);
    // 泡の輪の外側へ流れていく白い筋
    if (uFallFx.y > 0.0) foam = max(foam, step(0.72, sin(fd * 6.0 - uTime * 2.4 + sin(fang * 5.0) * 1.5)) * (1.0 - smoothstep(fr, fr * 1.9, fd)) * 0.55);
  }
  // （エアレーション：弾ける泡の白い粒。まばらに点いては消える）
  if (uAir.w > 0.0) {
    float sp = fract(sin(dot(floor(vWorld.xz * 26.0) + floor(uTime * 9.0) * vec2(3.1, 7.7), vec2(12.9898, 78.233))) * 43758.5453);
    foam = max(foam, step(1.0 - 0.35 * min(uAir.w, 1.5), sp) * (1.0 - smoothstep(0.0, uAir.z * 0.6, ad)) * 0.8);
  }
#ifdef SWIM_WAVES
  foam=max(foam,.36*smoothstep(.04,.60,crests));
#endif
  return WaterDetail(n, shimmer, foam);
}
float drainStreak(vec2 dq, float dr, float radius) {
  float near = 1.0 - smoothstep(radius * 0.9, radius * 2.4, dr);
  float ang = atan(dq.y, dq.x);
  float sp = sin(ang * 5.0 + log(max(dr, 0.05)) * 9.0 + uTime * 3.4 / max(dr, 0.5));
  return smoothstep(0.5, 0.95, sp) * near;
}
`; }

/** 水面から差し込む光の筋（円柱状に回り込む細長い板、加算合成） */
export const shaftVertex = /* glsl */ `
attribute vec3 iStart;
attribute vec4 iParam; // 幅, 長さ, 位相（負なら揺らさない）, 強さ
uniform vec3 uShaftDir;
uniform float uTime;
varying vec2 vUv;
varying float vStrength;
varying float vPhase;
varying float vAlign;
#ifdef GROUND_CLIP
varying vec3 vWorld;
#endif
void main() {
  vec3 axis = normalize(uShaftDir);
  // 水面の揺らぎにつれて、光の筋の差し込む位置がゆっくり動く
  float ph = abs(iParam.z);
  vec3 st = iStart + step(0.0, iParam.z) * vec3(sin(uTime * 0.23 + ph) * 0.6, 0.0, cos(uTime * 0.19 + ph * 1.3) * 0.45);
  vec3 p0 = st + axis * iParam.y * position.y;
  vec3 vd = normalize(cameraPosition - p0);
  vec3 side = normalize(cross(axis, vd) + vec3(1e-4));
  vec3 p = p0 + side * position.x * iParam.x;
  // 光の筋の向きに沿って見る（真上から覗く・真下から見上げる）と板が線になるので薄める
  vAlign = abs(dot(axis, vd));
  vUv = position.xy;
  vStrength = iParam.w;
  vPhase = iParam.z;
#ifdef GROUND_CLIP
  vWorld = p;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const shaftFragment = /* glsl */ `
uniform float uTime;
#ifndef BEAM
uniform float uShaftGain; // 水槽の光の筋の強さ（見た目の調整。1 = これまで）
#endif
#ifdef BEAM
uniform float uBeamFade;
uniform float uBeamIn;  // 始まりを薄く立ち上げる長さの割合（節穴の光は穴の外側の短い部分）
#endif
varying vec2 vUv;
varying float vStrength;
varying float vPhase;
varying float vAlign;
#ifdef GROUND_CLIP
// 元の底床の高さ（0..1 = 0..uGroundMax）。光の筋は砂の中には届かない（掘ったトンネルの中に光の板が見えないように）
uniform sampler2D uGround;
uniform vec4 uGroundRect; // minX, minZ, 幅, 奥行き
uniform float uGroundMax;
varying vec3 vWorld;
#endif
void main() {
#ifdef GROUND_CLIP
  vec2 gq = (vWorld.xz - uGroundRect.xy) / uGroundRect.zw;
  if (gq.x > 0.0 && gq.x < 1.0 && gq.y > 0.0 && gq.y < 1.0 && vWorld.y < texture2D(uGround, gq).r * uGroundMax - 0.12) discard;
#endif
  float u = vUv.x, v = vUv.y;
#ifdef BEAM
  // 節穴（の少し上から倒木の中まで）・管の口から差す細い光：芯がはっきりした筋（加算で明るく、端は柔らかく）。
  // uBeamFade = 0 なら先まで明るさを保つ（倒木の中の床まで届く）、1 なら先ほど薄れる（管の奥）
  float core = pow(max(1.0 - u * u, 0.0), 5.0);
  float along = mix(1.0 - smoothstep(0.9, 1.0, v), pow(1.0 - v, 1.1), uBeamFade);
  float k = (core * 0.8 + pow(max(1.0 - u * u, 0.0), 1.5) * 0.35) * smoothstep(0.0, uBeamIn, v) * along;
  k *= 0.82 + 0.18 * sin(uTime * 1.1 + abs(vPhase) * 3.0 + v * 6.0);
  k *= 1.0 - smoothstep(0.9, 0.99, vAlign) * 0.85;
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.78) * k * vStrength * 0.27, 1.0);
#else
  float k = pow(1.0 - u * u, 2.0) * smoothstep(0.0, 0.12, v) * pow(1.0 - v, 1.6);
  k *= 0.55 + 0.45 * sin(uTime * 0.6 + abs(vPhase) + v * 2.5);
  gl_FragColor = vec4(vec3(0.7, 0.95, 0.88) * k * vStrength * 0.16 * uShaftGain, 1.0);
#endif
}
`;

export const pointFragment = /* glsl */ `
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, 1.0); }
`;

/** 泡・しぶき（CPU で動かす点。泡は輪の形、しぶきは白い点） */
export const bubbleVertex = /* glsl */ `
attribute float aSize;
attribute float aKind;
uniform float uPxPerUnit;
uniform float uMaxPx;
${LIGHTING_CHUNK}
varying vec3 vColor;
varying float vPx;
varying float vKind;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  float px = aSize * uPxPerUnit / max(-mv.z, 0.05);
  vPx = clamp(px, 1.0, uMaxPx);
  vKind = aKind;
  vColor = aKind < 0.5 ? pppWaterTint(vec3(0.82, 0.96, 1.0), position) : vec3(0.92, 0.98, 1.0);
  gl_PointSize = aSize <= 0.0 ? 0.0 : vPx;
  gl_Position = aSize <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}
`;

export const bubbleFragment = /* glsl */ `
varying vec3 vColor;
varying float vPx;
varying float vKind;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  if (vKind < 0.5 && vPx >= 4.0) {
    // 大きな泡は輪 + ハイライト
    bool hi = length(q - vec2(-0.35, -0.35)) < 0.3;
    if (r < 0.62 && !hi) discard;
    gl_FragColor = vec4(hi ? vec3(1.0) : vColor, 1.0);
    return;
  }
  gl_FragColor = vec4(vColor, 1.0);
}
`;

/** 滝：流れ落ちる縞（ディザ付きの抜きで半透明に見せる、深度は書く） */
export const fallVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const fallFragment = /* glsl */ `
uniform float uTime;
uniform float uLen;
uniform vec4 uFallFx; // 流れる速さの倍率, 白く泡立つ量, 水量（0〜1.6）, 未使用
varying vec2 vUv;
varying vec3 vWorld;
${BAYER}
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float w = vUv.x * 2.0 - 1.0;
  // 細い筋（列）ごとに速さと位相を変える：速い筋・遅い筋が重なって流れ落ちる
  float col = floor((w * 0.5 + 0.5) * 13.0);
  float hh = h1(col + 3.0);
  float t = uTime * uFallFx.x;
  float s = fract(vUv.y * uLen * 1.4 - t * (2.2 + hh * 1.6) + hh * 5.0);
  float s2 = fract(vUv.y * uLen * 2.9 - t * (3.1 + hh * 2.0) + hh * 11.0);
  // 水量：多いほど帯が詰まる（縁はまばらにしぶく）。管の口・頂上の岩・滝壺の近くは白く泡立つ
  float fl = clamp(uFallFx.z, 0.0, 1.6);
  float edge = abs(w);
  float cover = (0.8 + 0.25 * fl) - edge * edge * (0.75 - 0.2 * fl) - (1.0 - smoothstep(0.0, 0.05, vUv.y)) * 0.25;
  cover -= step(0.5, edge) * (1.0 - step(0.35, h1(floor(vWorld.y * 9.0) + col))) * 0.35;
  if (fl <= 0.001 || bayer4(gl_FragCoord.xy) > cover) discard;
  float white = uFallFx.y * (smoothstep(0.86, 1.0, vUv.y) * 1.3 + (1.0 - smoothstep(0.0, 0.06, vUv.y)) * 0.8 + edge * 0.5);
  float hi = step(0.55 - 0.25 * clamp(uFallFx.y, 0.0, 1.5), s) + step(0.8, s2) * 0.6;
  vec3 c = mix(vec3(0.5, 0.76, 0.84), vec3(0.95, 0.99, 1.0), clamp(hi + white, 0.0, 1.0));
  c *= 0.82 + 0.18 * step(0.0, w);
  gl_FragColor = vec4(c, 1.0);
}
`;

/** 穴掘りの砂粒・砂煙（不透明な 1〜5 画素の点。aSize = 直径（ワールド単位）、0 なら描かない。水中は水の色味を掛ける） */
export const sandVertex = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
uniform float uPxPerUnit;
${LIGHTING_CHUNK}
varying vec3 vColor;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vColor = pppWaterTint(aColor, position);
  gl_PointSize = aSize <= 0.0 ? 0.0 : clamp(aSize * uPxPerUnit / max(-mv.z, 0.05), 1.0, 5.0);
  gl_Position = aSize <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}
`;

/** 掘る向きの照準（掘る所の輪と、体から伸びる点線）。地形に隠れても見えるよう深度を見ずに描く。aSize = 画素の大きさ */
export const cursorVertex = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
varying vec3 vColor;
void main() {
  vColor = aColor;
  gl_PointSize = aSize;
  gl_Position = aSize <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;
