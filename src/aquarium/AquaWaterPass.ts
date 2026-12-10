import * as THREE from 'three';
import { HOME_LIGHT_CHUNK, postVertex } from '../render/shaders';
import type { PixelPipeline } from '../render/PixelPipeline';
import { SWIM_WAVE_SLOTS } from './SwimmerSurface';
import { waterDetail } from './aquaShaders';
import { LOOK } from './AquaLook';

interface WaterVolume {
  min: THREE.Vector3;
  max: THREE.Vector3; // max.y が自由水面
  surface: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
}

type ViewCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

/** 元の色と深度は読み取り専用。合成色だけを別の低解像度ターゲットへ書く。 */
export class AquaWaterPass {
  readonly scene = new THREE.Scene();
  private readonly material: THREE.ShaderMaterial;
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly visible: boolean[];

  constructor(private readonly p: PixelPipeline, private readonly volumes: readonly WaterVolume[], shared: Record<string, THREE.IUniform>) {
    this.visible = volumes.map(() => true);
    const surfaceParams = (name: string, fallback: THREE.Vector2 | THREE.Vector3 | THREE.Vector4) => ({
      value: volumes.map(({ surface }) => surface.material.uniforms[name]?.value ?? fallback),
    });
    const post = p.post.uniforms;
    this.material = new THREE.ShaderMaterial({
      defines: { WATER_VOLUMES: volumes.length, SWIM_WAVES: SWIM_WAVE_SLOTS },
      vertexShader: postVertex,
      fragmentShader: waterComposite,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uSize: { value: new THREE.Vector2() },
        uCameraWorld: { value: new THREE.Matrix4() },
        uInvProjection: { value: new THREE.Matrix4() },
        uWorldToView: { value: new THREE.Matrix3() },
        uProjectionScale: { value: new THREE.Vector2() },
        uClip: { value: new THREE.Vector2() },
        uOrtho: { value: false },
        uMin: { value: volumes.map((v) => v.min) },
        uMax: { value: volumes.map((v) => v.max) },
        uSurface: { value: new Float32Array(volumes.length) },
        uDrain: surfaceParams('uDrain', new THREE.Vector3()),
        uFall: surfaceParams('uFall', new THREE.Vector3()),
        uFallFx: surfaceParams('uFallFx', new THREE.Vector2()),
        uSwimWave: volumes[0].surface.material.uniforms.uSwimWave,
        uSwimShape: volumes[0].surface.material.uniforms.uSwimShape,
        uRipple: surfaceParams('uRipple', new THREE.Vector4(0, 0, -10, 0)),
        uRipple2: surfaceParams('uRipple2', new THREE.Vector4(0, 0, -10, 0)),
        uAir: surfaceParams('uAir', new THREE.Vector4()),
        uOptics: { value: new THREE.Vector3() },
        uSkyTop: post.uSkyTop, uSkyHorizon: post.uSkyHorizon,
        uTime: shared.uTime, uCharPos: shared.uCharPos, uWaveAmp: shared.uWaveAmp,
        uSunDir: shared.uSunDir, uSunColor: shared.uSunColor,
        uHomeLight: shared.uHomeLight, uHomeGridMin: shared.uHomeGridMin, uHomeGridInvSize: shared.uHomeGridInvSize,
        uHomeCell: shared.uHomeCell, uTankLamp: shared.uTankLamp, uTankSpan: shared.uTankSpan, uTankBeam: shared.uTankBeam,
        uWaterFog: shared.uWaterFog, uWaterAbsorb: shared.uWaterAbsorb,
        uWaterDensity: shared.uWaterDensity, uWaterHaze: shared.uWaterHaze,
        uWaterFogMax: shared.uWaterFogMax, uWaterAtten: shared.uWaterAtten,
      },
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = new THREE.Mesh(tri, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  lowTarget(): THREE.WebGLRenderTarget {
    const { lowW, lowH } = this.p;
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(lowW, lowH, {
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
      });
    } else this.target.setSize(lowW, lowH);
    return this.target;
  }

  renderAlpha(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: ViewCamera, alpha: boolean) {
    const enabled = this.material.uniforms.uSurface.value as Float32Array;
    for (const [i, { surface }] of this.volumes.entries()) enabled[i] = alpha && surface.visible ? 1 : 0;
    if (!alpha) return;
    for (const [i, { surface }] of this.volumes.entries()) {
      this.visible[i] = surface.visible;
      surface.visible = false;
    }
    try {
      renderer.render(scene, camera);
    } finally {
      for (const [i, { surface }] of this.volumes.entries()) surface.visible = this.visible[i];
    }
  }

  render(renderer: THREE.WebGLRenderer, camera: ViewCamera): THREE.Texture {
    const p = this.p, u = this.material.uniforms;
    u.tColor.value = p.rt!.texture;
    u.tDepth.value = p.rt!.depthTexture;
    u.uSize.value.set(p.lowW, p.lowH);
    u.uCameraWorld.value.copy(camera.matrixWorld);
    u.uInvProjection.value.copy(camera.projectionMatrixInverse);
    u.uWorldToView.value.setFromMatrix4(camera.matrixWorldInverse);
    u.uProjectionScale.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    u.uClip.value.set(camera.near, camera.far);
    u.uOrtho.value = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
    u.uOptics.value.set(LOOK.reflection, LOOK.refraction, LOOK.surfaceOpacity);
    const target = this.lowTarget();
    renderer.setRenderTarget(target);
    renderer.render(this.scene, p.postCam);
    return target.texture;
  }
}

const waterComposite = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uSize;
uniform mat4 uCameraWorld;
uniform mat4 uInvProjection;
uniform mat3 uWorldToView;
uniform vec2 uProjectionScale;
uniform vec2 uClip;
uniform bool uOrtho;
uniform vec3 uMin[WATER_VOLUMES];
uniform vec3 uMax[WATER_VOLUMES];
uniform float uSurface[WATER_VOLUMES];
uniform vec3 uDrain[WATER_VOLUMES];
uniform vec3 uFall[WATER_VOLUMES];
uniform vec2 uFallFx[WATER_VOLUMES];
uniform vec4 uRipple[WATER_VOLUMES];
uniform vec4 uRipple2[WATER_VOLUMES];
uniform vec4 uAir[WATER_VOLUMES];
uniform vec3 uOptics; // 反射、屈折の上限（ドット）、水面の不透明度
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uTime;
uniform vec3 uCharPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uWaterFog;
uniform vec3 uWaterAbsorb;
uniform float uWaterDensity;
uniform float uWaterHaze;
uniform float uWaterFogMax;
uniform float uWaterAtten;
${HOME_LIGHT_CHUNK}
${waterDetail()}

struct Ray { vec3 origin; vec3 dir; float viewCos; };
Ray cameraRay(vec2 uv) {
  vec4 near = uInvProjection * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
  vec3 p = near.xyz / near.w;
  vec3 dir = uOrtho ? vec3(0, 0, -1) : normalize(p);
  vec3 o = uOrtho ? vec3(p.xy, 0.0) : vec3(0.0);
  return Ray((uCameraWorld * vec4(o, 1.0)).xyz, mat3(uCameraWorld) * dir, -dir.z);
}

float viewDepth(float d) {
  return uOrtho ? mix(uClip.x, uClip.y, d) : uClip.x * uClip.y / mix(uClip.y, uClip.x, d);
}

vec3 sceneColor(vec2 uv, float rawDepth) {
  vec3 col = texture2D(tColor, uv).rgb;
  if (rawDepth >= 0.99999) col = mix(uSkyHorizon, uSkyTop, smoothstep(0.05, 1.0, uv.y));
  return col;
}

vec3 inverseDir(vec3 dir) {
  return mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), dir)) / max(abs(dir), vec3(1e-6));
}

// 端点で切った箱の区間。平行な軸は箱の内外で判定し、0 / 0 を避ける。
vec2 boxInterval(Ray ray, vec3 inv, vec3 lo, vec3 hi, float end) {
  bvec3 parallel = lessThan(abs(ray.dir), vec3(1e-6));
  if ((parallel.x && (ray.origin.x < lo.x || ray.origin.x > hi.x)) ||
      (parallel.y && (ray.origin.y < lo.y || ray.origin.y > hi.y)) ||
      (parallel.z && (ray.origin.z < lo.z || ray.origin.z > hi.z))) return vec2(0.0);
  vec3 t0 = (lo - ray.origin) * inv, t1 = (hi - ray.origin) * inv;
  vec3 a = mix(min(t0, t1), vec3(-1e6), parallel);
  vec3 b = mix(max(t0, t1), vec3(1e6), parallel);
  return vec2(max(0.0, max(a.x, max(a.y, a.z))), min(end, min(b.x, min(b.y, b.z))));
}

vec3 throughWater(vec3 col, float distance) {
  if (distance <= 0.0) return col;
  vec3 transmit = pow(max(uWaterAbsorb, vec3(0.001)), vec3(distance * 0.12));
  col *= transmit * exp(-distance * uWaterAtten);
  float haze = (1.0 - exp(-distance * uWaterDensity)) * uWaterHaze;
  return mix(col, uWaterFog, clamp(haze, 0.0, uWaterFogMax));
}

float topHit(Ray ray, vec3 inv, int i, float end) {
  if (abs(ray.dir.y) < 1e-6) return end;
  float t = (uMax[i].y - ray.origin.y) * inv.y;
  if (t <= 0.0 || t >= end) return end;
  vec2 xz = ray.origin.xz + t * ray.dir.xz;
  if (any(lessThan(xz, uMin[i].xz)) || any(greaterThan(xz, uMax[i].xz))) return end;
  if (distance(xz, uDrain[i].xy) < uDrain[i].z) return end;
  return t;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float rawDepth = texture2D(tDepth, uv).r;
  vec3 col = sceneColor(uv, rawDepth);
  Ray ray = cameraRay(uv);
  vec3 inv = inverseDir(ray.dir);
  float depth = viewDepth(rawDepth >= 0.99999 ? 1.0 : rawDepth);
  float end = depth / ray.viewCos;
  float nearest = end, path = 0.0, frontPath = 0.0;
  int surface = -1;
  for (int i = 0; i < WATER_VOLUMES; i++) {
    vec2 span = boxInterval(ray, inv, uMin[i], uMax[i], end);
    float covered = max(0.0, span.y - span.x);
    // 水平に近い視線が水面と重なる 1 行では、極薄い表層で霞を滑らかに立ち上げる。
    if (covered > 0.0 && abs(ray.dir.y) < 0.002) {
      float y = ray.origin.y + ray.dir.y * (span.x + span.y) * 0.5;
      covered *= mix(smoothstep(0.0, 0.012, uMax[i].y - y), 1.0, smoothstep(0.0, 0.002, abs(ray.dir.y)));
    }
    path += covered;
    if (uSurface[i] > 0.0 && covered > 0.0 && uOptics.z > 0.0) {
      float t = topHit(ray, inv, i, nearest);
      if (t < nearest) {
        nearest = t;
        surface = i;
        frontPath = ray.dir.y > 0.0 ? covered : 0.0;
      }
    }
  }

  vec3 surfaceColor = vec3(0.0);
  float surfaceAlpha = 0.0;
  if (surface >= 0) {
    int i = surface;
    vec3 p = ray.origin + nearest * ray.dir;
    // 目の直前で反射・屈折を弱める。近クリップ面で交差そのものは切らない。
    float coverage = smoothstep(0.0, clamp(uClip.x, 0.16, 0.25), nearest) * smoothstep(0.0, 0.045, end - nearest);
    bool exiting = ray.dir.y > 0.0;
    WaterDetail detail = waterDetail(p, uMax[i].y, uRipple[i], uRipple2[i], uFall[i], uFallFx[i], uAir[i], i==0);
    vec3 n = exiting ? -detail.normal : detail.normal;
    // 波の法線が接線を越える画素では平面の法線へ戻して、裏向きの屈折を防ぐ。
    n = normalize(mix(vec3(0, exiting ? -1.0 : 1.0, 0), n, smoothstep(0.0, 0.12, -dot(ray.dir, n))));
    float cosI = clamp(-dot(ray.dir, n), 0.0, 1.0);
    float eta = exiting ? 1.333 : 1.0 / 1.333;
    float sinT2 = eta * eta * (1.0 - cosI * cosI);
    float tir = smoothstep(0.96, 1.02, sinT2);
    float fresnel = 0.0204 + 0.9796 * pow(1.0 - cosI, 5.0);
    float reflectance = mix(clamp(fresnel * uOptics.x, 0.0, 1.0), 1.0, tir * min(1.0, uOptics.x));
    if (uOptics.y > 0.0 && sinT2 < 1.0) {
      vec3 bend = uWorldToView * (refract(ray.dir, n, eta) - ray.dir);
      vec2 offset = clamp(bend.xy * uProjectionScale * 6.0, -1.0, 1.0) * uOptics.y * coverage * uOptics.z;
      vec2 q = (floor(gl_FragCoord.xy + offset) + 0.5) / uSize;
      if (any(notEqual(q, uv)) && all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) {
        float d = texture2D(tDepth, q).r;
        float z = viewDepth(d >= 0.99999 ? 1.0 : d);
        Ray shifted = cameraRay(q);
        float limit = z / shifted.viewCos;
        // 同じ水面を通る奥の画素だけを使う。手前の泡・岩と水槽や排水口の縁を引き込まない。
        if (abs(z - depth) < max(0.14, depth * 0.045) && topHit(shifted, inverseDir(shifted.dir), i, limit) < limit - 0.045) {
          col = sceneColor(q, d);
        }
      }
    }
    vec3 reflected = reflect(ray.dir, n);
    vec3 env = exiting ? uWaterFog * 1.65 : mix(vec3(0.37, 0.43, 0.42), vec3(0.76, 0.78, 0.72), smoothstep(0.05, 0.9, reflected.y));
    vec4 local = pppLocalLight(p);
    vec3 light = uSunColor * pppTankFalloff(p) * local.a * (i == 0 ? 1.0 : 0.32);
    float environment = clamp(0.18 + dot(local.rgb + light, vec3(0.21,0.72,0.07))*1.6, 0.18, 1.0);
    env *= (0.87 + 0.23 * detail.shimmer) * environment;
    vec3 lampDir = pppTankDirection(pppTankRay(p));
    vec3 glint = light * pow(max(dot(reflected, lampDir), 0.0), 80.0) * uOptics.x;
    vec2 drainOffset = p.xz - uDrain[i].xy;
    float streak = uDrain[i].z > 0.0 ? drainStreak(drainOffset, length(drainOffset), uDrain[i].z) : 0.0;
    float foam = max(detail.foam, streak * 0.65);
    float glaze = 0.06 * (1.0 - reflectance);
    surfaceColor = mix(mix(uWaterFog * 1.4, env, reflectance / max(glaze + reflectance, 0.001)) + glint, vec3(0.95, 0.98, 0.98), foam * 0.85);
    surfaceAlpha = max(glaze + reflectance + length(glint) * 0.4, foam * 0.9) * coverage * uOptics.z;
  }
  col = throughWater(col, path);
  if (surfaceAlpha > 0.0) col = mix(col, throughWater(surfaceColor, frontPath), clamp(surfaceAlpha, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;
