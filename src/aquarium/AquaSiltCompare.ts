// 同じ AquaStir の雲を描く比較用シェーダー。体積は楕円体の光路長を解析的に積分する最小構成。
import { LIGHTING_CHUNK } from '../render/shaders';

export const SILT_METHODS = ['ディザ（旧既定）', '柔らかい半透明（既定）', '微細な砂粒', '床沿いの砂煙り', '局所ボリューム', '複合'];

export const softCloudFragment = /* glsl */ `
varying vec3 vColor;
varying float vDens;
void main() {
  float rr = dot(gl_PointCoord * 2.0 - 1.0, gl_PointCoord * 2.0 - 1.0);
  if (rr > 1.0) discard;
  gl_FragColor = vec4(vColor, vDens * exp(-3.0 * rr) * (1.0 - smoothstep(0.6, 1.0, rr)));
}`;

export const volumeVertex = /* glsl */ `
attribute vec3 iCenter;
attribute vec3 iColor;
attribute float iSize;
attribute float iDensity;
attribute float iFloor;
uniform float uFlat;
${LIGHTING_CHUNK}
varying vec3 vCenter;
varying vec3 vRadii;
varying vec3 vRayPoint;
varying vec3 vColor;
varying float vDensity;
void main() {
  float r = max(iSize * 0.5, 0.001);
  vRadii = vec3(r, r * mix(1.0, 0.18, uFlat), r);
  vCenter = iCenter;
  vCenter.y = mix(iCenter.y, iFloor + vRadii.y, uFlat);
  vColor = pppWaterTint(iColor, vCenter);
  vDensity = iDensity;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  // 外接球の面を手前へ置く。カメラが体積の中にあるときも近クリップより前へ置く。
  vec3 forward = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 to = length(vCenter - cameraPosition) > 0.0001 ? normalize(vCenter - cameraPosition) : forward;
  float dist = length(vCenter - cameraPosition);
  float planeDist = max(0.06, dist - r);
  vRayPoint = cameraPosition + to * planeDist + (right * position.x + up * position.y) * r * 2.0;
  vec3 localEye = (cameraPosition - vCenter) / vRadii;
  if (dot(localEye, localEye) <= 1.0) {
    vRayPoint = cameraPosition + forward + right * position.x / projectionMatrix[0][0] + up * position.y / projectionMatrix[1][1];
    gl_Position = vec4(position.xy, -0.999, 1.0);
  } else gl_Position = projectionMatrix * viewMatrix * vec4(vRayPoint, 1.0);
}`;

export const volumeFragment = /* glsl */ `
uniform mat4 projectionMatrix;
varying vec3 vCenter;
varying vec3 vRadii;
varying vec3 vRayPoint;
varying vec3 vColor;
varying float vDensity;
uniform float uGain;
void main() {
  vec3 rd = normalize(vRayPoint - cameraPosition);
  vec3 ro = (cameraPosition - vCenter) / vRadii;
  vec3 d = rd / vRadii;
  float a = dot(d,d), b = dot(ro,d), c = dot(ro,ro) - 1.0;
  float h = b*b - a*c;
  if (h <= 0.0) discard;
  float nearT = max(0.0, (-b - sqrt(h)) / a);
  float farT = (-b + sqrt(h)) / a;
  if (farT <= nearT) discard;
  // Beer–Lambert。長い光路ほど濃い。画面全体のフォグではない。
  float optical = (farT - nearT) / max(vRadii.x * 2.0, 0.001);
  float alpha = 1.0 - exp(-optical * optical * vDensity * uGain);
  vec4 front = projectionMatrix * viewMatrix * vec4(cameraPosition + rd * max(nearT, 0.06), 1.0);
  gl_FragDepth = front.z / front.w * 0.5 + 0.5;
  gl_FragColor = vec4(vColor, alpha);
}`;
